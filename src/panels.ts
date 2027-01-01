import type { ProviderWebUiHost } from 'cortico/providers/webui/types.ts';
import type { WebUiPageContribution } from 'cortico/web/shared/webui-protocol.ts';
import type { LLMProviderEntry } from 'cortico/core/types.ts';
import { connectionBlocks } from 'cortico/providers/webui/config.ts';
import { type PlatformControl, capabilities } from './control.ts';
import { projectId } from './cloud.ts';
import { MULTI_REGION_LOCATIONS, failoverCandidates, isMultiRegionLocation, locationId, parseFailoverLocations } from './locations.ts';
import { MODEL_ID_PATTERN } from './options.ts';
import type { MonitoringResult } from './monitoring.ts';
import { responseRequest } from 'cortico/protocol/open-responses/context-helpers.ts';
import { message } from 'cortico/protocol/open-responses/context.ts';
import { livePricingStatus, modelPricing, type TokenRates } from './pricing.ts';
import { thinkingOptions } from './thinking.ts';
import { DECLARATIONS, DEFAULT_FALLBACK_MODEL, isGemini4Model, supportedLocationsForModel, type ModelCatalog } from './catalog.ts';
import type { GeminiEnterpriseProvider, GeminiGeneration, RegionProbeResult } from './native.ts';
import type { ConnectionTestResult } from './connection-test.ts';
import { parseJsonText, sanitizeUpstreamText } from './http.ts';
import { i18n, msg } from './locales/index.ts';

type DiagnosisHint =
  | 'control-model-healthy'
  | 'priority-downgraded'
  | 'single-region-unsupported'
  | 'global-healthy'
  | 'fallback-region-healthy'
  | 'all-throttled';

/** Forward-compatible ConnectionLayoutGroup shape (Cortico 0.2.22+ / 0.3.0). */
type LayoutField =
  | 'baseUrl' | 'key' | 'secret' | 'multimodal'
  | 'model' | 'reasoning' | 'serviceTier'
  | 'temperature' | 'maxTokens' | 'contextWindow'
  | 'maxRetryAfterMs' | 'pricing';
type LayoutItem = { field: LayoutField } | { option: string } | { panel: string } | { caption: string };
interface LayoutGroup {
  id: string;
  title: string;
  defaultOpen?: boolean;
  items: readonly LayoutItem[];
}
export interface PlatformWebUiContribution extends Partial<WebUiPageContribution> {
  layout?: readonly LayoutGroup[];
}

