import { abortError } from 'cortico/providers/transport/errors.ts';
import { failoverCandidates } from './locations.ts';
import { supportedLocationsForModel } from './catalog.ts';

export const REGION_429_COOLDOWN_MS = 15_000;
export const REGION_429_MAX_COOLDOWN_MS = 120_000;
export const REGION_404_COOLDOWN_MS = 6 * 60 * 60_000;
export const REGION_STICKY_MS = 3 * 60_000;

export const DEFAULT_MAX_ROUNDS = 2;
export const DEFAULT_MAX_429_ATTEMPTS = 3;
export const MAX_GENERATION_ATTEMPTS = 6;
export const MODEL_429_COOLDOWN_MS = 30_000;
export const PRIORITY_RESCUE_COOLDOWN_MS = 5 * 60_000;
export const QUICK_RETRY_WAIT_MS = 3_000;
export const DEFAULT_PRIMARY_GRACE_RETRIES = 1;
export const DEFAULT_RETRY_BASE_DELAY_MS = 1_500;
export const DEFAULT_RETRY_MAX_DELAY_MS = 15_000;
export const DEFAULT_MAX_TOTAL_WAIT_MS = 12_000;
export const DEFAULT_MAX_INITIAL_COOLDOWN_WAIT_MS = 12_000;
export const DEFAULT_POST_429_SPACING_MS = 1_200;
const HEALTHY_INTERVAL_MS = 1_000;

const MAX_COOLDOWN_ENTRIES = 128;
const MAX_STICKY_ENTRIES = 32;
const MAX_PACER_ENTRIES = 64;
const MIN_SERVER_RETRY_MS = 500;
const MAX_SERVER_RETRY_MS = 60_000;

type CooldownKind = '429' | '404';

interface CooldownEntry {
  readonly kind: CooldownKind;
  readonly until: number;
  readonly streak: number;
  readonly updatedAt: number;
}

interface StickyEntry {
  readonly location: string;
  readonly until: number;
}

export interface PlannedCandidates {
  readonly locations: string[];
  readonly fresh: ReadonlySet<string>;
  readonly stickyLocation: string | null;
  readonly earliestThrottledUntil: number | null;
}

function clampServerDelay(ms: number): number | null {
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return Math.min(MAX_SERVER_RETRY_MS, Math.max(MIN_SERVER_RETRY_MS, Math.round(ms)));
}

function parseProtoDurationMs(value: unknown): number | null {
  if (typeof value === 'string') {
    const match = /^(\d+(?:\.\d+)?)\s*(ms|s)$/i.exec(value.trim());
    if (!match) return null;
    const amount = Number(match[1]);
    return clampServerDelay(match[2].toLowerCase() === 'ms' ? amount : amount * 1000);
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const shape = value as { seconds?: unknown; nanos?: unknown };
    const seconds = typeof shape.seconds === 'number' ? shape.seconds
      : typeof shape.seconds === 'string' && /^\d+$/.test(shape.seconds) ? Number(shape.seconds) : 0;
    const nanos = typeof shape.nanos === 'number' && Number.isFinite(shape.nanos) ? shape.nanos : 0;
    if (seconds > 0 || nanos > 0) return clampServerDelay(seconds * 1000 + nanos / 1e6);
  }
  return null;
}

/**
 * Extracts a bounded server retry hint from a Google Cloud / gRPC HTTP JSON error body
 * (`google.rpc.RetryInfo.retryDelay` or human-readable "retry in Xs" guidance).
 */
