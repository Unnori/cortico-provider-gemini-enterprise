import { GoogleCloudError, MONITORING, projectId, type GoogleCloud, type ServiceProblem } from './cloud.ts';
import { MODEL_ID_PATTERN } from './options.ts';
import { auxiliarySignal } from './http.ts';
import { GoogleAuthorizationError } from './oauth.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const METRICS = {
  limits: 'paygo_limit',
  throughput: 'consumed_token_throughput',
  requests: 'model_invocation_count',
} as const;
type Metric = keyof typeof METRICS;
export type MonitoringIssue = 'permission' | 'quota-project' | 'disabled' | 'auth' | 'partial' | 'throttled' | 'unavailable';
export type MonitoringDiagnosis = { state: 'disabled'; parent: string }
  | { state: 'other-service' | 'other-project' | 'unverified' | 'propagating' | ServiceProblem };
export type MonitoringHours = 1 | 12 | 24;
interface Limit {
  type: string;
  unit: string;
  value: number;
  at: number;
}
interface Throughput {
  last: number;
  lastAt: number;
  peak: number;
  peakAt: number;
  standardPeak: number | null;
}
interface Requests {
  total: number;
  throttled: number;
  downgraded: number;
  downgraded429: number;
  lastAt: number;
}
export interface MonitoringSnapshot {
  project: string;
  model: string;
  start: number;
  end: number;
  limits: { standard: Limit | null; priority: Limit | null };
  throughput: Throughput | null;
  requests: Requests | null;
  issues: Partial<Record<Metric, MonitoringIssue>>;
  diagnosis?: MonitoringDiagnosis;
}
export type MonitoringResult = { localeOverlay?: Record<string, string> } & (
  | { status: 'consent-required'; session: string }
  | { status: 'signed-out' | 'no-project' | 'no-model' }
  | { status: 'ready'; snapshot: MonitoringSnapshot; activation?: string }
);

interface Sample {
  at: number;
  value: number;
  traffic: string;
  labels: Record<string, string>;
}

class IncompleteQuery extends Error {}

