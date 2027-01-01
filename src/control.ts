import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import type { LLMProviderEntry, ModelSpec } from 'cortico/core/types.ts';
import type { ProviderHost, ListedModel } from 'cortico/providers/base.ts';
import { GoogleAuth } from './oauth.ts';
import { StateStore } from './state.ts';
import { GoogleCloud, projectId, type MonitoringActivation } from './cloud.ts';
import { ModelCatalog, declaration, inputProfile } from './catalog.ts';
import { LivePricingCatalog } from './live-pricing.ts';
import { CloudMonitoring } from './monitoring.ts';
import { accepts } from './attachments.ts';
import { parseJsonText } from './http.ts';

const catalogs = new WeakMap<LLMProviderEntry, ModelCatalog>();
export function bindCatalog(entry: LLMProviderEntry, control: PlatformControl): void {
  catalogs.set(entry, control.catalog);
}

const READINESS_FILE = 'readiness.json';

export interface VerifiedReadinessRecord {
  project: string;
  billingEnabled: boolean | null;
  apiEnabled: boolean | null;
  monitoring: string;
  testedModel?: string;
  verifiedAt: number;
}

export class PlatformControl {
  readonly auth: GoogleAuth;
  readonly cloud: GoogleCloud;
  readonly monitoring: CloudMonitoring;
  readonly catalog: ModelCatalog;
  readonly livePricing: LivePricingCatalog;
  private readonly store: StateStore;
  private busy = false;
  private progress = '';
  private monitoringConsent?: string;
  private offer?: { id: string; project: string; session: string; parent: string; expires: number };
  constructor(host: Pick<ProviderHost, 'stateDir'>, store = new StateStore(host.stateDir), public draftProfile?: string) {
    this.store = store;
    this.auth = new GoogleAuth(store, process.env.CORTICO_GEMINI_ENTERPRISE_OAUTH_CLIENT_FILE, fetch, () => this.clearSession());
    this.cloud = new GoogleCloud(this.auth);
    this.monitoring = new CloudMonitoring(this.cloud);
    this.catalog = new ModelCatalog(this.cloud, store);
    this.livePricing = new LivePricingCatalog(store);
  }
  status() { return { ...this.auth.status(), busy: this.busy, progress: this.progress }; }
  readinessFor(project: string): VerifiedReadinessRecord | null {
    if (!project || !this.auth.status().signedIn) return null;
    try {
      const rec = this.store.read<VerifiedReadinessRecord>(READINESS_FILE);
      if (!rec || rec.project !== project) return null;
      return rec;
    } catch {
      return null;
    }
  }
  recordCheck(project: string, result: { billingEnabled: boolean | null; apiEnabled: boolean | null; monitoring: string }): void {
    if (!project || !this.auth.status().signedIn) return;
    const prev = this.readinessFor(project);
    const next: VerifiedReadinessRecord = {
      project,
      billingEnabled: result.billingEnabled,
      apiEnabled: result.apiEnabled,
      monitoring: result.monitoring,
      ...(prev?.testedModel && result.billingEnabled === true && result.apiEnabled === true ? { testedModel: prev.testedModel } : {}),
      verifiedAt: Date.now(),
    };
    try { this.store.write(READINESS_FILE, next); } catch { /* best-effort UI state cache */ }
  }
  recordTestSuccess(project: string, model: string): void {
    if (!project || !this.auth.status().signedIn) return;
    const prev = this.readinessFor(project);
    const next: VerifiedReadinessRecord = {
      project,
      billingEnabled: true,
      apiEnabled: true,
      monitoring: prev?.monitoring ?? 'disabled',
      testedModel: model,
      verifiedAt: Date.now(),
    };
    try { this.store.write(READINESS_FILE, next); } catch { /* best-effort UI state cache */ }
  }
  clearReadiness(): void {
    try { this.store.remove(READINESS_FILE); } catch { /* ignore if already deleted */ }
  }
  clearSession(): void {
    this.monitoringConsent = undefined;
    this.invalidateMonitoring();
    this.clearReadiness();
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
  offerMonitoring(project: string, session: string, parent?: string) {
    if (this.busy || session !== this.monitoringConsent) return;
    if (parent && this.offer?.project === project && this.offer.parent === parent &&
      this.offer.session === session && this.offer.expires > Date.now()) return this.offer.id;
    this.offer = parent ? { id: randomUUID(), project, session, parent, expires: Date.now() + 300_000 } : undefined;
    return this.offer?.id;
  }
  invalidateMonitoring() {
    this.offer = undefined;
    this.monitoring.clear();
  }
  async activateMonitoring(id: string, token: unknown, selected: () => boolean): Promise<MonitoringActivation> {
    const offer = this.offer;
    const current = () => {
      const status = this.status();
      return status.signedIn && !status.pending && status.session === offer?.session && selected();
    };
    if (!offer || token !== offer.id || id !== offer.project || Date.now() >= offer.expires || !current() || this.busy) return 'stale';
    this.offer = undefined;
    return this.exclusive(async () => {
      const result = await this.cloud.enableMonitoring(id, current, offer.parent);
      this.invalidateMonitoring();
      return result;
    });
  }
  setup(id: string, account: string | undefined, monitoring: boolean, current: () => boolean) {
    return this.exclusive(async () => {
      await this.cloud.setup(id, account, text => { this.progress = text; }, current);
      if (!monitoring) return;
      this.offer = undefined;
      const result = await this.cloud.enableMonitoring(id, current);
      this.invalidateMonitoring();
      return result;
    });
  }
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