export function parseServerRetryDelayMs(body: string): number | null {
  if (!body || !body.trim()) return null;
  try {
    const parsed = JSON.parse(body) as {
      error?: { message?: unknown; details?: unknown };
      details?: unknown;
      message?: unknown;
    };
    const details = Array.isArray(parsed.error?.details)
      ? parsed.error.details
      : Array.isArray(parsed.details) ? parsed.details : [];
    for (const item of details) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as { retryDelay?: unknown; retry_delay?: unknown };
      const parsedDelay = parseProtoDurationMs(entry.retryDelay ?? entry.retry_delay);
      if (parsedDelay !== null) return parsedDelay;
    }
    const text = typeof parsed.error?.message === 'string' ? parsed.error.message
      : typeof parsed.message === 'string' ? parsed.message : '';
    if (text) {
      const match = /retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|sec|seconds?)/i.exec(text);
      if (match) {
        const amount = Number(match[1]);
        const unit = match[2].toLowerCase();
        return clampServerDelay(unit.startsWith('m') ? amount : amount * 1000);
      }
    }
  } catch {
    const match = /retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|sec|seconds?)/i.exec(body);
    if (match) {
      const amount = Number(match[1]);
      const unit = match[2].toLowerCase();
      return clampServerDelay(unit.startsWith('m') ? amount : amount * 1000);
    }
  }
  return null;
}

/**
 * Truncated exponential backoff with equal jitter ([0.5 * cap, cap]), bounded by `maxMs`.
 * Respects `serverHintMs` when larger than the jittered delay, still bounded by `maxMs`.
 */
export function computeJitteredBackoffMs(
  attemptIndex: number,
  baseMs: number,
  maxMs: number,
  serverHintMs: number | null = null,
  random: () => number = Math.random,
): number {
  if (maxMs <= 0) return 0;
  const safeBase = Math.max(0, baseMs);
  const exponent = Math.max(0, Math.min(attemptIndex, 10));
  const cap = Math.min(maxMs, safeBase * (2 ** exponent));
  const r = Math.min(1, Math.max(0, random()));
  const jittered = Math.round(cap * (0.5 + 0.5 * r));
  const hint = serverHintMs !== null && Number.isFinite(serverHintMs) ? Math.max(0, serverHintMs) : 0;
  return Math.min(maxMs, Math.max(jittered, hint));
}

export interface GoogleAuthSessionStatus {
  readonly signedIn: boolean;
  readonly session?: string;
}

interface AuthSessionSource {
  status?(): GoogleAuthSessionStatus;
}

export class AuthSessionChangedError extends Error {
  constructor() {
    super('Google 登录会话已改变，已停止重试。请确认当前账号后重新发送。');
    this.name = 'AuthSessionChangedError';
  }
}

/** One logical request keeps its original login across queueing and retries, even as tokens rotate. */
export class GoogleAuthSessionGuard {
  private readonly snapshot: { readonly signedIn: boolean; readonly session: string | undefined } | null;
  private changed = false;

  constructor(private readonly auth: AuthSessionSource) {
    if (typeof auth.status !== 'function') {
      this.snapshot = null;
      return;
    }
    const status = auth.status();
    this.snapshot = status.signedIn
      ? { signedIn: true, session: status.session }
      : { signedIn: false, session: undefined };
  }

  get isViolated(): boolean {
    return this.changed;
  }

  assertUnchanged(): void {
    if (this.changed) throw new AuthSessionChangedError();
    if (!this.snapshot || typeof this.auth.status !== 'function') return;
    const status = this.auth.status();
    const signedIn = Boolean(status.signedIn);
    const session = signedIn ? status.session : undefined;
    if (signedIn !== this.snapshot.signedIn || session !== this.snapshot.session) {
      this.changed = true;
      throw new AuthSessionChangedError();
    }
  }
}

/**
 * Tracks progressive 429 cooldowns, longer 404 unsupported-region cooldowns, and
 * failover sticky-region affinity (to preserve Gemini implicit prompt caching).
 */
export class RegionHealthTracker {
  private readonly cooldowns = new Map<string, CooldownEntry>();
  private readonly sticky = new Map<string, StickyEntry>();

  private setCooldown(key: string, entry: CooldownEntry): void {
    this.cooldowns.delete(key);
    while (this.cooldowns.size >= MAX_COOLDOWN_ENTRIES) {
      const oldest = this.cooldowns.keys().next();
      if (oldest.done) break;
      this.cooldowns.delete(oldest.value);
    }
    this.cooldowns.set(key, entry);
  }

