import { BaseProvider, type ProviderHost } from 'cortico/providers/base.ts';
import { generate, type ResponseTransport } from 'cortico/providers/transport/response-http.ts';
import { LLMError, StreamErrorEvent, reqIdSuffix, retryDelay } from 'cortico/providers/transport/errors.ts';
import { GenerationError, type GenerateOptions, type Generation, type ProviderAttempt } from 'cortico/core/generation.ts';
import { quotePrices } from 'cortico/providers/pricebook.ts';
import type { Request } from 'cortico/protocol/open-responses/index.ts';
import { message, type ItemOrigin } from 'cortico/protocol/open-responses/context.ts';
import { responseRequest } from 'cortico/protocol/open-responses/context-helpers.ts';
import { ResponseProtocolError } from 'cortico/protocol/open-responses/stream.ts';
import type { LLMProviderEntry, ModelSpec } from 'cortico/core/types.ts';
import type { GoogleAuth } from './oauth.ts';
import { projectId, locationId, platformOrigin, MODEL_ID_PATTERN } from './options.ts';
import { failoverCandidates, isMultiRegionLocation } from './locations.ts';
import { prepareAttachments } from './attachments.ts';
import { buildGeminiBody, GeminiAssembly, parseGeminiResponse } from './gemini-codec.ts';
import { testMetadata, type TestMetadata } from './connection-test.ts';
import { SignatureStore } from './signatures.ts';
import { DECLARATIONS, DEFAULT_FALLBACK_MODEL, supportedLocationsForModel, type ModelCatalog } from './catalog.ts';
import { mediaPolicy } from './control.ts';
import { providerPrices } from './pricing.ts';
import { thinkingOptions } from './thinking.ts';
import { sanitizeUpstreamText } from './http.ts';
import {
  AuthSessionChangedError,
  GoogleAuthSessionGuard,
  type GoogleAuthSessionStatus,
  DEFAULT_MAX_429_ATTEMPTS,
  DEFAULT_MAX_INITIAL_COOLDOWN_WAIT_MS,
  DEFAULT_MAX_ROUNDS,
  DEFAULT_MAX_TOTAL_WAIT_MS,
  DEFAULT_POST_429_SPACING_MS,
  DEFAULT_PRIMARY_GRACE_RETRIES,
  DEFAULT_RETRY_BASE_DELAY_MS,
  DEFAULT_RETRY_MAX_DELAY_MS,
  MAX_GENERATION_ATTEMPTS,
  MODEL_429_COOLDOWN_MS,
  ModelRequestPacer,
  QUICK_RETRY_WAIT_MS,
  REGION_404_COOLDOWN_MS,
  REGION_429_COOLDOWN_MS,
  REGION_429_MAX_COOLDOWN_MS,
  REGION_STICKY_MS,
  RegionHealthTracker,
  computeJitteredBackoffMs,
  parseServerRetryDelayMs,
} from './resilience.ts';

export { REGION_404_COOLDOWN_MS, REGION_429_COOLDOWN_MS, REGION_STICKY_MS } from './resilience.ts';

const TRANSIENT_RETRY_DELAYS_MS = [1000, 4000] as const;

export type GeminiGeneration = Generation & { diagnostic?: TestMetadata };

/** Forward-compatible GenerateOptions fields added in Cortico 0.2.22+. */
export type RuntimeGenerateOptions = GenerateOptions & {
  retryWaitSignal?: AbortSignal;
  maxRetryAfterMs?: number;
};

function combinedWaitSignal(options: RuntimeGenerateOptions): AbortSignal | undefined {
  const signals = [options.signal, options.retryWaitSignal].filter((signal): signal is AbortSignal => Boolean(signal));
  return signals.length > 1 ? AbortSignal.any(signals) : signals[0];
}

