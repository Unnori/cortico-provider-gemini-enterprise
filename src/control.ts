import { readFileSync } from 'node:fs';
import type { LLMProviderEntry, ModelSpec } from 'cortico/core/types.ts';
import type { ProviderHost, ListedModel } from 'cortico/providers/base.ts';
import { GoogleAuth } from './oauth.ts';
import { StateStore } from './state.ts';
import { GoogleCloud, projectId } from './cloud.ts';
import { ModelCatalog, declaration, inputProfile } from './catalog.ts';
import { LivePricingCatalog } from './live-pricing.ts';
import { CloudMonitoring } from './monitoring.ts';
import { accepts } from './attachments.ts';
import { parseJsonText } from './http.ts';

const catalogs = new WeakMap<LLMProviderEntry, ModelCatalog>();
export function bindCatalog(entry: LLMProviderEntry, control: PlatformControl): void {
  catalogs.set(entry, control.catalog);
}

export class PlatformControl {
  readonly auth: GoogleAuth;
  readonly cloud: GoogleCloud;
  readonly monitoring: CloudMonitoring;
  readonly catalog: ModelCatalog;
  readonly livePricing: LivePricingCatalog;
  private busy = false;
  private progress = '';
  private monitoringConsent?: string;
  constructor(host: Pick<ProviderHost, 'stateDir'>, store = new StateStore(host.stateDir), public draftProfile?: string) {
    this.auth = new GoogleAuth(store, process.env.CORTICO_GEMINI_ENTERPRISE_OAUTH_CLIENT_FILE, fetch, () => this.clearSession());
    this.cloud = new GoogleCloud(this.auth);
    this.monitoring = new CloudMonitoring(this.cloud);
    this.catalog = new ModelCatalog(this.cloud, store);
    this.livePricing = new LivePricingCatalog(store);
  }
  status() { return { ...this.auth.status(), busy: this.busy, progress: this.progress }; }
  clearSession(): void {
    this.monitoringConsent = undefined;
    this.monitoring.clear();
    this.catalog.clear();
    this.progress = '';
  }
  approveMonitoring(session: string, confirmation: unknown): boolean {
    if (confirmation === session) this.monitoringConsent = session;
    return this.monitoringConsent === session;
  }
  importFile(path: string) {
    if (!path || path.length > 4096) throw new Error('Invalid OAuth client path');
    const bytes = readFileSync(path);
    if (bytes.length > 64 * 1024) throw new Error('OAuth 客户端 JSON 超过 64 KiB。');
    const status = this.auth.importClient(parseJsonText(bytes.toString('utf8'), 'OAuth client'));
    this.clearSession();
    return status;
  }
  async exclusive<T>(action: () => Promise<T>): Promise<T> {
    if (this.busy) throw new Error('正在执行项目操作，请等待完成。');
    this.busy = true; this.progress = '';
    try { return await action(); }
    catch (error) { this.progress = error instanceof Error ? error.message : '项目操作失败'; throw error; }
    finally { this.busy = false; }
  }
  setup(id: string, account?: string) { return this.exclusive(() => this.cloud.setup(id, account, text => { this.progress = text; })); }
  createProject(id: string, name: string, parent?: string) {
    return this.exclusive(async () => { this.progress = `正在创建项目 ${projectId(id)}`;
      const project = await this.cloud.createProject(id, name, parent); this.progress = `项目已创建：${project.projectId}`; return project; });
  }
  async models(entry: LLMProviderEntry): Promise<ListedModel[]> {
    const rows = await this.catalog.list(projectId(entry.options?.project), String(entry.options?.location ?? 'global'), { force: true });
    // Cortico writes inputImages directly into the connection when a model is picked.
    // Let the studio own that preference, even for choices loaded before a manual change.
    return rows.map(({ inputImages: _hint, ...row }) => row);
  }
}

export function mediaPolicy(entry: LLMProviderEntry, model: string, catalog = catalogs.get(entry)) {
  const modalities = catalog?.modalitiesFor(model, String(entry.options?.project ?? ''), String(entry.options?.location ?? 'global'));
  return { model, modalities, images: entry.multimodal, audio: entry.options?.inputAudio !== false,
    video: entry.options?.inputVideo !== false, files: entry.options?.inputFiles !== false };
}

export function capabilities(entry: LLMProviderEntry, spec: ModelSpec | undefined, mimes: readonly string[] = [], catalog?: ModelCatalog) {
  const model = spec?.model ?? '';
  const policy = mediaPolicy(entry, model, catalog);
  const profile = inputProfile(model, policy.modalities);
  return { model, declaration: declaration(model) ?? null, inputMode: profile.mode,
    accepts: Object.fromEntries(mimes.map(mime => [mime, accepts(policy, mime)])),
    inputs: ['image', 'audio', 'video', 'file'].map(kind => {
      const formats = profile.input.filter(mime => kind === 'file' ? !/^(image|audio|video)\//.test(mime) : mime.startsWith(`${kind}/`));
      return { kind, declared: profile.mode === 'verified' && formats.length > 0, available: formats.length > 0,
        enabled: formats.some(mime => accepts(policy, mime)), mimes: formats };
    }) };
}