  private readCooldown(key: string, now: number): CooldownEntry | null {
    const entry = this.cooldowns.get(key);
    if (!entry) return null;
    if (entry.until <= now) {
      // Keep recently expired 429 streaks briefly for progressive backoff only via mark429; not active for routing.
      if (entry.kind === '404' || now - entry.until > REGION_429_MAX_COOLDOWN_MS * 2) {
        this.cooldowns.delete(key);
      }
      return null;
    }
    return entry;
  }

  mark429(
    key: string,
    now: number,
    baseCooldownMs: number,
    maxCooldownMs: number,
    serverHintMs: number | null = null,
  ): number {
    if (baseCooldownMs <= 0) return 0;
    const prev = this.cooldowns.get(key);
    const keepStreak = prev?.kind === '429' && (now - prev.updatedAt) <= Math.max(baseCooldownMs, maxCooldownMs) * 2;
    const streak = keepStreak ? prev.streak + 1 : 1;
    const cap = Math.max(baseCooldownMs, maxCooldownMs);
    const progressive = Math.min(cap, baseCooldownMs * (2 ** Math.min(streak - 1, 4)));
    const duration = Math.min(cap, Math.max(progressive, serverHintMs ?? 0));
    this.setCooldown(key, { kind: '429', until: now + duration, streak, updatedAt: now });
    return duration;
  }

  mark404(key: string, now: number, unsupportedCooldownMs: number): void {
    if (unsupportedCooldownMs <= 0) return;
    this.setCooldown(key, { kind: '404', until: now + unsupportedCooldownMs, streak: 1, updatedAt: now });
  }

  unsupported(key: string, now: number): boolean {
    return this.readCooldown(key, now)?.kind === '404';
  }

  markSuccess(
    project: string,
    model: string,
    location: string,
    primaryLocation: string,
    now: number,
    stickyMs: number,
  ): void {
    this.cooldowns.delete(`${project}:${model}:${location}`);
    const modelKey = `${project}:${model}`;
    if (location !== primaryLocation && stickyMs > 0) {
      this.sticky.delete(modelKey);
      while (this.sticky.size >= MAX_STICKY_ENTRIES) {
        const oldest = this.sticky.keys().next();
        if (oldest.done) break;
        this.sticky.delete(oldest.value);
      }
      this.sticky.set(modelKey, { location, until: now + stickyMs });
    } else if (location === primaryLocation) {
      this.sticky.delete(modelKey);
    }
  }

  clearSticky(project: string, model: string, location?: string): void {
    const modelKey = `${project}:${model}`;
    const current = this.sticky.get(modelKey);
    if (!current) return;
    if (!location || current.location === location) this.sticky.delete(modelKey);
  }

  activeSticky(project: string, model: string, now: number): string | null {
    const modelKey = `${project}:${model}`;
    const entry = this.sticky.get(modelKey);
    if (!entry) return null;
    if (entry.until <= now) {
      this.sticky.delete(modelKey);
      return null;
    }
    return entry.location;
  }

  planCandidates(
    project: string,
    model: string,
    primaryLocation: string,
    configured: unknown,
    now: number,
  ): PlannedCandidates {
    const base = failoverCandidates(primaryLocation, configured, supportedLocationsForModel(model));
    const stickyLoc = this.activeSticky(project, model, now);
    const ordered = stickyLoc && base.includes(stickyLoc)
      ? [stickyLoc, ...base.filter(loc => loc !== stickyLoc)]
      : base;

    const fresh: string[] = [];
    const throttled: Array<{ loc: string; until: number }> = [];
    const unsupported: string[] = [];

    for (const loc of ordered) {
      const entry = this.readCooldown(`${project}:${model}:${loc}`, now);
      if (entry?.kind === '404' && loc !== primaryLocation) {
        unsupported.push(loc);
      } else if (entry) {
        throttled.push({ loc, until: entry.until });
      } else {
        fresh.push(loc);
      }
    }

    throttled.sort((a, b) => a.until - b.until);
    const throttledLocations = throttled.map(item => item.loc);
    const active = [...fresh, ...throttledLocations];
    const locations = active.length > 0 ? active : unsupported;
    const earliestThrottledUntil = fresh.length === 0 && throttled.length > 0 ? throttled[0].until : null;

    return {
      locations,
      fresh: new Set(fresh),
      stickyLocation: stickyLoc && fresh.includes(stickyLoc) ? stickyLoc : null,
      earliestThrottledUntil,
    };
  }
}