function issue(error: unknown): MonitoringIssue {
  if (error instanceof IncompleteQuery) return 'partial';
  if (error instanceof GoogleAuthorizationError) return 'auth';
  if (error instanceof GoogleCloudError) {
    if (error.reason === 'SERVICE_DISABLED') return 'disabled';
    if (error.reason === 'USER_PROJECT_DENIED') return 'quota-project';
    if (error.reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT') return 'auth';
    if (error.status === 403) return 'permission';
    if (error.status === 401) return 'auth';
    if (error.status === 429) return 'throttled';
  }
  return 'unavailable';
}

function limits(rows: Sample[]): MonitoringSnapshot['limits'] {
  const result: MonitoringSnapshot['limits'] = { standard: null, priority: null };
  for (const { labels, traffic, value, at } of rows) {
    if (traffic !== 'standard' && traffic !== 'priority') continue;
    const { limit_type: type, limit_unit: unit } = labels;
    if (typeof type !== 'string' || typeof unit !== 'string' || !/^[A-Z0-9_]{1,64}$/.test(type) || !/^[A-Z]{1,10}$/.test(unit)) continue;
    // A PayGo limit is a gauge. Repeated samples and serving locations do not add capacity.
    const previous = result[traffic];
    if (!previous || at > previous.at || (at === previous.at && unit === 'TPS' && previous.unit !== 'TPS')) {
      result[traffic] = { type, unit, value, at };
    }
  }
  return result;
}

function throughput(rows: Sample[]): Throughput | null {
  const minutes = new Map<number, number>();
  const standard = new Map<number, number>();
  for (const { at, value, traffic } of rows) {
    minutes.set(at, (minutes.get(at) ?? 0) + value);
    if (traffic === 'standard' || traffic === 'priority_downgraded') {
      standard.set(at, (standard.get(at) ?? 0) + value);
    }
  }
  if (!minutes.size) return null;
  const lastAt = Math.max(...minutes.keys());
  const peak = Math.max(...minutes.values());
  const peakAt = [...minutes].find(([, n]) => n === peak)![0];
  return { last: minutes.get(lastAt)!, lastAt, peak, peakAt, standardPeak: standard.size ? Math.max(...standard.values()) : null };
}

function requests(rows: Sample[]): Requests | null {
  if (!rows.length) return null;
  const result: Requests = { total: 0, throttled: 0, downgraded: 0, downgraded429: 0, lastAt: 0 };
  for (const { labels, value, at, traffic } of rows) {
    result.total += value;
    result.lastAt = Math.max(result.lastAt, at);
    if (labels.response_code === '429') result.throttled += value;
    if (traffic === 'priority_downgraded') {
      result.downgraded += value;
      if (labels.response_code === '429') result.downgraded429 += value;
    }
  }
  return result;
}

/** One bounded, in-memory cache per OAuth profile. Concurrent readers can share a query. */
export class CloudMonitoring {
  private readonly cache = new Map<string, { expires: number; controller: AbortController; result: Promise<MonitoringSnapshot> }>();

  constructor(private readonly cloud: Pick<GoogleCloud, 'json'> & Partial<Pick<GoogleCloud, 'inspectMonitoring'>>, private readonly now = Date.now) {}

  clear(): void {
    for (const item of this.cache.values()) item.controller.abort();
    this.cache.clear();
  }

  async read(project: string, model: string, hours: MonitoringHours): Promise<MonitoringSnapshot> {
    projectId(project);
    if (!MODEL_ID_PATTERN.test(model) || model.length > 128 || ![1, 12, 24].includes(hours)) throw new Error('Invalid monitoring query');
    const key = `${project}:${model}:${hours}`;
    const now = this.now();
    for (const [id, item] of this.cache) {
      if (item.expires <= now) this.cache.delete(id);
    }
    const existing = this.cache.get(key);
    if (existing) return existing.result;
    if (this.cache.size >= 8) {
      const oldest = this.cache.keys().next().value!;
      this.cache.get(oldest)?.controller.abort();
      this.cache.delete(oldest);
    }
    const controller = new AbortController();
    const end = Math.floor(now / MINUTE) * MINUTE;
    const entry: { expires: number; controller: AbortController; result: Promise<MonitoringSnapshot> } = {
      expires: now + MINUTE,
      controller,
      result: undefined as unknown as Promise<MonitoringSnapshot>,
    };
    const result = this.snapshot(project, model, end - hours * HOUR, end, controller.signal).then(
      snapshot => {
        if (Object.keys(snapshot.issues).length > 0 && this.cache.get(key) === entry) {
          this.cache.delete(key);
        }
        return snapshot;
      },
      error => {
        if (this.cache.get(key) === entry) this.cache.delete(key);
        throw error;
      },
    );
    entry.result = result;
    this.cache.set(key, entry);
    return result;
  }

  private async snapshot(project: string, model: string, start: number, end: number, signal: AbortSignal): Promise<MonitoringSnapshot> {
    const issues: MonitoringSnapshot['issues'] = {};
    const disabled: GoogleCloudError[] = [];
    const deadline = auxiliarySignal(signal);
    const load = async (metric: Metric): Promise<Sample[]> => {
      try {
        // Limit gauges can be reported less frequently than invocation deltas.
        return await this.samples(project, model, metric, metric === 'limits' ? end - 24 * HOUR : start, end, deadline);
      } catch (error) {
        signal.throwIfAborted();
        issues[metric] = issue(error);
        if (error instanceof GoogleCloudError && error.reason === 'SERVICE_DISABLED') disabled.push(error);
        return [];
      }
    };
    const [gauge, tokens, calls] = await Promise.all([load('limits'), load('throughput'), load('requests')]);
    signal.throwIfAborted();
    const diagnosis = disabled.length ? await this.diagnose(project, disabled, deadline) : undefined;
    signal.throwIfAborted();
    return { project, model, start, end, limits: limits(gauge), throughput: throughput(tokens), requests: requests(calls), issues, diagnosis };
  }

  private async diagnose(project: string, errors: GoogleCloudError[], signal: AbortSignal): Promise<MonitoringDiagnosis> {
    if (errors.some(e => e.disabled && e.disabled.service !== MONITORING)) return { state: 'other-service' };
    // A partial success or contradictory errors aren't sufficient evidence for a write.
    if (errors.length !== Object.keys(METRICS).length || errors.some(e => !e.disabled || e.status !== 403)
      || !this.cloud.inspectMonitoring) return { state: 'unverified' };
    const check = await this.cloud.inspectMonitoring(project, signal);
    if (!('parent' in check)) return check;
    if (check.parent === `projects/${project}` && errors.some(e => /^projects\/\d+$/.test(e.disabled!.consumer))) {
      return { state: 'unverified' };
    }
    if (errors.some(e => e.disabled?.consumer !== check.parent && e.disabled?.consumer !== `projects/${project}`)) {
      return { state: 'other-project' };
    }
    return check.state === 'enabled' ? { state: 'propagating' } : { state: 'disabled', parent: check.parent };
  }

  private async samples(project: string, model: string, metric: Metric, start: number, end: number, signal: AbortSignal): Promise<Sample[]> {
    const url = new URL(`https://monitoring.googleapis.com/v3/projects/${project}/timeSeries`);
    const params = url.searchParams;
    // A metrics scope may include other projects. The URL alone does not restrict the monitored project.
    params.set('filter', `project = "${project}" AND metric.type = "aiplatform.googleapis.com/publisher/online_serving/${METRICS[metric]}" AND resource.type = "aiplatform.googleapis.com/PublisherModel" AND resource.labels.model_user_id = "${model}"`);
    params.set('interval.startTime', new Date(start).toISOString());
    params.set('interval.endTime', new Date(end).toISOString());
    params.set('view', 'FULL');
    params.set('pageSize', '5000');
    if (metric !== 'limits') {
      params.set('aggregation.alignmentPeriod', '60s');
      params.set('aggregation.perSeriesAligner', 'ALIGN_SUM');
      params.set('aggregation.crossSeriesReducer', 'REDUCE_SUM');
      params.append('aggregation.groupByFields', 'metric.label.shared_request_type');
      if (metric === 'requests') params.append('aggregation.groupByFields', 'metric.label.response_code');
    }
    const rows: Sample[] = [];
    const seen = new Set<string>();
    for (;;) {
      const page = await this.cloud.json(url.href, 'GET', undefined, project, signal);
      signal.throwIfAborted();
      if (page.executionErrors?.length || page.unreachable?.length) throw new IncompleteQuery();
      if (page.timeSeries !== undefined && !Array.isArray(page.timeSeries)) throw new IncompleteQuery();
      for (const series of page.timeSeries ?? []) {
        const labels = series?.metric?.labels ?? {};
        if (!Array.isArray(series?.points) || (metric === 'requests' && typeof labels.response_code !== 'string')
          || typeof labels.shared_request_type !== 'string') throw new IncompleteQuery();
        for (const point of series.points) {
          const at = Date.parse(point?.interval?.endTime);
          const hasInt64 = point?.value?.int64Value !== undefined;
          const hasDouble = !hasInt64 && point?.value?.doubleValue !== undefined;
          const raw = hasInt64 ? point.value.int64Value : point?.value?.doubleValue;
          const value = Number(raw);
          const validNumber = hasInt64
            ? Number.isSafeInteger(value) && (typeof raw === 'number' || (typeof raw === 'string' && /^\d+$/.test(raw)))
            : hasDouble && typeof raw === 'number' && Number.isFinite(value);
          if (!Number.isFinite(at) || !validNumber || value < 0) throw new IncompleteQuery();
          if (at > start && at <= end) rows.push({ at, value, labels, traffic: labels.shared_request_type });
        }
      }
      const next = page.nextPageToken;
      if (!next) return rows;
      if (typeof next !== 'string' || seen.has(next) || seen.size >= 15) throw new IncompleteQuery();
      seen.add(next);
      params.set('pageToken', next);
    }
  }
}
