import { describe, expect, it, vi } from 'vitest';
import { GoogleCloud } from '../src/cloud.ts';
import { CloudMonitoring } from '../src/monitoring.ts';

const project = 'fixture-project';
const model = 'gemini-4-neon';
const end = Date.parse('2026-12-12T12:00:00Z');
const auth = { accessToken: async () => 'fixture-access-token' };
const point = (minutesAgo: number, value: number) => ({
  interval: { endTime: new Date(end - minutesAgo * 60_000).toISOString() },
  value: { int64Value: String(value) },
});
const series = (traffic: string, labels: Record<string, string>, ...points: ReturnType<typeof point>[]) => ({
  metric: { labels: { shared_request_type: traffic, ...labels } }, points,
});
const standardLimit = { limit_type: 'TIER_1_LIMIT', limit_unit: 'TPS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('Google Cloud Monitoring', () => {
  it.each([
    ['projects/123', 'monitoring.googleapis.com', 'DISABLED', 'disabled'],
    ['projects/fixture-project', 'monitoring.googleapis.com', 'DISABLED', 'disabled'],
    ['projects/123', 'monitoring.googleapis.com', 'ENABLED', 'propagating'],
    ['projects/456', 'monitoring.googleapis.com', 'DISABLED', 'other-project'],
    ['projects/123', 'aiplatform.googleapis.com', 'DISABLED', 'other-service'],
    ['projects/123?x=1', 'monitoring.googleapis.com', 'DISABLED', 'unverified'],
    [undefined, 'monitoring.googleapis.com', 'DISABLED', 'unverified'],
    ['projects/123', 'monitoring.googleapis.com', 'INVALID', 'unavailable'],
  ])('cross-checks consumer %s and service %s with state %s', async (consumer, service, state, expected) => {
    const calls: string[] = [];
    const cloud = new GoogleCloud(auth, async (input, init) => {
      const url = new URL(String(input));
      calls.push(`${init?.method} ${url.hostname}${url.pathname}`);
      if (url.hostname === 'serviceusage.googleapis.com') {
        return json({ name: 'projects/123/services/monitoring.googleapis.com', parent: 'projects/123', state });
      }
      return json({ error: { message: 'private', details: [{
        '@type': 'type.googleapis.com/google.rpc.ErrorInfo', domain: 'googleapis.com', reason: 'SERVICE_DISABLED',
        metadata: { service, consumer, activationUrl: 'https://untrusted.invalid/' },
      }] } }, 403);
    });
    const result = await new CloudMonitoring(cloud).read(project, model, 1);
    expect(result.diagnosis?.state).toBe(expected);
    expect(JSON.stringify(result)).not.toMatch(/private|untrusted|projects\/456/);
    const metrics = `GET monitoring.googleapis.com/v3/projects/${project}/timeSeries`;
    const inspect = `GET serviceusage.googleapis.com/v1/projects/${project}/services/monitoring.googleapis.com`;
    expect(calls).toEqual([metrics, metrics, metrics, ...(['other-service', 'unverified'].includes(expected!) ? [] : [inspect])]);
  });

  it.each([['USER_PROJECT_DENIED', 'quota-project'], ['ACCESS_TOKEN_SCOPE_INSUFFICIENT', 'auth']])(
    'distinguishes %s from a missing metric read permission', async (reason, expected) => {
      const cloud = new GoogleCloud(auth, async () => json({ error: { details: [{
        '@type': 'type.googleapis.com/google.rpc.ErrorInfo', domain: 'googleapis.com', reason,
      }] } }, 403));
      const result = await new CloudMonitoring(cloud).read(project, model, 1);
      expect(result.issues).toEqual({ limits: expected, throughput: expected, requests: expected });
      expect(result.diagnosis).toBeUndefined();
    });

  it('rejects multiple ErrorInfo records and partial successes as activation evidence', async () => {
    const detail = { '@type': 'type.googleapis.com/google.rpc.ErrorInfo', domain: 'googleapis.com', reason: 'SERVICE_DISABLED',
      metadata: { service: 'monitoring.googleapis.com', consumer: 'projects/123' } };
    for (const partial of [false, true]) {
      let calls = 0;
      const cloud = new GoogleCloud(auth, async () => {
        calls++;
        if (partial && calls === 1) return json({});
        return json({ error: { details: partial ? [detail] : [detail, detail] } }, 403);
      });
      const result = await new CloudMonitoring(cloud).read(project, model, 1);
      expect(result.diagnosis).toEqual({ state: 'unverified' });
      expect(calls).toBe(3);
    }
  });

  it('queries the selected project and model with OAuth, uses the latest gauge, and combines minute deltas across pages', async () => {
    const calls: { url: URL; init?: RequestInit }[] = [];
    const cloud = new GoogleCloud(auth, async (input, init) => {
      const url = new URL(String(input));
      calls.push({ url, init });
      const filter = url.searchParams.get('filter')!;
      if (filter.includes('paygo_limit')) return json({ timeSeries: [
        series('standard', standardLimit, point(1, 8333), point(15, 8333)),
        series('standard', { ...standardLimit, limit_type: 'TIER_0_LIMIT' }, point(90, 2000)),
        series('priority', { limit_type: 'PPGO_DEFAULT_LIMIT', limit_unit: 'TPS' }, point(0, 166666)),
      ] });
      if (filter.includes('throughput')) return json({ timeSeries: [
        series('standard', {}, point(5, 10_345), point(9, 90_000), point(720, 9_000_000)),
        series('priority_downgraded', {}, point(9, 2750)),
        series('priority', {}, point(6, 44_000)),
      ] });
      return url.searchParams.get('pageToken') === 'token +/='
        ? json({ timeSeries: [series('priority_downgraded', { response_code: '429' }, point(3, 3))] })
        : json({ timeSeries: [
          series('standard', { response_code: '200' }, point(4, 6)),
          series('standard', { response_code: '429' }, point(4, 10), point(5, 12)),
        ], nextPageToken: 'token +/=' });
    });
    const snapshot = await new CloudMonitoring(cloud, () => end + 42_000).read(project, model, 12);
    expect(snapshot).toEqual({
      project, model, start: end - 12 * 3600_000, end,
      limits: {
        standard: { type: 'TIER_1_LIMIT', unit: 'TPS', value: 8333, at: end - 60_000 },
        priority: { type: 'PPGO_DEFAULT_LIMIT', unit: 'TPS', value: 166666, at: end },
      },
      throughput: { last: 10_345, lastAt: end - 5 * 60_000, peak: 92_750, peakAt: end - 9 * 60_000, standardPeak: 92_750 },
      requests: { total: 31, throttled: 25, downgraded: 3, downgraded429: 3, lastAt: end - 3 * 60_000 },
      issues: {},
    });
    expect(calls).toHaveLength(4);
    for (const { url, init } of calls) {
      expect(url.origin + url.pathname).toBe(`https://monitoring.googleapis.com/v3/projects/${project}/timeSeries`);
      expect(init).toMatchObject({ method: 'GET', redirect: 'error', headers: {
        Authorization: 'Bearer fixture-access-token', 'x-goog-user-project': project,
      } });
      const params = url.searchParams;
      const filter = params.get('filter')!;
      expect(filter).toContain(`project = "${project}"`);
      expect(filter).toContain(`resource.labels.model_user_id = "${model}"`);
      expect(filter).toContain('resource.type = "aiplatform.googleapis.com/PublisherModel"');
      expect(params.get('view')).toBe('FULL');
      expect(params.get('interval.endTime')).toBe(new Date(end).toISOString());
      if (filter.includes('paygo_limit')) {
        expect(params.has('aggregation.perSeriesAligner')).toBe(false);
        expect(params.get('interval.startTime')).toBe(new Date(end - 24 * 3600_000).toISOString());
      } else {
        expect(params.get('aggregation.alignmentPeriod')).toBe('60s');
        expect(params.get('aggregation.perSeriesAligner')).toBe('ALIGN_SUM');
        expect(params.get('aggregation.crossSeriesReducer')).toBe('REDUCE_SUM');
        expect(params.getAll('aggregation.groupByFields')).toEqual(filter.includes('model_invocation_count')
          ? ['metric.label.shared_request_type', 'metric.label.response_code'] : ['metric.label.shared_request_type']);
      }
    }
  });

  it('keeps true zero samples distinct from missing data, and preserves QPS units', async () => {
    const cloud = new GoogleCloud(auth, async url => {
      const filter = new URL(String(url)).searchParams.get('filter')!;
      if (filter.includes('paygo_limit')) return json({ timeSeries: [
        series('standard', { limit_type: 'TIER_0_LIMIT', limit_unit: 'QPS' }, point(20, 5)),
      ] });
      if (filter.includes('throughput')) return json({ timeSeries: [series('standard', {}, point(0, 0))] });
      return json({});
    });
    const result = await new CloudMonitoring(cloud, () => end).read(project, model, 1);
    expect(result.limits).toMatchObject({ standard: { type: 'TIER_0_LIMIT', unit: 'QPS', value: 5 }, priority: null });
    expect(result.throughput).toMatchObject({ last: 0, peak: 0, standardPeak: 0 });
    expect(result.requests).toBeNull();
    expect(result.issues).toEqual({});
  });

  it('discards partial totals, malformed points and pagination loops without dropping unaffected metrics', async () => {
    const cloud = new GoogleCloud(auth, async input => {
      const url = new URL(String(input));
      const filter = url.searchParams.get('filter')!;
      if (filter.includes('paygo_limit')) return json({ timeSeries: [series('standard', standardLimit, point(0, 8333))] });
      if (filter.includes('throughput')) return json({ timeSeries: [series('standard', {}, point(0, 7))], nextPageToken: 'same' });
      if (url.searchParams.has('pageToken')) return json({ executionErrors: [{ message: 'fixture-access-token' }] });
      return json({ timeSeries: [series('standard', { response_code: '429' }, point(0, 3))], nextPageToken: 'other' });
    });
    const result = await new CloudMonitoring(cloud, () => end).read(project, model, 24);
    expect(result.limits.standard?.value).toBe(8333);
    expect(result).toMatchObject({ throughput: null, requests: null, issues: { throughput: 'partial', requests: 'partial' } });
    expect(JSON.stringify(result)).not.toContain('fixture-access-token');
    const invalid = new CloudMonitoring({ json: async () => ({ timeSeries: [series('standard', { response_code: '429' }, point(0, -1))] }) });
    expect((await invalid.read(project, model, 1)).issues).toEqual({ limits: 'partial', throughput: 'partial', requests: 'partial' });
  });

  it('classifies disabled API, IAM denial and monitoring rate limits without exposing upstream text', async () => {
    const cloud = new GoogleCloud(auth, async input => {
      const filter = new URL(String(input)).searchParams.get('filter')!;
      return json({ error: {
        message: 'fixture-access-token sensitive@example.com',
        details: filter.includes('paygo_limit') ? [{ reason: 'SERVICE_DISABLED' }] : [],
      } }, filter.includes('throughput') ? 429 : 403);
    });
    const result = await new CloudMonitoring(cloud).read(project, model, 1);
    expect(result).toMatchObject({
      limits: { standard: null, priority: null }, throughput: null, requests: null,
      issues: { limits: 'disabled', throughput: 'throttled', requests: 'permission' },
    });
    expect(JSON.stringify(result)).not.toMatch(/fixture-access|@example/);
  });

  it('coalesces reads per OAuth profile, project, model and interval, and clears cached or pending work', async () => {
    let now = end;
    const query = vi.fn(async () => ({}));
    const source = new CloudMonitoring({ json: query }, () => now);
    await Promise.all([source.read(project, model, 1), source.read(project, model, 1)]);
    await source.read(project, model, 1);
    expect(query).toHaveBeenCalledTimes(3);
    await Promise.all([
      source.read('fixture-other', model, 1), source.read(project, 'gemini-3.8-flash', 1),
      source.read(project, model, 12), new CloudMonitoring({ json: query }).read(project, model, 1),
    ]);
    expect(query).toHaveBeenCalledTimes(15);
    now += 60_000;
    await source.read(project, model, 1);
    source.clear();
    await source.read(project, model, 1);
    expect(query).toHaveBeenCalledTimes(21);
    const pending = source.read(project, model, 24);
    source.clear();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects untrusted project, model and endpoint values before sending credentials', async () => {
    const token = vi.fn(auth.accessToken);
    const cloud = new GoogleCloud({ accessToken: token });
    const source = new CloudMonitoring(cloud);
    await expect(source.read('../projects/invalid', model, 1)).rejects.toThrow();
    await expect(source.read(project, 'gemini-x" OR project = "other', 1)).rejects.toThrow();
    await expect(cloud.json('https://monitoring.googleapis.com.example.com/v3/')).rejects.toThrow('Untrusted');
    expect(token).not.toHaveBeenCalled();
  });

  it('accepts finite non-negative doubleValue points and avoids caching snapshots with issues', async () => {
    let calls = 0;
    const source = new CloudMonitoring({
      json: async input => {
        calls++;
        const filter = new URL(String(input)).searchParams.get('filter')!;
        if (calls <= 3) {
          return { executionErrors: [{ message: 'transient backend failure' }] };
        }
        if (filter.includes('paygo_limit')) {
          return {
            timeSeries: [{
              metric: { labels: { shared_request_type: 'standard', ...standardLimit } },
              points: [{ interval: { endTime: new Date(end).toISOString() }, value: { doubleValue: 1234.5 } }],
            }],
          };
        }
        return {};
      },
    }, () => end);

    const failed = await source.read(project, model, 1);
    expect(failed.issues).toEqual({ limits: 'partial', throughput: 'partial', requests: 'partial' });
    // Immediate retry must NOT reuse the failed snapshot from the 1-minute cache.
    const recovered = await source.read(project, model, 1);
    expect(recovered.issues).toEqual({});
    expect(recovered.limits.standard?.value).toBe(1234.5);
    expect(calls).toBe(6);

    // Invalid doubleValue (negative / non-finite / string) is still rejected as partial.
    const bad = new CloudMonitoring({
      json: async () => ({
        timeSeries: [{
          metric: { labels: { shared_request_type: 'standard', ...standardLimit } },
          points: [{ interval: { endTime: new Date(end).toISOString() }, value: { doubleValue: -0.5 } }],
        }],
      }),
    }, () => end);
    expect((await bad.read(project, model, 1)).issues.limits).toBe('partial');
  });
});