interface QueueWaiter {
  grant: () => void;
}

class KeyedSerialGate {
  private locked = false;
  private readonly waiting = new Set<QueueWaiter>();
  lastStart: number | null = null;
  intervalMs = HEALTHY_INTERVAL_MS;
  blockedUntil = 0;
  failures = 0;
  priorityBlockedUntil = 0;

  get idle(): boolean {
    return !this.locked && this.waiting.size === 0;
  }

  async acquire(signal?: AbortSignal): Promise<() => void> {
    if (signal?.aborted) throw abortError(signal);
    if (!this.locked) {
      this.locked = true;
      return this.makeRelease();
    }
    return new Promise<() => void>((resolve, reject) => {
      const onAbort = () => {
        this.waiting.delete(waiter);
        reject(abortError(signal!));
      };
      const waiter: QueueWaiter = {
        grant: () => {
          signal?.removeEventListener('abort', onAbort);
          resolve(this.makeRelease());
        },
      };
      this.waiting.add(waiter);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  private makeRelease(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = this.waiting.values().next().value;
      if (next) {
        this.waiting.delete(next);
        next.grant();
      } else {
        this.locked = false;
      }
    };
  }
}

/**
 * One gate per project/model survives Core resubmissions. Only actual upstream failures
 * extend the cooldown; a locally rejected call neither renews it nor adds a billable attempt.
 */
export class ModelRequestPacer {
  private readonly gates = new Map<string, KeyedSerialGate>();

  private gate(key: string): KeyedSerialGate {
    let existing = this.gates.get(key);
    if (existing) return existing;
    if (this.gates.size >= MAX_PACER_ENTRIES) {
      for (const [candidateKey, candidateGate] of this.gates) {
        if (candidateGate.idle) {
          this.gates.delete(candidateKey);
          break;
        }
      }
    }
    existing = new KeyedSerialGate();
    this.gates.set(key, existing);
    return existing;
  }

  acquire(key: string, signal?: AbortSignal): Promise<() => void> {
    return this.gate(key).acquire(signal);
  }

  state(key: string, now: number) {
    const gate = this.gate(key);
    if (gate.lastStart !== null && now - gate.lastStart > REGION_429_MAX_COOLDOWN_MS * 2) {
      gate.intervalMs = HEALTHY_INTERVAL_MS;
      gate.failures = 0;
    }
    return {
      spacingMs: gate.lastStart === null ? 0 : Math.max(0, gate.lastStart + gate.intervalMs - now),
      remainingMs: Math.max(0, gate.blockedUntil - now),
      failures: gate.failures,
      priorityAllowed: gate.priorityBlockedUntil <= now,
    };
  }

  noteStart(key: string, now: number): void {
    this.gate(key).lastStart = now;
  }

  note429(key: string, spacingMs: number): void {
    if (spacingMs <= 0) return;
    const g = this.gate(key);
    g.intervalMs = Math.min(4 * spacingMs, Math.max(spacingMs, Math.round(g.intervalMs * 1.5)));
  }

  noteExhausted(key: string, now: number, baseMs: number, maxMs: number, hintMs: number | null): number {
    const gate = this.gate(key);
    const duration = Math.max(hintMs ?? 0, Math.min(maxMs, baseMs * 2 ** Math.min(gate.failures, 4)));
    if (duration > 0) {
      gate.failures++;
      gate.blockedUntil = now + duration;
    }
    return duration;
  }

  pausePriority(key: string, now: number): void {
    this.gate(key).priorityBlockedUntil = now + PRIORITY_RESCUE_COOLDOWN_MS;
  }

  noteSuccess(key: string): void {
    const gate = this.gate(key);
    gate.blockedUntil = 0;
    gate.failures = 0;
    gate.intervalMs = Math.max(HEALTHY_INTERVAL_MS, Math.round(gate.intervalMs * 0.75));
  }
}
