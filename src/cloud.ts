import { GoogleAuthorizationError, type GoogleAuth } from './oauth.ts';
import { auxiliarySignal, parseJsonText, readLimitedText, sanitizeUpstreamText } from './http.ts';
import { locationId, platformOrigin, REGIONAL_HOST_PATTERN } from './locations.ts';

export { locationId, platformOrigin } from './locations.ts';

type Shape = Record<string, any>;
const HOSTS = new Set(['cloudresourcemanager.googleapis.com', 'cloudbilling.googleapis.com', 'serviceusage.googleapis.com', 'aiplatform.googleapis.com', 'monitoring.googleapis.com']);
export const MONITORING = 'monitoring.googleapis.com';
const USAGE = 'https://serviceusage.googleapis.com';
export type ServiceProblem = 'auth' | 'permission' | 'quota-project' | 'unavailable' | 'throttled' | 'usage-disabled' | 'failed' | 'stale';
export type MonitoringActivation = 'enabled' | 'already' | 'pending' | ServiceProblem;
export type MonitoringCheck = { state: 'enabled' | 'disabled'; parent: string } | { state: ServiceProblem };
interface DisabledService { service: string; consumer: string; }

// Never use activationUrl, a message or an upstream resource name as a request target.
function disabledService(details: Shape[]): DisabledService | undefined {
  if (details.length !== 1) return;
  const info = details[0];
  if (info.domain !== 'googleapis.com' || info['@type'] !== 'type.googleapis.com/google.rpc.ErrorInfo') return;
  const { service, consumer } = info.metadata ?? {};
  if (typeof service !== 'string' || !/^[a-z][a-z0-9.-]{0,100}\.googleapis\.com$/.test(service)
    || typeof consumer !== 'string' || !/^projects\/(?:[0-9]{1,20}|[a-z][a-z0-9-]{4,28}[a-z0-9])$/.test(consumer)) return;
  return { service, consumer };
}

export class GoogleCloudError extends Error {
  constructor(readonly status: number, message: string, readonly reason?: string, readonly disabled?: DisabledService) {
    super(`Google Cloud HTTP ${status}${message ? `: ${message}` : ''}`);
  }
}
function serviceProblem(error: unknown): ServiceProblem {
  if (error instanceof GoogleAuthorizationError) return 'auth';
  if (error instanceof GoogleCloudError) {
    if (error.reason === 'SERVICE_DISABLED') return error.disabled?.service === 'serviceusage.googleapis.com' ? 'usage-disabled' : 'unavailable';
    if (error.reason === 'USER_PROJECT_DENIED') return 'quota-project';
    if (error.reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT') return 'auth';
    if (error.status === 401) return 'auth';
    if (error.status === 403) return 'permission';
    if (error.status === 429) return 'throttled';
  }
  return 'unavailable';
}
export function projectId(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(value)) throw new Error('项目 ID 须为 6–30 位小写字母、数字或连字符，以字母开头。');
  return value;
}
export interface CloudProject { projectId: string; displayName: string; name: string; }
export interface BillingAccount { name: string; displayName: string; }
export interface BillingAccountDetails extends BillingAccount { open: boolean; currencyCode?: string; }