function normalizedMaxRetryAfterMs(options: RuntimeGenerateOptions): number | undefined {
  const value = options.maxRetryAfterMs;
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

interface RequestBudget {
  readonly generationId: string;
  readonly attempts: ProviderAttempt[];
  remainingWaitMs: number;
  retryHintMs: number | null;
  authRetried?: boolean;
  readonly authGuard: GoogleAuthSessionGuard;
}

interface ModelRoute {
  entry: LLMProviderEntry;
  request: Request;
  options: RuntimeGenerateOptions;
  project: string;
  primaryLocation: string;
  model: string;
  origin: ItemOrigin;
  requestedServiceTier: string | null;
  fallbackClamp: boolean;
  budget: RequestBudget;
}

export interface ProviderRuntimeOptions {
  readonly cooldownMs?: number;
  readonly maxCooldownMs?: number;
  readonly unsupportedCooldownMs?: number;
  readonly stickyMs?: number;
  readonly maxRounds?: number;
  readonly max429Attempts?: number;
  readonly primaryGraceRetries?: number;
  readonly retryBaseDelayMs?: number;
  readonly retryMaxDelayMs?: number;
  readonly maxTotalWaitMs?: number;
  readonly maxInitialCooldownWaitMs?: number;
  readonly post429SpacingMs?: number;
  readonly now?: () => number;
  readonly random?: () => number;
  readonly sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export interface RegionProbeResult {
  readonly model: string;
  readonly location: string;
  readonly ok: boolean;
  readonly status: number | null;
  readonly elapsedMs: number;
  readonly serviceTier: string | null;
  readonly error?: string;
}

function canRecover429(error: unknown, options: RuntimeGenerateOptions): error is GenerationError {
  if (!(error instanceof GenerationError) || error.partial || options.diagnostic || options.signal?.aborted
    || options.retryWaitSignal?.aborted || error.cause instanceof StreamErrorEvent) return false;
  if (error.status === 429) return true;
  // A transient failure on the single retry after throttling can hand off before any output.
  const last = error.attempts.at(-1);
  const previous = error.attempts.at(-2);
  return previous?.status === 429 && previous.origin.model === last?.origin.model
    && (last?.status === null || last?.status === 408 || (last?.status ?? 0) >= 500);
}

function normalizeRegionAttempt(
  attempt: ProviderAttempt,
  generationId: string,
  ordinal: number,
  purpose: 'generation' | 'diagnostic',
): ProviderAttempt {
  return { ...attempt, generationId, ordinal, purpose };
}

// Provider-only levels (e.g. MINIMAL) travel in nativeSpec, outside the Open Responses enum.
function toRequestReasoningEffort(
  effort: string | undefined,
): 'low' | 'medium' | 'high' | 'xhigh' | undefined {
  if (effort === 'low' || effort === 'medium' || effort === 'high' || effort === 'xhigh') return effort;
  return undefined;
}

function clampSpecForFallbackModel(spec: ModelSpec | undefined, fallbackModel: string, streaming: boolean): ModelSpec {
  const declaration = DECLARATIONS.find(row => row.id === fallbackModel);
  const maxLimit = streaming
    ? declaration?.maxOutputTokens
    : declaration?.maxUnaryOutputTokens ?? declaration?.maxOutputTokens;
  const maxTokens = spec?.maxTokens !== undefined && maxLimit !== undefined
    ? Math.min(spec.maxTokens, maxLimit)
    : spec?.maxTokens;

  if (!declaration) {
    return {
      ...(spec ?? {}),
      model: fallbackModel,
      thinking: true,
      reasoningEffort: undefined,
      ...(maxTokens !== undefined ? { maxTokens } : {}),
    };
  }

  let thinking = spec?.thinking ?? true;
  let reasoningEffort = spec?.reasoningEffort;
  if (thinking && reasoningEffort && !declaration.levels.includes(reasoningEffort)) {
    reasoningEffort = reasoningEffort === 'minimal' ? 'low' : declaration.levels[declaration.levels.length - 1];
  }
  if (!thinking && declaration.levels.length === 0) {
    thinking = true;
    reasoningEffort = undefined;
  }

  return {
    ...(spec ?? {}),
    model: fallbackModel,
    thinking,
    reasoningEffort,
    ...(maxTokens !== undefined ? { maxTokens } : {}),
  };
}

export class GeminiEnterpriseProvider extends BaseProvider {
  private readonly signatures: Map<string, SignatureStore>;
  private readonly health: RegionHealthTracker;
  private readonly pacer: ModelRequestPacer;
  private readonly cooldownMs: number;
  private readonly modelCooldownMs: number;
  private readonly maxCooldownMs: number;
  private readonly unsupportedCooldownMs: number;
  private readonly stickyMs: number;
  private readonly maxRounds: number;
  private readonly max429Attempts: number;
  private readonly explicitMax429Attempts: boolean;
  private readonly primaryGraceRetries: number;
  private readonly retryBaseDelayMs: number;
  private readonly retryMaxDelayMs: number;
  private readonly maxTotalWaitMs: number;
  private readonly maxInitialCooldownWaitMs: number;
  private readonly post429SpacingMs: number;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly sleepFn: (ms: number, signal?: AbortSignal) => Promise<void>;

  constructor(
    private readonly entry: () => LLMProviderEntry,
    private readonly host: ProviderHost,
    private readonly auth: Pick<GoogleAuth, 'accessToken'> & { status?(): GoogleAuthSessionStatus },
    runtime: ProviderRuntimeOptions = {},
    private readonly catalog?: ModelCatalog,
  ) {
    super();
    this.signatures = host.resource?.('gemini-enterprise-signatures', () => new Map<string, SignatureStore>()) ?? new Map();
    this.health = host.resource?.('gemini-enterprise-region-health', () => new RegionHealthTracker()) ?? new RegionHealthTracker();
    this.pacer = host.resource?.('gemini-enterprise-request-pacer', () => new ModelRequestPacer()) ?? new ModelRequestPacer();
    this.cooldownMs = runtime.cooldownMs ?? REGION_429_COOLDOWN_MS;
    this.modelCooldownMs = runtime.cooldownMs ?? MODEL_429_COOLDOWN_MS;
    this.maxCooldownMs = runtime.maxCooldownMs ?? Math.max(this.cooldownMs, REGION_429_MAX_COOLDOWN_MS);
    this.unsupportedCooldownMs = runtime.unsupportedCooldownMs ?? (runtime.cooldownMs === 0 ? 0 : REGION_404_COOLDOWN_MS);
    this.stickyMs = runtime.stickyMs ?? (runtime.cooldownMs !== undefined ? runtime.cooldownMs : REGION_STICKY_MS);
    this.maxRounds = runtime.maxRounds ?? DEFAULT_MAX_ROUNDS;
    this.max429Attempts = runtime.max429Attempts ?? DEFAULT_MAX_429_ATTEMPTS;
    this.explicitMax429Attempts = runtime.max429Attempts !== undefined;
    this.primaryGraceRetries = runtime.primaryGraceRetries ?? DEFAULT_PRIMARY_GRACE_RETRIES;
    this.retryBaseDelayMs = runtime.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS;
    this.retryMaxDelayMs = runtime.retryMaxDelayMs ?? DEFAULT_RETRY_MAX_DELAY_MS;
    this.maxTotalWaitMs = runtime.maxTotalWaitMs ?? DEFAULT_MAX_TOTAL_WAIT_MS;
    this.maxInitialCooldownWaitMs = runtime.maxInitialCooldownWaitMs ?? DEFAULT_MAX_INITIAL_COOLDOWN_WAIT_MS;
    this.post429SpacingMs = runtime.post429SpacingMs ?? DEFAULT_POST_429_SPACING_MS;
    this.now = runtime.now ?? Date.now;
    this.random = runtime.random ?? Math.random;
    this.sleepFn = runtime.sleep ?? retryDelay;
  }

  private signatureStore(project: string, model: string): SignatureStore {
    const signatureKey = `${project}:${model}`;
    if (!this.signatures.has(signatureKey)) {
      if (this.signatures.size >= 16) this.signatures.delete(this.signatures.keys().next().value!);
      this.signatures.set(signatureKey, new SignatureStore());
    }
    return this.signatures.get(signatureKey)!;
  }

  private prepareModelPayload(
    entry: LLMProviderEntry,
    request: Request,
    options: RuntimeGenerateOptions,
    project: string,
    model: string,
    fallbackClamp: boolean,
  ): {
    body: Record<string, unknown>;
    prepared: RuntimeGenerateOptions;
    requestForModel: Request;
    signatures: SignatureStore;
  } {
    if (!MODEL_ID_PATTERN.test(model)) throw new Error('请填写 Gemini 模型 ID，不含 URL 或路径。');
    const signatures = this.signatureStore(project, model);
    const streaming = Boolean(options.onEvent);
    const fallbackSpec = fallbackClamp
      ? clampSpecForFallbackModel(options.nativeSpec ?? entry.spec, model, streaming)
      : options.nativeSpec;
    const clampedEffort = toRequestReasoningEffort(fallbackSpec?.reasoningEffort);
    const requestForModel: Request = fallbackClamp
      ? {
          ...request,
          model,
          reasoning: fallbackSpec?.thinking === false
            ? { effort: 'none' }
            : clampedEffort
              ? { effort: clampedEffort }
              : undefined,
          ...(fallbackSpec?.maxTokens !== undefined ? { max_output_tokens: fallbackSpec.maxTokens } : {}),
        }
      : request;
    const optionsForModel: GenerateOptions = fallbackClamp
      ? { ...options, nativeSpec: fallbackSpec }
      : options;

    const prepared = prepareAttachments(requestForModel, optionsForModel, {
      ...mediaPolicy(entry, model, this.catalog),
      read: handle => this.host.readBlob(handle),
    });
    const body = buildGeminiBody(requestForModel, prepared, undefined, signatures);
    const config = body.generationConfig as Record<string, unknown>;
    const declaration = DECLARATIONS.find(row => row.id === model);
    const max = streaming ? declaration?.maxOutputTokens : declaration?.maxUnaryOutputTokens ?? declaration?.maxOutputTokens;
    if (max && Number(config.maxOutputTokens) > max) {
      throw new Error(`当前调用方式的单段输出上限为 ${max} tokens；本 Provider 不自动续接长输出。`);
    }
    if (declaration?.ignoresSampling) { delete config.temperature; }
    if (requestForModel.top_p !== undefined && !declaration?.ignoresSampling) config.topP = requestForModel.top_p;
    if (requestForModel.text?.format && requestForModel.text.format.type !== 'text') {
      config.responseMimeType = 'application/json';
      if (requestForModel.text.format.type === 'json_schema') config.responseJsonSchema = requestForModel.text.format.schema;
    }
    return { body, prepared, requestForModel, signatures };
  }

  /**
   * Runs one logical region attempt without `response-http.ts`'s fixed 429 retry schedule,
   * while preserving OAuth 401 single refresh, generation telemetry, requestBytes, and
   * bounded intra-region retries for transient 5xx / timeout / network errors.
   */
  private async executeSingleRegionAttempt(
    request: Request,
    attemptOptions: RuntimeGenerateOptions,
    origin: ItemOrigin,
    transport: ResponseTransport,
    purpose: 'generation' | 'diagnostic',
    budget: RequestBudget,
    pacerKey: string,
    allowTransientRetry: boolean,
  ): Promise<Generation> {
    const { attempts, generationId, authGuard } = budget;
    const singleAttemptOptions: RuntimeGenerateOptions = { ...attemptOptions, diagnostic: true };
    let transientIndex = 0;

    for (;;) {
      authGuard.assertUnchanged();
      try {
        if (purpose === 'generation') this.pacer.noteStart(pacerKey, this.now());
        const result = await generate(request, singleAttemptOptions, origin, transport);
        for (const attempt of result.attempts) {
          attempts.push(normalizeRegionAttempt(attempt, generationId, attempts.length, purpose));
        }
        return { ...result, origin, attempts };
      } catch (error) {
        if (authGuard.isViolated) authGuard.assertUnchanged();
        if (!(error instanceof GenerationError)) throw error;
        for (const attempt of error.attempts) {
          attempts.push(normalizeRegionAttempt(attempt, generationId, attempts.length, purpose));
        }
        const lastAttempt = attempts.at(-1);

        if (error.status === 401 || error.status === 403) {
          authGuard.assertUnchanged();
        }
        if (
          purpose === 'generation'
          && attempts.length < MAX_GENERATION_ATTEMPTS
          && !attemptOptions.signal?.aborted
          && !error.partial
          && error.status === 401
          && !budget.authRetried
        ) {
          budget.authRetried = true;
          try {
            if (await transport.refresh()) continue;
          } catch (cause) {
            if (cause instanceof AuthSessionChangedError) throw cause;
            throw new GenerationError('Google OAuth refresh failed', attempts, null, origin, error.status, error.body, { cause });
          }
        }

        const cause = error.cause;
        const isStreamError = cause instanceof StreamErrorEvent;
        const isUnaryProtocolError = !attemptOptions.onEvent && cause instanceof ResponseProtocolError;
        const isRunaway = cause instanceof LLMError && cause.message === 'Provider exceeded the output character limit';
        const retryableTransient = purpose === 'generation'
          && allowTransientRetry
          && attempts.length < MAX_GENERATION_ATTEMPTS
          && error.attempts.length > 0
          && !attemptOptions.signal?.aborted
          && !attemptOptions.retryWaitSignal?.aborted
          && !error.partial
          && !isStreamError
          && !isUnaryProtocolError
          && !isRunaway
          && (error.status === 0 || error.status === 408 || error.status >= 500);

        const suffix = reqIdSuffix(lastAttempt?.requestId);
        const messageText = suffix && !error.message.endsWith(suffix) ? `${error.message}${suffix}` : error.message;
        const details = { cause: error.cause, requestBytes: 'requestBytes' in error ? error.requestBytes : null };
        const enrichedError = new GenerationError(
          messageText,
          attempts,
          error.partial,
          origin,
          error.status,
          error.body,
          details,
        );

        if (retryableTransient && transientIndex < TRANSIENT_RETRY_DELAYS_MS.length
          && TRANSIENT_RETRY_DELAYS_MS[transientIndex] <= budget.remainingWaitMs) {
          authGuard.assertUnchanged();
          const delayMs = TRANSIENT_RETRY_DELAYS_MS[transientIndex++];
          budget.remainingWaitMs -= delayMs;
          transport.log.warn('Provider attempt failed; retrying', { ordinal: attempts.length - 1, err: sanitizeUpstreamText(error.message) });
          await this.sleepBudgeted(delayMs, attemptOptions, attempts, origin, enrichedError);
          continue;
        }

        throw enrichedError;
      }
    }
  }

  private async sleepBudgeted(
    ms: number,
    options: RuntimeGenerateOptions,
    priorAttempts: ProviderAttempt[],
    origin: ItemOrigin,
    retryWaitFallback?: GenerationError,
  ): Promise<void> {
    if (ms <= 0) return;
    if (options.retryWaitSignal?.aborted && !options.signal?.aborted) {
      this.host.log.info('Provider retry wait cancelled', { ordinal: Math.max(0, priorAttempts.length - 1) });
      if (retryWaitFallback) throw retryWaitFallback;
    }
    const waitSignal = combinedWaitSignal(options);
    try {
      await this.sleepFn(ms, waitSignal);
    } catch (abortErr) {
      if (options.retryWaitSignal?.aborted && !options.signal?.aborted) {
        this.host.log.info('Provider retry wait cancelled', { ordinal: Math.max(0, priorAttempts.length - 1) });
        if (retryWaitFallback) throw retryWaitFallback;
      }
      throw new GenerationError(
        abortErr instanceof Error ? abortErr.message : String(abortErr),
        priorAttempts,
        null,
        origin,
        0,
        '',
        { cause: abortErr },
      );
    }
  }

  private async waitForRetry(route: ModelRoute, step: number, lastError?: GenerationError): Promise<boolean> {
    const { budget, options, origin } = route;
    if (options.retryWaitSignal?.aborted && !options.signal?.aborted) {
      this.host.log.info('Provider retry wait cancelled', { ordinal: Math.max(0, budget.attempts.length - 1) });
      if (lastError) throw lastError;
      return false;
    }
    const retryCap = normalizedMaxRetryAfterMs(options);
    const effectiveHint = budget.retryHintMs === null
      ? null
      : (retryCap !== undefined ? Math.min(budget.retryHintMs, retryCap) : budget.retryHintMs);
    if (budget.retryHintMs !== null && retryCap !== undefined && retryCap < budget.retryHintMs) {
      this.host.log.warn('Provider RetryInfo exceeded maxRetryAfterMs; capping wait', {
        retryAfterMs: budget.retryHintMs, maxRetryAfterMs: retryCap,
      });
    }
    const delay = computeJitteredBackoffMs(step, this.retryBaseDelayMs, Math.min(this.retryMaxDelayMs, budget.remainingWaitMs), effectiveHint, this.random);
    // A long server hint rules out another attempt on this model inside the chat budget.
    if ((effectiveHint ?? 0) > delay || (delay === 0 && this.retryBaseDelayMs > 0)) return false;
    budget.remainingWaitMs -= delay;
    budget.retryHintMs = null;
    await this.sleepBudgeted(delay, options, budget.attempts, origin, lastError);
    budget.authGuard.assertUnchanged();
    return true;
  }

  private async executeModelWithResilience(route: ModelRoute, max429: number, recoveryStep = 0, rescueLocation?: string): Promise<GeminiGeneration> {
    const { entry, request, options, project, primaryLocation, model, origin, requestedServiceTier, fallbackClamp, budget } = route;
    const authGuard = budget.authGuard;
    authGuard.assertUnchanged();
    const { body, prepared, requestForModel, signatures } = this.prepareModelPayload(
      entry,
      request,
      options,
      project,
      model,
      fallbackClamp,
    );
    const effectiveRequest: Request = requestedServiceTier === 'priority'
      ? { ...requestForModel, service_tier: 'priority' }
      : requestForModel;
    const method = options.onEvent ? 'streamGenerateContent?alt=sse' : 'generateContent';
    const failoverEnabled = !rescueLocation && !fallbackClamp && entry.options?.failoverOn429 === true && !options.diagnostic;
    const pacerKey = `${project}:${model}`;
    const plan = failoverEnabled
      ? this.health.planCandidates(project, model, primaryLocation, entry.options?.failoverLocations, this.now())
      : null;
    // Preserve full ordered pool (fresh first, then cooling regions by earliest expiry) so a single
    // fresh region returning 404/429 can still fail over to remaining viable regions.
    let viable = plan ? [...plan.locations] : [rescueLocation ?? primaryLocation];
    // A recovery probe gets one shot. Prefer fresh regions when present; otherwise rotate across viable.
    if (recoveryStep) {
      const probePool = plan?.fresh.size ? [...plan.fresh] : viable;
      if (probePool.length > 0) viable = [probePool[recoveryStep % probePool.length]];
    }
    let first429: GenerationError | undefined;
    let last404: GenerationError | undefined;
    let total429Count = 0;
    let graceRetriesUsed = 0;
    let warnedRegionalPriority = false;
    const effectiveMaxRounds = failoverEnabled ? this.maxRounds : max429;

    for (let round = 0; round < effectiveMaxRounds && viable.length > 0; round++) {
      const nextRoundViable: string[] = [];
      let roundHad429 = false;

      for (let idx = 0; idx < viable.length; idx++) {
        const activeLocation = viable[idx];
        const locationKey = `${project}:${model}:${activeLocation}`;
        const activeOrigin = platformOrigin(activeLocation);
        const endpoint = `${activeOrigin}/v1/projects/${project}/locations/${activeLocation}/publishers/google/models/${encodeURIComponent(model)}:${method}`;
        const usePriorityHeader = requestedServiceTier === 'priority' && isMultiRegionLocation(activeLocation);
        if (requestedServiceTier === 'priority' && !usePriorityHeader && !warnedRegionalPriority) {
          warnedRegionalPriority = true;
          this.host.log.warn('Priority PayGo is supported only on global, us, and eu endpoints; falling back to standard PayGo on regional endpoint', {
            model, project, location: activeLocation,
          });
        }

        const attemptOptions: GenerateOptions = !prepared.quote
          ? prepared
          : {
              ...prepared,
              quote: at => quotePrices(
                entry,
                effectiveRequest,
                at,
                providerPrices(model, activeLocation, at.startedAt, usePriorityHeader ? 'priority' : 'standard'),
              ),
            };

        let diagnostic: TestMetadata | undefined;
        const transport: ResponseTransport = {
          url: endpoint,
          body,
          headers: async () => {
            authGuard.assertUnchanged();
            const token = await this.auth.accessToken();
            authGuard.assertUnchanged();
            return {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
              'x-goog-user-project': project,
              ...(usePriorityHeader ? { 'X-Vertex-AI-LLM-Shared-Request-Type': 'priority' } : {}),
            };
          },
          refresh: async () => {
            authGuard.assertUnchanged();
            await this.auth.accessToken(true);
            authGuard.assertUnchanged();
            return true;
          },
          assembly: () => new GeminiAssembly(effectiveRequest, signatures),
          parse: raw => {
            const parsed = parseGeminiResponse(raw, effectiveRequest, signatures);
            if (options.diagnostic) diagnostic = testMetadata(raw);
            return parsed;
          },
          log: this.host.log,
          succeeded: () => {},
          failure: async () => false,
        };

        let retrySameRegion = true;
        while (retrySameRegion) {
          retrySameRegion = false;
          try {
            const result = await this.executeSingleRegionAttempt(
              effectiveRequest,
              attemptOptions,
              origin,
              transport,
              options.diagnostic ? 'diagnostic' : 'generation',
              budget,
              pacerKey,
              !rescueLocation && !recoveryStep && !fallbackClamp && total429Count === 0,
            );
            if (!options.diagnostic) {
              this.health.markSuccess(project, model, activeLocation, primaryLocation, this.now(), this.stickyMs);
              this.pacer.noteSuccess(pacerKey);
            }
            const finalTier = result.attempts.at(-1)?.serviceTier ?? null;
            if (usePriorityHeader && finalTier === 'standard') {
              if (!options.diagnostic) this.pacer.pausePriority(pacerKey, this.now());
              this.host.log.warn('Gemini Enterprise Priority PayGo request was served as Standard PayGo (ON_DEMAND)', {
                model, project, location: activeLocation,
              });
            }
            return diagnostic ? { ...result, diagnostic } : result;
          } catch (error) {
            if (!(error instanceof GenerationError)) throw error;
            if (options.diagnostic || options.signal?.aborted || error.partial || error.cause instanceof StreamErrorEvent) throw error;
            authGuard.assertUnchanged();

            if (error.status === 404 && failoverEnabled && (first429 || activeLocation !== primaryLocation)) {
              last404 = error;
              this.health.mark404(locationKey, this.now(), this.unsupportedCooldownMs);
              this.health.clearSticky(project, model, activeLocation);
              this.host.log.warn('Fallback region returned 404 for model; removing from rotation', {
                model, project, location: activeLocation,
              });
              if (budget.attempts.length >= MAX_GENERATION_ATTEMPTS) throw first429 ?? error;
              break;
            }

            if (error.status === 429) {
              first429 ??= error;
              roundHad429 = true;
              total429Count++;
              budget.retryHintMs = parseServerRetryDelayMs(error.body);
              this.pacer.note429(pacerKey, this.post429SpacingMs);
              if (usePriorityHeader) this.pacer.pausePriority(pacerKey, this.now());

              const canGraceRetry = plan
                && viable.length > 1
                && round === 0
                && idx === 0
                && plan.fresh.has(activeLocation)
                && graceRetriesUsed < this.primaryGraceRetries
                && total429Count < max429
                && budget.attempts.length < MAX_GENERATION_ATTEMPTS;
              if (canGraceRetry) {
                if (!await this.waitForRetry(route, 0, error)) throw error;
                graceRetriesUsed++;
                retrySameRegion = true;
                continue;
              }
              this.health.clearSticky(project, model, activeLocation);
              this.health.mark429(locationKey, this.now(), this.cooldownMs, this.maxCooldownMs, budget.retryHintMs);
              nextRoundViable.push(activeLocation);

              if (total429Count >= max429 || budget.attempts.length >= MAX_GENERATION_ATTEMPTS) throw error;

              if (failoverEnabled && idx + 1 < viable.length) {
                if (budget.retryHintMs !== null && !await this.waitForRetry(route, 0, error)) throw error;
                this.host.log.warn('HTTP 429 on Gemini Enterprise region; failing over to next region', {
                  model, project, from: activeLocation, to: viable[idx + 1], round: round + 1,
                });
              }
              break;
            }

            throw first429 && error.status === 404 ? first429 : error;
          }
        }
      }

      viable = nextRoundViable;
      if (!roundHad429 || viable.length === 0 || total429Count >= max429 || round + 1 >= effectiveMaxRounds) {
        break;
      }
      const backoffStep = failoverEnabled ? round + 1 : round;
      if (budget.attempts.length >= MAX_GENERATION_ATTEMPTS || !await this.waitForRetry(route, backoffStep, first429)) break;
    }

    if (first429 || last404) throw first429 ?? last404;
    throw new Error('No Gemini Enterprise regions available');
  }

  private async runModel(route: ModelRoute, hasBackup: boolean): Promise<Generation> {
    const { project, model, primaryLocation, requestedServiceTier, options, entry, budget, origin } = route;
    const key = `${project}:${model}`;
    budget.authGuard.assertUnchanged();
    const release = await this.pacer.acquire(key, options.signal);
    try {
      budget.authGuard.assertUnchanged();
      const state = this.pacer.state(key, this.now());
      if (state.remainingMs > 0 && (hasBackup || state.remainingMs > Math.min(this.maxInitialCooldownWaitMs, budget.remainingWaitMs))) {
        throw new GenerationError(`HTTP 429: ${model} 冷却中，${Math.ceil(state.remainingMs / 1000)} 秒后可重试。`,
          budget.attempts, null, origin, 429);
      }
      const delay = Math.max(state.remainingMs, Math.min(state.spacingMs, budget.remainingWaitMs));
      const cooldownError = state.remainingMs > 0
        ? new GenerationError(`HTTP 429: ${model} 冷却中，${Math.ceil(state.remainingMs / 1000)} 秒后可重试。`,
            budget.attempts, null, origin, 429)
        : undefined;
      await this.sleepBudgeted(delay, options, budget.attempts, origin, cooldownError);
      budget.remainingWaitMs = Math.max(0, budget.remainingWaitMs - delay);
      budget.authGuard.assertUnchanged();

      // With a backup, the second primary 429 hands off immediately. Otherwise Priority
      // can replace the final Standard try, never add a round of visits to every endpoint.
      const failover = entry.options?.failoverOn429 === true;
      const supported = supportedLocationsForModel(model);
      const canUsePriorityAt = (loc: string) => isMultiRegionLocation(loc) && (!supported || supported.includes(loc));
      const cap = state.failures || route.fallbackClamp ? 1
        : hasBackup ? Math.min(2, this.max429Attempts)
        : failover && !this.explicitMax429Attempts ? 4 : this.max429Attempts;
      const rescue = !hasBackup && cap > 1 && state.priorityAllowed && entry.options?.escalatePriorityOn429 === true && requestedServiceTier !== 'priority'
        ? (failover ? failoverCandidates(primaryLocation, entry.options?.failoverLocations, supported) : [primaryLocation]).find(canUsePriorityAt)
        : undefined;
      try {
        return await this.executeModelWithResilience(route, rescue ? cap - 1 : cap, state.failures);
      } catch (error) {
        if (!canRecover429(error, options)) throw error;
        budget.authGuard.assertUnchanged();
        let terminal = error;
        if (error.status === 429 && rescue && budget.attempts.length < MAX_GENERATION_ATTEMPTS && await this.waitForRetry(route, 0, error)) {
          this.host.log.warn('Trying Priority PayGo once within the 429 budget', { model, location: rescue });
          try {
            return await this.executeModelWithResilience({ ...route, requestedServiceTier: 'priority' }, 1, 0, rescue);
          } catch (rescueError) {
            if (rescueError instanceof AuthSessionChangedError) throw rescueError;
            if (!options.signal?.aborted) this.pacer.pausePriority(key, this.now());
            if (canRecover429(rescueError, options)) terminal = rescueError;
            else if (!(rescueError instanceof GenerationError && rescueError.status === 404 && !rescueError.partial && !options.signal?.aborted)) {
              throw rescueError;
            }
          }
        }
        const cooldownMs = this.pacer.noteExhausted(key, this.now(), this.modelCooldownMs, this.maxCooldownMs, budget.retryHintMs);
        this.host.log.warn('Gemini HTTP 429 budget exhausted', { model, cooldownMs, attempts: budget.attempts.length });
        throw terminal;
      }
    } finally {
      // Release before acquiring a backup gate: two endpoints can have opposite fallback routes.
      release();
    }
  }

  async respond(request: Request, options: RuntimeGenerateOptions = {}): Promise<GeminiGeneration> {
    const authGuard = new GoogleAuthSessionGuard(this.auth);
    const entry = this.entry();
    const project = projectId(String(entry.options?.project ?? ''));
    const primaryLocation = locationId(String(entry.options?.location ?? 'global'));
    const primaryOrigin = platformOrigin(primaryLocation);
    const model = request.model ?? '';
    if (!MODEL_ID_PATTERN.test(model)) throw new Error('请填写 Gemini 模型 ID，不含 URL 或路径。');

    const requestedServiceTier = request.service_tier && request.service_tier !== 'default'
      ? request.service_tier
      : entry.serviceTier || null;
    const baseOrigin: ItemOrigin = options.origin ?? {
      instance: 'gemini-enterprise',
      module: 'gemini-enterprise',
      model,
      compatibilityDomain: `${primaryOrigin}/${project}/${primaryLocation}`,
    };

    const configured = typeof entry.options?.fallbackModel === 'string' ? entry.options.fallbackModel.trim() : '';
    const fallbackModel = configured || DEFAULT_FALLBACK_MODEL;
    const hasBackup = entry.options?.fallbackModelOn429 === true && fallbackModel !== model && MODEL_ID_PATTERN.test(fallbackModel);
    const budget: RequestBudget = {
      generationId: crypto.randomUUID(), attempts: [], retryHintMs: null,
      remainingWaitMs: hasBackup ? Math.min(QUICK_RETRY_WAIT_MS, this.maxTotalWaitMs) : this.maxTotalWaitMs,
      authGuard,
    };
    const primary: ModelRoute = {
      entry, request, options, project, primaryLocation, model, origin: baseOrigin,
      requestedServiceTier, fallbackClamp: false, budget,
    };
    if (options.diagnostic) return this.executeModelWithResilience(primary, 1);
    try {
      return await this.runModel(primary, hasBackup);
    } catch (error) {
      if (!hasBackup || !canRecover429(error, options) || budget.attempts.length >= MAX_GENERATION_ATTEMPTS) throw error;
      budget.authGuard.assertUnchanged();
      const backupSupported = supportedLocationsForModel(fallbackModel);
      const backupLocation = backupSupported && !backupSupported.includes(primaryLocation) && entry.options?.failoverOn429 === true
        ? (failoverCandidates(primaryLocation, entry.options?.failoverLocations, backupSupported).find(loc => backupSupported.includes(loc)) ?? primaryLocation)
        : primaryLocation;
      const backupKey = `${project}:${fallbackModel}:${backupLocation}`;
      if (this.health.unsupported(backupKey, this.now())) throw error;
      budget.retryHintMs = null;
      // Grant the backup route a fresh bounded spacing budget so primary's wait cannot zero out backup pacing.
      budget.remainingWaitMs = Math.min(QUICK_RETRY_WAIT_MS, this.maxTotalWaitMs);
      const fallbackOrigin: ItemOrigin = { ...baseOrigin, model: fallbackModel };
      this.host.log.warn('Switching to configured Gemini backup after HTTP 429', { from: model, to: fallbackModel, location: backupLocation });
      try {
        return await this.runModel({ ...primary, primaryLocation: backupLocation, model: fallbackModel, origin: fallbackOrigin, fallbackClamp: true }, false);
      } catch (fallbackError) {
        if (fallbackError instanceof AuthSessionChangedError) throw fallbackError;
        if (fallbackError instanceof GenerationError) {
          if (fallbackError.status === 404 && !fallbackError.partial && !options.signal?.aborted) {
            this.health.mark404(backupKey, this.now(), this.unsupportedCooldownMs);
            throw error;
          }
          throw fallbackError;
        }
        if (options.signal?.aborted) {
          throw new GenerationError('Backup request cancelled', budget.attempts, null, fallbackOrigin, 0, '', { cause: fallbackError });
        }
        // Payload preparation validates the original attachment bytes before sending.
        this.host.log.warn('Cannot prepare Gemini backup request', {
          model: fallbackModel, err: sanitizeUpstreamText(fallbackError instanceof Error ? fallbackError.message : String(fallbackError)),
        });
        throw error;
      }
    }
  }

  /**
   * Sends a single non-mutating diagnostic probe to a specific `(model, location)` pair
   * without updating cooldowns or waiting on the generation pacer.
   */
  async probeLocation(params: {
    location: string;
    model: string;
    serviceTier?: string | null;
    signal?: AbortSignal;
  }): Promise<RegionProbeResult> {
    const authGuard = new GoogleAuthSessionGuard(this.auth);
    const entry = this.entry();
    const project = projectId(String(entry.options?.project ?? ''));
    const targetLocation = locationId(params.location);
    const targetModel = params.model;
    const requestedServiceTier = params.serviceTier ?? entry.serviceTier ?? null;
    const spec: ModelSpec = {
      model: targetModel,
      thinking: thinkingOptions(targetModel).levels.length === 0,
      reasoningEffort: undefined,
      maxTokens: 64,
    };
    const context = [message('user', 'Reply briefly with OK.')];
    const req = responseRequest(spec, context);
    const origin: ItemOrigin = {
      instance: 'gemini-enterprise',
      module: 'gemini-enterprise',
      model: targetModel,
      compatibilityDomain: `${platformOrigin(targetLocation)}/${project}/${targetLocation}`,
    };
    const startedAt = this.now();
    try {
      const result = await this.executeModelWithResilience({
        entry, request: req, options: { context, nativeSpec: spec, diagnostic: true, signal: params.signal },
        project, primaryLocation: targetLocation, model: targetModel, origin, requestedServiceTier, fallbackClamp: false,
        budget: { generationId: crypto.randomUUID(), attempts: [], remainingWaitMs: 0, retryHintMs: null, authGuard },
      }, 1);
      const last = result.attempts.at(-1);
      return {
        model: targetModel,
        location: targetLocation,
        ok: true,
        status: last?.status ?? 200,
        elapsedMs: Math.max(0, this.now() - startedAt),
        serviceTier: last?.serviceTier ?? null,
      };
    } catch (error) {
      const status = error instanceof GenerationError ? error.status : null;
      const rawMessage = error instanceof Error ? error.message : String(error);
      return {
        model: targetModel,
        location: targetLocation,
        ok: false,
        status,
        elapsedMs: Math.max(0, this.now() - startedAt),
        serviceTier: null,
        error: sanitizeUpstreamText(rawMessage, [], 180),
      };
    }
  }
}