export function platformWebUi(host: ProviderWebUiHost): PlatformWebUiContribution {
  const blocks = connectionBlocks(host.language);
  const overlay = () => i18n.clientOverlay(host.language, 'ui.');

  const buildPricingPayload = (entry: LLMProviderEntry) => {
    const selectedModel = entry.spec?.model ?? '';
    const location = String(entry.options?.location ?? 'global');
    const serviceTier = entry.serviceTier ?? '';
    const now = Date.now();
    const base = modelPricing(selectedModel, location, now, serviceTier || null);
    const failoverOn429 = entry.options?.failoverOn429 === true;
    const escalatePriorityOn429 = entry.options?.escalatePriorityOn429 === true;
    const fallbackModelOn429 = entry.options?.fallbackModelOn429 === true;
    const fallbackModel = typeof entry.options?.fallbackModel === 'string' && entry.options.fallbackModel.trim()
      ? entry.options.fallbackModel.trim()
      : DEFAULT_FALLBACK_MODEL;

    const strategyRates: {
      regionalFailover?: TokenRates;
      priorityRescue?: TokenRates;
      backupModel?: { model: string; rates: TokenRates };
    } = {};

    if (base.status === 'available') {
      if (location === 'global' && failoverOn429) {
        const reg = modelPricing(selectedModel, 'us', now, serviceTier || null);
        if (reg.rates) strategyRates.regionalFailover = reg.rates;
      }
      const fastBackup = fallbackModelOn429 && fallbackModel !== selectedModel && MODEL_ID_PATTERN.test(fallbackModel);
      const supported = supportedLocationsForModel(selectedModel);
      const canUsePriorityAt = (loc: string) => isMultiRegionLocation(loc) && (!supported || supported.includes(loc));
      const rescueLocation = (failoverOn429 ? failoverCandidates(location, entry.options?.failoverLocations, supported) : [location]).find(canUsePriorityAt);
      if (!fastBackup && rescueLocation && serviceTier !== 'priority' && escalatePriorityOn429) {
        const prio = modelPricing(selectedModel, rescueLocation, now, 'priority');
        if (prio.rates) strategyRates.priorityRescue = prio.rates;
      }
      if (fastBackup) {
        const fb = modelPricing(fallbackModel, location, now, serviceTier || null);
        if (fb.rates) strategyRates.backupModel = { model: fallbackModel, rates: fb.rates };
      }
    }

    const localeOverlay = overlay();
    return {
      ...base,
      customPricing: entry.pricing?.some(price => price.models.includes('*') || price.models.includes(selectedModel)) ?? false,
      liveStatus: livePricingStatus(),
      failoverOn429,
      escalatePriorityOn429,
      fallbackModelOn429,
      fallbackModel,
      strategyRates,
      ...(localeOverlay ? { localeOverlay } : {}),
    };
  };

  const buildStudioState = (entry: LLMProviderEntry, catalog?: ModelCatalog) => {
    const localeOverlay = overlay();
    return {
      ...capabilities(entry, entry.spec, [], catalog),
      thinking: thinkingOptions(entry.spec?.model ?? ''),
      pricing: buildPricingPayload(entry),
      ...(localeOverlay ? { localeOverlay } : {}),
    };
  };

  return {
    panels: [
      { id: 'google', title: msg(host.language, 'panel.google.title'), defaultOpen: true },
      blocks.model,
      {
        id: 'model-studio',
        title: msg(host.language, 'panel.modelStudio.title'),
        description: msg(host.language, 'panel.modelStudio.desc'),
        defaultOpen: true,
        getMethods: ['input-capabilities', 'model-pricing'],
      },
      { id: 'balance', title: msg(host.language, 'panel.balance.title'), defaultOpen: false },
    ],
    layout: [
      {
        id: 'google',
        title: msg(host.language, 'panel.google.title'),
        defaultOpen: true,
        items: [{ panel: 'google' }],
      },
      {
        id: 'model',
        title: blocks.model.title,
        defaultOpen: true,
        items: [{ field: 'model' }, { field: 'reasoning' }, { field: 'serviceTier' }],
      },
      {
        id: 'model-studio',
        title: msg(host.language, 'panel.modelStudio.title'),
        defaultOpen: true,
        items: [{ panel: 'model-studio' }],
      },
      {
        id: 'advanced',
        title: msg(host.language, 'panel.advanced.title'),
        defaultOpen: false,
        items: [{ field: 'temperature' }, { field: 'maxTokens' }, { field: 'contextWindow' }],
      },
      {
        id: 'balance',
        title: msg(host.language, 'panel.balance.title'),
        defaultOpen: false,
        items: [{ panel: 'balance' }],
      },
    ],
    invoke: async (panel, method, args) => {
      if (!['google', 'model-studio', 'inputs', 'pricing-info', 'balance'].includes(panel)) {
        throw new Error('Unknown Gemini Enterprise panel');
      }
      const raw = args[0] as Record<string, unknown> | undefined;
      if (!raw || typeof raw.name !== 'string') throw new Error('请选择「GCP 云桥」连接。');
      const name = raw.name;
      let entry = host.entries().find(item => item.name === name)?.entry;
      if (!entry) throw new Error('找不到这条「GCP 云桥」连接。');
      const string = (key: string, max = 4096): string => {
        if (typeof raw[key] !== 'string' || (raw[key] as string).length > max) throw new Error(`Invalid ${key}`);
        return raw[key] as string;
      };

      if (panel === 'model-studio' || panel === 'inputs' || panel === 'pricing-info') {
        if (method === 'model-pricing') {
          return buildPricingPayload(entry);
        }
        const control = host.instance(name).control as PlatformControl | undefined;
        const catalog = control?.catalog;
        if (method === 'studio-state') {
          return buildStudioState(entry, catalog);
        }
        if (method === 'refresh-pricing') {
          const refresh = typeof control?.livePricing?.refresh === 'function'
            ? await control.livePricing.refresh({ force: raw.force === true })
            : { live: false, fetchedAt: null, checkedAt: null, modelCount: 0, error: 'Live pricing unavailable' };
          return { refresh, pricing: buildPricingPayload(entry), state: buildStudioState(entry, catalog) };
        }
        if (method === 'input-capabilities') {
          const mimes = raw.mimes ?? [];
          if (!Array.isArray(mimes) || mimes.length > 128 || mimes.some(mime => typeof mime !== 'string' || mime.length > 256 || !mime.includes('/'))) {
            throw new Error('Invalid MIME query');
          }
          const localeOverlay = overlay();
          return {
            ...capabilities(entry, entry.spec, mimes, catalog),
            thinking: thinkingOptions(entry.spec?.model ?? ''),
            ...(localeOverlay ? { localeOverlay } : {}),
          };
        }
        if (method === 'set-input') {
          if (!['image', 'audio', 'video', 'file'].includes(String(raw.kind)) || typeof raw.enabled !== 'boolean') {
            throw new Error('Invalid input setting');
          }
          const state = capabilities(entry, entry.spec, [], catalog);
          if (raw.model !== undefined && raw.model !== state.model) throw new Error('模型已改变，请重新选择。');
          if (raw.enabled && !state.inputs.find(input => input.kind === raw.kind)?.available) {
            throw new Error('该模型没有此输入类型的已知声明。');
          }
          const options = { ...entry.options };
          if (raw.kind !== 'image') options[raw.kind === 'audio' ? 'inputAudio' : raw.kind === 'video' ? 'inputVideo' : 'inputFiles'] = raw.enabled;
          host.save(name, { ...entry, options, ...(raw.kind === 'image' ? { multimodal: raw.enabled } : {}) });
          const updated = host.entries().find(item => item.name === name)!.entry;
          return buildStudioState(updated, catalog);
        }
        throw new Error('Unknown model studio action');
      }

      const control = host.instance(name).control as PlatformControl;
      const selected = (project: string) =>
        host.entries().find(item => item.name === name)?.entry.options?.project === project
        && host.instance(name).control === control;
      const draft = control.draftProfile;
      if (host.editing && draft && draft !== entry.options?.oauthProfile) {
        entry = { ...entry, options: { ...entry.options, oauthProfile: draft } };
        host.save(name, entry);
      }
      if (panel === 'balance') {
        const project = String(entry.options?.project ?? '');
        const localeOverlay = overlay();
        if (method === 'enable-monitoring') {
          if (raw.confirmed !== true || raw.project !== project || !project) return { monitoring: 'stale' };
          const monitoring = await control.activateMonitoring(projectId(project), raw.activation, () => selected(project));
          return { monitoring };
        }
        if (method === 'monitoring-status') {
          const hours = raw.hours ?? 12;
          if (hours !== 1 && hours !== 12 && hours !== 24) throw new Error('Invalid monitoring interval');
          const model = entry.spec?.model;
          const { signedIn, session } = control.status();
          const result: MonitoringResult = !signedIn || !session ? { status: 'signed-out' }
            : !project ? { status: 'no-project' }
            : !model ? { status: 'no-model' }
            : !control.approveMonitoring(session, raw.consent) ? { status: 'consent-required', session }
            : { status: 'ready', snapshot: await control.monitoring.read(project, model, hours) };
          if (session !== control.status().session) return { status: 'signed-out' };
          if (result.status === 'ready' && session) {
            if (!selected(project)) return { status: 'no-project' };
            const check = result.snapshot.diagnosis;
            const token = control.offerMonitoring(project, session, check?.state === 'disabled' ? check.parent : undefined);
            if (token) result.activation = token;
          }
          return localeOverlay ? { ...result, localeOverlay } : result;
        }
        if (method !== 'billing-status') throw new Error('Unknown billing action');
        const projectQuery = project ? `?project=${encodeURIComponent(project)}` : '';
        const base = {
          project,
          remaining: null,
          currency: null as string | null,
          creditsUrl: 'https://console.cloud.google.com/billing/credits',
          reportsUrl: 'https://console.cloud.google.com/billing/reports',
          budgetsUrl: 'https://console.cloud.google.com/billing/budgets',
          usageTierUrl: `https://console.cloud.google.com/agent-platform/dashboard${projectQuery}`,
          ...(localeOverlay ? { localeOverlay } : {}),
        };
        const { signedIn, session } = control.status();
        const stale = () => {
          const status = control.status();
          const latest = host.entries().find(item => item.name === name)?.entry;
          return !status.signedIn || status.session !== session || project !== latest?.options?.project
            || latest.options?.oauthProfile !== entry?.options?.oauthProfile;
        };
        const cleared = { ...base, status: 'signed-out', project: '', usageTierUrl: 'https://console.cloud.google.com/agent-platform/dashboard' };
        if (!signedIn) return cleared;
        if (!project) return { ...base, status: 'no-project' };
        let billing;
        try { billing = await control.cloud.billing(projectId(project)); }
        catch (error) { if (stale()) return cleared; throw error; }
        if (stale()) return cleared;
        const accountName = billing.billingAccountName ?? null;
        let displayName: string | null = null;
        let accountOpen: boolean | null = null;
        let currency: string | null = null;
        if (accountName && typeof control.cloud.billingAccount === 'function') {
          try {
            const detail = await control.cloud.billingAccount(accountName);
            displayName = detail.displayName;
            accountOpen = detail.open;
            currency = detail.currencyCode ?? null;
          } catch { /* Caller may only have project billing viewer permission. */ }
        }
        if (stale()) return cleared;
        const accountId = accountName?.startsWith('billingAccounts/') ? accountName.slice('billingAccounts/'.length) : '';
        const query = accountId ? `?billingAccount=${encodeURIComponent(accountId)}` : '';
        return {
          ...base,
          status: 'unavailable',
          currency,
          billingEnabled: billing.billingEnabled === true,
          billingAccount: accountName,
          billingAccountDisplayName: displayName,
          billingAccountOpen: accountOpen,
          reportsUrl: `https://console.cloud.google.com/billing/reports${query}`,
          budgetsUrl: `https://console.cloud.google.com/billing/budgets${query}`,
        };
      }
      if (control.status().busy && ['import-client', 'import-json', 'reset-client', 'login', 'cancel-login', 'logout', 'revoke', 'select-project', 'set-routing', 'diagnose-429'].includes(method)) {
        throw new Error('请等待项目操作完成。');
      }
      if (method === 'status') {
        const localeOverlay = overlay();
        const selectedModel = entry.spec?.model ?? '';
        const currentProject = String(entry.options?.project ?? '');
        return {
          saved: !host.editing, draftLogin: Boolean(control.draftProfile),
          ...control.status(),
          project: currentProject,
          readiness: control.readinessFor?.(currentProject) ?? null,
          location: String(entry.options?.location ?? 'global'),
          serviceTier: entry.serviceTier ?? '',
          failoverOn429: entry.options?.failoverOn429 === true,
          failoverLocations: Array.isArray(entry.options?.failoverLocations) ? entry.options.failoverLocations : [],
          escalatePriorityOn429: entry.options?.escalatePriorityOn429 === true,
          fallbackModelOn429: entry.options?.fallbackModelOn429 === true,
          fallbackModel: String(entry.options?.fallbackModel ?? ''),
          model: selectedModel,
          modelSupportedLocations: supportedLocationsForModel(selectedModel) ?? null,
          declaredModels: DECLARATIONS.map(row => row.id),
          defaultFallbackModel: DEFAULT_FALLBACK_MODEL,
          ...(localeOverlay ? { localeOverlay } : {}),
        };
      }
      const clearAccountSelection = () => {
        control.clearSession?.();
        const latest = host.entries().find(item => item.name === name)?.entry;
        if (!latest) return;
        const options = { ...latest.options };
        delete options.project;
        const { spec: _spec, ...rest } = latest;
        host.save(name, { ...rest, options });
      };
      if (method === 'import-client') {
        const res = control.importFile(string('path'));
        clearAccountSelection();
        return res;
      }
      if (method === 'import-json') {
        const json = string('json', 64 * 1024);
        const res = control.auth.importClient(parseJsonText(json, 'OAuth client'));
        clearAccountSelection();
        return res;
      }
      if (method === 'reset-client') {
        const res = control.auth.resetClient();
        clearAccountSelection();
        return res;
      }
      if (method === 'login') return control.auth.login();
      if (method === 'cancel-login') return control.auth.cancelLogin();
      if (method === 'revoke') {
        await control.exclusive(() => control.auth.revoke(string('session', 64)));
        clearAccountSelection();
        return control.status();
      }
      if (method === 'logout') {
        if (control.status().busy) throw new Error('请等待项目操作完成再退出。');
        control.auth.logout();
        clearAccountSelection();
        return control.status();
      }
      if (method === 'projects') return control.cloud.projects();
      if (method === 'billing-accounts') return control.cloud.billingAccounts();
      if (method === 'create-project') {
        const created = await control.createProject(projectId(string('project')), string('displayName', 100), typeof raw.parent === 'string' ? raw.parent : undefined);
        const latest = host.entries().find(item => item.name === name)?.entry;
        if (!latest) throw new Error(`项目 ${created.projectId} 已创建，但端点已被删除；请在新端点选择该项目。`);
        control.invalidateMonitoring();
        control.clearReadiness?.();
        host.save(name, { ...latest, options: { ...latest.options, project: created.projectId } });
        return created;
      }
      if (method === 'select-project') {
        if (raw.session !== undefined && raw.session !== control.status().session) throw new Error('Google 登录已改变，请重新确认。');
        const project = projectId(string('project'));
        const location = raw.location !== undefined ? locationId(string('location')) : locationId(String(entry.options?.location ?? 'global'));
        if (entry.options?.project !== project) {
          control.invalidateMonitoring();
          control.clearReadiness?.();
        }
        host.save(name, { ...entry, options: { ...entry.options, project, location } });
        return { project, location };
      }
      if (method === 'set-routing') {
        const options = { ...entry.options };
        if (raw.location !== undefined) options.location = locationId(string('location'));
        if (raw.failoverOn429 !== undefined) {
          if (typeof raw.failoverOn429 !== 'boolean') throw new Error('Invalid failoverOn429');
          options.failoverOn429 = raw.failoverOn429;
        }
        if (raw.failoverLocations !== undefined) {
          const parsed = parseFailoverLocations(raw.failoverLocations);
          if (parsed.length > 0) options.failoverLocations = parsed;
          else delete options.failoverLocations;
        }
        if (raw.escalatePriorityOn429 !== undefined) {
          if (typeof raw.escalatePriorityOn429 !== 'boolean') throw new Error('Invalid escalatePriorityOn429');
          options.escalatePriorityOn429 = raw.escalatePriorityOn429;
        }
        if (raw.fallbackModelOn429 !== undefined) {
          if (typeof raw.fallbackModelOn429 !== 'boolean') throw new Error('Invalid fallbackModelOn429');
          options.fallbackModelOn429 = raw.fallbackModelOn429;
        }
        if (raw.fallbackModel !== undefined) {
          const candidate = string('fallbackModel', 128).trim();
          if (!candidate) {
            delete options.fallbackModel;
          } else {
            if (!MODEL_ID_PATTERN.test(candidate)) throw new Error('备用模型 ID 应为 gemini-…，不含路径。');
            options.fallbackModel = candidate;
          }
        }
        host.save(name, { ...entry, options });
        return {
          location: String(options.location ?? 'global'),
          failoverOn429: options.failoverOn429 === true,
          failoverLocations: Array.isArray(options.failoverLocations) ? options.failoverLocations : [],
          escalatePriorityOn429: options.escalatePriorityOn429 === true,
          fallbackModelOn429: options.fallbackModelOn429 === true,
          fallbackModel: String(options.fallbackModel ?? ''),
        };
      }
      if (method === 'setup') {
        const id = projectId(string('project'));
        const session = string('session', 64);
        const current = () => {
          const status = control.status();
          return status.signedIn && !status.pending && status.session === session && selected(id);
        };
        if (!current() || (raw.enableMonitoring === true && raw.confirmed !== true)) throw new Error('Google 登录或项目已改变，请重新确认。');
        const monitoring = await control.setup(id, typeof raw.billingAccount === 'string' ? raw.billingAccount : undefined,
          raw.enableMonitoring === true, current);
        if (current()) {
          control.recordCheck?.(id, {
            billingEnabled: true,
            apiEnabled: true,
            monitoring: raw.enableMonitoring === true ? (monitoring ?? 'unavailable') : (control.readinessFor?.(id)?.monitoring ?? 'disabled'),
          });
        }
        return { ...control.status(), monitoring };
      }
      if (method === 'check-project') {
        const id = projectId(string('project'));
        const checked = await control.cloud.check(id);
        if (selected(id)) control.recordCheck?.(id, checked);
        return checked;
      }
      if (method === 'test-connection') {
        if (!entry.spec?.model) throw new Error('请先选择模型。');
        const spec = { ...entry.spec, thinking: thinkingOptions(entry.spec.model).levels.length === 0, reasoningEffort: undefined, maxTokens: 256 };
        const context = [message('user', 'Reply briefly with OK.')];
        const startedAt = performance.now();
        const result: GeminiGeneration = await host.instance(name).client.respond(responseRequest(spec, context), { context, nativeSpec: spec, diagnostic: true });
        const last = result.attempts.at(-1);
        const currentProject = String(entry.options?.project ?? '');
        if (currentProject && selected(currentProject)) control.recordTestSuccess?.(currentProject, spec.model);
        return {
          ok: true,
          model: spec.model,
          modelVersion: result.diagnostic?.modelVersion ?? null,
          usage: result.diagnostic?.usage ?? null,
          elapsedMs: Math.round(performance.now() - startedAt),
          status: last?.status ?? null,
          serviceTier: last?.serviceTier ?? null,
        } satisfies ConnectionTestResult;
      }
      if (method === 'diagnose-429') {
        if (!entry.options?.project) throw new Error('请先选择或填写项目 ID。');
        if (!entry.spec?.model) throw new Error('请先选择模型。');
        projectId(entry.options.project);
        const primaryLocation = locationId(String(entry.options?.location ?? 'global'));
        const selectedModel = entry.spec.model;
        const requestedServiceTier = entry.serviceTier || null;
        const client = host.instance(name).client as Partial<GeminiEnterpriseProvider> & {
          respond: GeminiEnterpriseProvider['respond'];
        };
        const session = control.status().session;
        const runProbe = async (targetModel: string, targetLocation: string): Promise<RegionProbeResult> => {
          if (session !== control.status().session) throw new Error('Google 登录状态已改变，请重试。');
          if (typeof client.probeLocation === 'function') {
            return client.probeLocation({ model: targetModel, location: targetLocation, serviceTier: requestedServiceTier });
          }
          const spec = { model: targetModel, thinking: thinkingOptions(targetModel).levels.length === 0, reasoningEffort: undefined, maxTokens: 64 };
          const context = [message('user', 'Reply briefly with OK.')];
          const startedAt = Date.now();
          try {
            const res = await client.respond(responseRequest(spec, context), { context, nativeSpec: spec, diagnostic: true });
            const last = res.attempts.at(-1);
            return {
              model: targetModel,
              location: targetLocation,
              ok: true,
              status: last?.status ?? 200,
              elapsedMs: Date.now() - startedAt,
              serviceTier: last?.serviceTier ?? null,
            };
          } catch (error) {
            const status = typeof (error as { status?: unknown })?.status === 'number' ? (error as { status: number }).status : null;
            return {
              model: targetModel,
              location: targetLocation,
              ok: false,
              status,
              elapsedMs: Date.now() - startedAt,
              serviceTier: null,
              error: sanitizeUpstreamText(error instanceof Error ? error.message : String(error), [], 180),
            };
          }
        };

        const targetLocations = [primaryLocation];
        const supported = supportedLocationsForModel(selectedModel);
        for (const loc of MULTI_REGION_LOCATIONS) {
          if ((!supported || supported.includes(loc)) && !targetLocations.includes(loc)) targetLocations.push(loc);
        }

        const probes: RegionProbeResult[] = [];
        for (const loc of targetLocations) {
          probes.push(await runProbe(selectedModel, loc));
        }

        const multiProbes = probes.filter(p => isMultiRegionLocation(p.location));
        const allMulti429 = multiProbes.length > 0 && multiProbes.every(p => !p.ok && p.status === 429);
        let controlProbe: RegionProbeResult | undefined;
        if (allMulti429 && isGemini4Model(selectedModel) && selectedModel !== DEFAULT_FALLBACK_MODEL) {
          controlProbe = await runProbe(DEFAULT_FALLBACK_MODEL, 'global');
        }

        const hints: DiagnosisHint[] = [];
        const primaryProbe = probes.find(p => p.location === primaryLocation);
        const globalProbe = probes.find(p => p.location === 'global');
        const otherMultiHealthy = multiProbes.some(p => p.location !== primaryLocation && p.ok);

        if (allMulti429 && controlProbe?.ok) {
          hints.push('control-model-healthy');
        }
        if (requestedServiceTier === 'priority' && multiProbes.some(p => p.ok && p.serviceTier === 'standard')) {
          hints.push('priority-downgraded');
        }
        if (!isMultiRegionLocation(primaryLocation) && primaryProbe && !primaryProbe.ok && primaryProbe.status === 404 && multiProbes.some(p => p.ok)) {
          hints.push('single-region-unsupported');
        }
        if (globalProbe?.ok) {
          hints.push('global-healthy');
        } else if (primaryProbe && !primaryProbe.ok && otherMultiHealthy) {
          hints.push('fallback-region-healthy');
        } else if (probes.every(p => !p.ok && p.status === 429) && !controlProbe?.ok) {
          hints.push('all-throttled');
        }

        return {
          model: selectedModel,
          primaryLocation,
          requestedServiceTier,
          probes,
          ...(controlProbe ? { controlProbe } : {}),
          hints,
        };
      }
      throw new Error('Unknown Gemini Enterprise action');
    },
  };
}