export class GoogleCloud {
  constructor(private readonly auth: Pick<GoogleAuth, 'accessToken'> & Partial<Pick<GoogleAuth, 'status'>>, private readonly request: typeof fetch = fetch,
    private readonly pause: () => Promise<void> = () => new Promise(resolve => setTimeout(resolve, 1000))) {}
  async json(url: string, method = 'GET', body?: unknown, quotaProject?: string, signal?: AbortSignal, current?: () => boolean): Promise<Shape> {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || !(HOSTS.has(parsed.hostname) || REGIONAL_HOST_PATTERN.test(parsed.hostname)))
      throw new Error('Untrusted Google Cloud endpoint');
    const session = this.auth.status?.().session;
    const check = () => {
      if (this.auth.status?.().session !== session || (current && !current())) throw new Error('Google 登录状态或项目已改变，请重试。');
    };
    for (let attempt = 0; attempt < 2; attempt++) {
      check();
      signal?.throwIfAborted();
      const token = await this.auth.accessToken(attempt === 1);
      check();
      signal?.throwIfAborted();
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(quotaProject ? { 'x-goog-user-project': projectId(quotaProject) } : {}),
      };
      const rep = await this.request(url, { method, headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}), redirect: 'error', signal: auxiliarySignal(signal) });
      const text = await readLimitedText(rep, 4 * 1024 * 1024, 'Google Cloud');
      check();
      if (rep.status === 401 && attempt === 0) continue;
      if (!rep.ok) {
        let message = '';
        let reason: string | undefined;
        let disabled: DisabledService | undefined;
        try {
          const error = JSON.parse(text).error;
          const rawMessage = String(error?.message ?? '');
          if (rawMessage) message = sanitizeUpstreamText(rawMessage, [token], 1500);
          if (Array.isArray(error?.details)) {
            const infos = error.details.filter((d: Shape | null) =>
              d?.['@type'] === 'type.googleapis.com/google.rpc.ErrorInfo' || d?.reason === 'SERVICE_DISABLED');
            if (infos.some((d: Shape) => d.reason === 'SERVICE_DISABLED')) {
              reason = 'SERVICE_DISABLED';
              disabled = disabledService(infos);
            } else if (infos.length === 1 && infos[0].domain === 'googleapis.com'
              && ['USER_PROJECT_DENIED', 'ACCESS_TOKEN_SCOPE_INSUFFICIENT'].includes(infos[0].reason)) {
              reason = infos[0].reason;
            }
          }
        } catch { /* Do not reflect arbitrary response bodies. */ }
        throw new GoogleCloudError(rep.status, message, reason, disabled);
      }
      return parseJsonText(text, 'Google Cloud') as Shape;
    }
    throw new Error('Google Cloud authorization failed');
  }
  private async pages(url: string, field: string, quotaProject?: string): Promise<Shape[]> {
    const out: Shape[] = []; const seen = new Set<string>(); let next = '';
    do {
      if (seen.has(next) || seen.size >= 100) throw new Error('Google Cloud pagination limit exceeded');
      seen.add(next);
      const page = new URL(url); if (next) page.searchParams.set('pageToken', next);
      const data = await this.json(page.href, 'GET', undefined, quotaProject);
      if (data[field] !== undefined && !Array.isArray(data[field])) throw new Error('Invalid Google Cloud list response');
      out.push(...(data[field] ?? []));
      next = typeof data.nextPageToken === 'string' ? data.nextPageToken : '';
    } while (next);
    return out;
  }
  async projects(): Promise<CloudProject[]> {
    const rows = await this.pages('https://cloudresourcemanager.googleapis.com/v3/projects:search?pageSize=100&query=state%3AACTIVE', 'projects');
    return rows.filter(row => row.state === 'ACTIVE' && typeof row.projectId === 'string').map(row => ({ projectId: row.projectId, displayName: row.displayName ?? row.projectId, name: row.name }));
  }
  async billingAccounts(): Promise<BillingAccount[]> {
    const rows = await this.pages('https://cloudbilling.googleapis.com/v1/billingAccounts?pageSize=100', 'billingAccounts');
    return rows.filter(row => row.open === true && typeof row.name === 'string').map(row => ({ name: row.name, displayName: row.displayName ?? row.name }));
  }
  async waitOperation(origin: string, api: 'v3' | 'v1', operation: Shape, valid?: () => boolean): Promise<Shape> {
    const started = Date.now(); let current = operation;
    while (!current.done) {
      if (typeof current.name !== 'string' || !/^operations\/[\w./-]+$/.test(current.name) || current.name.includes('..')) throw new Error('Invalid Google Cloud operation');
      if (Date.now() - started > 120_000) throw new Error(`操作仍在执行：${current.name}。请稍后刷新项目列表或检查项目状态。`);
      await this.pause();
      current = await this.json(`${origin}/${api}/${current.name}`, 'GET', undefined, undefined, undefined, valid);
    }
    if (current.error) throw new Error(`Google Cloud operation: ${sanitizeUpstreamText(String(current.error.message ?? 'failed'), [], 1500)}`);
    return current.response ?? {};
  }
  async createProject(id: string, displayName: string, parent?: string): Promise<CloudProject> {
    projectId(id);
    if (!displayName.trim() || displayName.length > 100) throw new Error('请填写不超过 100 字符的项目名称。');
    if (parent && !/^(organizations|folders)\/\d+$/.test(parent)) throw new Error('父资源应为 organizations/数字 或 folders/数字。');
    const operation = await this.json('https://cloudresourcemanager.googleapis.com/v3/projects', 'POST', { projectId: id, displayName, ...(parent ? { parent } : {}) });
    const result = await this.waitOperation('https://cloudresourcemanager.googleapis.com', 'v3', operation);
    return { projectId: result.projectId ?? id, displayName: result.displayName ?? displayName, name: result.name };
  }
  async billing(id: string): Promise<{ billingEnabled: boolean; billingAccountName?: string }> {
    return await this.json(`https://cloudbilling.googleapis.com/v1/projects/${projectId(id)}/billingInfo`) as { billingEnabled: boolean; billingAccountName?: string };
  }
  async billingAccount(name: string): Promise<BillingAccountDetails> {
    if (!/^billingAccounts\/[A-Z0-9-]+$/i.test(name)) throw new Error('Invalid billing account');
    const data = await this.json(`https://cloudbilling.googleapis.com/v1/${name}`);
    return {
      name: typeof data.name === 'string' ? data.name : name,
      displayName: typeof data.displayName === 'string' && data.displayName ? data.displayName : name,
      open: data.open === true,
      ...(typeof data.currencyCode === 'string' && data.currencyCode ? { currencyCode: data.currencyCode } : {}),
    };
  }
  async inspectMonitoring(id: string, signal?: AbortSignal): Promise<MonitoringCheck> {
    const resource = `projects/${projectId(id)}`;
    try {
      const reply = await this.json(`${USAGE}/v1/${resource}/services/${MONITORING}`, 'GET', undefined, undefined, signal);
      const parent = reply.parent;
      if (typeof parent !== 'string' || (parent !== resource && !/^projects\/[0-9]{1,20}$/.test(parent))
        || reply.name !== `${parent}/services/${MONITORING}` || (reply.state !== 'ENABLED' && reply.state !== 'DISABLED')) {
        return { state: 'unavailable' };
      }
      return { state: reply.state === 'ENABLED' ? 'enabled' : 'disabled', parent };
    } catch (error) { return { state: serviceProblem(error) }; }
  }
  async enableMonitoring(id: string, current: () => boolean, expectedParent?: string): Promise<MonitoringActivation> {
    const path = `${USAGE}/v1/projects/${projectId(id)}/services/${MONITORING}`;
    if (!current()) return 'stale';
    const initial = await this.inspectMonitoring(id);
    if (!current()) return 'stale';
    if (!('parent' in initial)) return initial.state;
    if (expectedParent && initial.parent !== expectedParent) return 'stale';
    if (initial.state === 'enabled') return 'already';
    // Separate optional activation from billing/model setup. A lost receipt never implies success.
    let submitted = false;
    try {
      let op = await this.json(`${path}:enable`, 'POST', {}, undefined, undefined, current);
      submitted = true;
      const deadline = Date.now() + 60_000;
      const name = op.name;
      while (op.done !== true) {
        if (!current()) return 'stale';
        if (typeof name !== 'string' || !/^operations\/[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,511}$/.test(name)
          || Date.now() >= deadline) return 'pending';
        await this.pause();
        op = await this.json(`${USAGE}/v1/${name}`, 'GET', undefined, undefined, undefined, current);
        if (op.name && op.name !== name) return 'pending';
      }
      if (!current()) return 'stale';
      if (op.error) {
        if (op.error.code === 7) return 'permission';
        if (op.error.code === 8) return 'throttled';
        if (op.error.code === 16) return 'auth';
        return 'failed';
      }
      const final = await this.inspectMonitoring(id);
      if (!current()) return 'stale';
      if (final.state === 'auth') return 'auth';
      return final.state === 'enabled' && final.parent === initial.parent ? 'enabled' : 'pending';
    } catch (error) {
      if (!current()) return 'stale';
      const problem = serviceProblem(error);
      return submitted && problem !== 'auth' ? 'pending' : problem;
    }
  }
  async setup(id: string, account: string | undefined, report: (text: string) => void, current?: () => boolean): Promise<void> {
    projectId(id);
    const billing = await this.billing(id);
    if (account && !/^billingAccounts\/[A-Z0-9-]+$/i.test(account)) throw new Error('Invalid billing account');
    if (billing.billingEnabled && account && billing.billingAccountName && billing.billingAccountName !== account)
      throw new Error('项目已关联其他启用中的计费账户。本向导不更换现有计费账户，请选择原账户或前往 Google Cloud 修改。');
    if (!billing.billingEnabled) {
      if (!account) throw new Error('项目尚未启用计费，请先选择可用的计费账户。');
      report('正在关联计费账户');
      await this.json(`https://cloudbilling.googleapis.com/v1/projects/${id}/billingInfo`, 'PUT', { billingAccountName: account }, undefined, undefined, current);
    }
    report('正在启用 Gemini Enterprise Agent Platform API');
    const operation = await this.json(`${USAGE}/v1/projects/${id}/services/aiplatform.googleapis.com:enable`, 'POST', {}, undefined, undefined, current);
    await this.waitOperation(USAGE, 'v1', operation, current);
    report('Gemini Enterprise Agent Platform API 已启用');
  }
  async check(id: string) {
    projectId(id);
    const [billing, service, monitoring] = await Promise.all([
      this.billing(id).then(b => typeof b.billingEnabled === 'boolean' ? b.billingEnabled : null, () => null),
      this.json(`${USAGE}/v1/projects/${id}/services/aiplatform.googleapis.com`).then(
        s => s.state === 'ENABLED' ? true : s.state === 'DISABLED' ? false : null, () => null),
      this.inspectMonitoring(id),
    ]);
    return { billingEnabled: billing, apiEnabled: service, monitoring: monitoring.state };
  }
  publisherModels(id: string, location: string): Promise<Shape[]> {
    return this.pages(`${platformOrigin(location)}/v1beta1/publishers/google/models?pageSize=100&listAllVersions=true`, 'publisherModels', projectId(id));
  }
}
