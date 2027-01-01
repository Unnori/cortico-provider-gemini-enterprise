import type { ListedModel } from 'cortico/providers/base.ts';
import type { GoogleCloud } from './cloud.ts';
import type { StateStore } from './state.ts';
import { listsMultimodalInput } from './pricing.ts';

export interface ModelDeclaration {
  id: string; title: string; input: readonly string[]; contextWindow: number; maxOutputTokens: number;
  levels: readonly string[]; source: string; checkedAt: string; maxUnaryOutputTokens?: number; ignoresSampling?: boolean;
  supportedLocations?: readonly string[]; supportsPriority?: boolean;
}
const ROOT = 'https://docs.cloud.google.com/gemini/platform/models/gemini/';
const PAYGO_MULTI_REGIONS = ['global', 'us', 'eu'] as const;
export const DEFAULT_FALLBACK_MODEL = 'gemini-3.8-flash';
const MEDIA = ['image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif', 'application/pdf', 'text/plain',
  'audio/x-aac', 'audio/flac', 'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/pcm', 'audio/wav', 'audio/webm',
  'video/x-flv', 'video/quicktime', 'video/mpeg', 'video/mpegs', 'video/mpg', 'video/mp4', 'video/webm', 'video/wmv', 'video/3gpp'];
const OFFICE = ['application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.template', 'application/msword',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel',
  'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.presentation', 'application/vnd.oasis.opendocument.spreadsheet'];

/** Exact model IDs only. The model pages declare MIME lists; discovery does not grant project access. */
export const DECLARATIONS: readonly ModelDeclaration[] = [
  { id: 'gemini-3.8-flash', title: 'Gemini 3.8 Flash', input: MEDIA, contextWindow: 1048576, maxOutputTokens: 65536,
    levels: ['low', 'medium', 'high'], source: `${ROOT}3-8-flash`, checkedAt: '2026-12-25',
    supportedLocations: ['global', 'us', 'eu', 'northamerica-northeast1', 'asia-northeast1'], supportsPriority: true },
  { id: 'gemini-4-argon', title: 'Gemini 4 Argon', input: MEDIA, contextWindow: 1048576, maxOutputTokens: 65536,
    levels: ['low', 'medium', 'high'], source: `${ROOT}4-argon`, checkedAt: '2026-12-25', maxUnaryOutputTokens: 32768, ignoresSampling: true,
    supportedLocations: ['global', 'us', 'eu', 'europe-west2', 'asia-southeast1'], supportsPriority: true },
  { id: 'gemini-4-carbon', title: 'Gemini 4 Carbon', input: [...MEDIA, ...OFFICE], contextWindow: 1048576, maxOutputTokens: 65536,
    levels: ['low', 'medium', 'high'], source: `${ROOT}4-carbon`, checkedAt: '2026-11-17', maxUnaryOutputTokens: 32768, ignoresSampling: true,
    supportedLocations: PAYGO_MULTI_REGIONS, supportsPriority: true },
  { id: 'gemini-4-hydrogen', title: 'Gemini 4 Hydrogen', input: [...MEDIA, ...OFFICE], contextWindow: 1048576, maxOutputTokens: 65536,
    levels: ['low', 'medium', 'high', 'xhigh'], source: `${ROOT}4-hydrogen`, checkedAt: '2026-11-17', ignoresSampling: true,
    supportedLocations: PAYGO_MULTI_REGIONS, supportsPriority: true },
  { id: 'gemini-4-neon', title: 'Gemini 4 Neon', input: [...MEDIA, ...OFFICE], contextWindow: 1048576, maxOutputTokens: 65536,
    levels: ['low', 'medium', 'high', 'xhigh'], source: `${ROOT}4-neon`, checkedAt: '2026-11-19', ignoresSampling: true,
    supportedLocations: PAYGO_MULTI_REGIONS, supportsPriority: true },
  // This transport returns one segment. Longer decodes require an explicit continuation.
  { id: 'gemini-helium', title: 'Gemini Helium', input: [...MEDIA, ...OFFICE], contextWindow: 1048576, maxOutputTokens: 65536,
    levels: ['minimal', 'low', 'medium', 'high', 'xhigh'], source: `${ROOT}helium`, checkedAt: '2026-12-22', ignoresSampling: true,
    supportedLocations: ['global', 'us'], supportsPriority: true },
];
const ALIASES: Record<string, string> = { 'audio/mp3': 'audio/mpeg', 'audio/mpga': 'audio/mpeg', 'audio/m4a': 'audio/mp4',
  'audio/x-m4a': 'audio/mp4', 'audio/x-flac': 'audio/flac',
  'audio/aac': 'audio/x-aac', 'audio/x-wav': 'audio/wav', 'audio/wave': 'audio/wav',
  'video/mov': 'video/quicktime', 'video/flv': 'video/x-flv', 'video/x-ms-wmv': 'video/wmv' };
export function canonicalMime(value: string): string {
  const mime = value.split(';')[0].trim().toLowerCase(); return ALIASES[mime] ?? mime;
}
export function modelId(value: string): string { return value.replace(/^.*\/models\//, ''); }
export function declaration(model: string): ModelDeclaration | undefined { return DECLARATIONS.find(row => row.id === modelId(model)); }
export function declaredMime(model: string, mime: string): boolean { return declaration(model)?.input.includes(canonicalMime(mime)) === true; }
const COMPATIBLE_GEMINI = /^gemini-[1-9]\d*(?:\.\d+)?-[a-z][a-z0-9]+(?:-\d{1,3}b)?(?:-lite)?(?:-(?:preview|exp)(?:-\d{1,2}-\d{2,4})?)?(?:-\d{3})?$/;
const SPECIALIZED_GEMINI = /(?:embedding|live|tts|image|robotics|transcribe|translate|audio|video|speech|music|sound|vision|realtime|computer-use|unknown|unverified|latest|experimental|test)/;
const INPUT_CATEGORIES: ReadonlySet<string> = new Set(['text', 'image', 'audio', 'video', 'document']);
function inputCategory(mime: string): string {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  // A text prompt does not imply support for a text file sent as inlineData.
  return 'document';
}
function parseModalities(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || !value.length || value.length > 16) return undefined;
  const allowed = new Set<string>();
  for (const raw of value) {
    if (typeof raw !== 'string') return undefined;
    const category = raw.trim().toLowerCase();
    if (!INPUT_CATEGORIES.has(category)) return undefined;
    allowed.add(category);
  }
  return [...allowed];
}
/** Exact verified declarations win; generic Gemini generation IDs default to MEDIA (never OFFICE). */
export function inputProfile(model: string, modalities?: readonly string[]): { mode: 'verified' | 'catalog' | 'priceTable' | 'compatible' | 'unsupported'; input: readonly string[] } {
  const id = modelId(model);
  const facts = declaration(id);
  if (facts) return { mode: 'verified', input: facts.input };
  const priced = listsMultimodalInput(id);
  if (SPECIALIZED_GEMINI.test(id) || !(COMPATIBLE_GEMINI.test(id) || ((modalities || priced) && /^gemini-[a-z]{3,32}$/.test(id)))) {
    return { mode: 'unsupported', input: [] };
  }
  if (modalities !== undefined) return { mode: 'catalog', input: MEDIA.filter(mime => modalities.includes(inputCategory(mime))) };
  return { mode: priced ? 'priceTable' : 'compatible', input: MEDIA };
}
export function supportedLocationsForModel(model: string): readonly string[] | undefined { return declaration(model)?.supportedLocations; }
export function isGemini4Model(model: string): boolean { return /^gemini-4(?:-|$)/.test(modelId(model)); }
export function listed(id: string, title?: string): ListedModel {
  const facts = declaration(id);
  return { id, displayName: title ?? facts?.title ?? id, ...(facts ? {
    contextWindow: facts.contextWindow, maxOutputTokens: facts.maxOutputTokens,
    inputImages: facts.input.some(mime => mime.startsWith('image/')) } : {}) };
}
export const CATALOG_TTL_MS = 24 * 60 * 60 * 1000;
export const CATALOG_BACKOFF_MS = 5 * 60 * 1000;

interface StoredCatalog {
  fetchedAt: number;
  project?: string;
  location?: string;
  models: ListedModel[];
  inputs?: Record<string, string[]>;
}

function isTransientCatalogFailure(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  if (/Google Cloud HTTP (?:429|5\d\d)\b/.test(msg)) return true;
  if (/(?:ECONNRESET|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|fetch failed|network|socket|timeout|timed out)/i.test(msg)) return true;
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'TypeError')) return true;
  return false;
}

export class ModelCatalog {
  private cached: ListedModel[] = [];
  private inputs = new Map<string, string[]>();
  private fetchedAt = 0;
  private cachedScope = '';
  private readonly inFlight: Record<string, Promise<ListedModel[]> | undefined> = Object.create(null);
  private readonly backoffUntil: Record<string, number | undefined> = Object.create(null);
  private generation = 0;

  constructor(
    private readonly cloud: GoogleCloud,
    private readonly store: StateStore,
    private readonly now: () => number = Date.now,
  ) {
    const stored = store.read<ListedModel[] | StoredCatalog>('models.json');
    if (Array.isArray(stored)) {
      this.cached = stored;
    } else if (stored && typeof stored === 'object' && Array.isArray(stored.models)) {
      this.cached = stored.models;
      this.fetchedAt = Number.isFinite(stored.fetchedAt) ? stored.fetchedAt : 0;
      this.cachedScope = stored.project && stored.location ? `${stored.project}:${stored.location}` : '';
      for (const [id, raw] of Object.entries(stored.inputs ?? {})) {
        const categories = parseModalities(raw);
        if (categories) this.inputs.set(id, categories);
      }
    }
  }

  modalitiesFor(model: string, project: string, location: string): readonly string[] | undefined {
    if (!project || this.cachedScope !== `${project}:${location}`) return undefined;
    return this.inputs.get(modelId(model));
  }

  async list(project: string, location: string, options: { force?: boolean } = {}): Promise<ListedModel[]> {
    const scope = `${project}:${location}`;
    const current = this.now();
    if (
      !options.force
      && this.cached.length > 0
      && this.cachedScope === scope
      && this.fetchedAt > 0
      && current - this.fetchedAt < CATALOG_TTL_MS
    ) {
      return this.cached;
    }
    const blockedUntil = this.backoffUntil[scope];
    if (!options.force && blockedUntil !== undefined && current < blockedUntil) {
      return this.snapshot(scope);
    }
    const existing = this.inFlight[scope];
    if (existing) return existing;
    const generation = this.generation;

    const task = (async (): Promise<ListedModel[]> => {
      try {
        const rows = await this.cloud.publisherModels(project, location);
        if (generation !== this.generation) throw new Error('Google 登录状态已改变，请重试。');
        const seen = new Set<string>();
        const result: ListedModel[] = [];
        const inputs = new Map<string, string[]>();
        for (const row of rows) {
          if (typeof row.name !== 'string') continue;
          const id = modelId(row.name);
          if (!/^gemini-[a-z0-9.-]+$/.test(id) || /(?:embedding|live|tts|image|robotics|transcribe|translate)/.test(id) || seen.has(id)) continue;
          // Model Garden often returns only a name. Never infer an input list from a display name or output formats.
          const categories = parseModalities(row.inputModalities ?? row.supportedInputModalities);
          if (categories) inputs.set(id, categories);
          seen.add(id); result.push(listed(id, typeof row.displayName === 'string' ? row.displayName : undefined));
        }
        if (!result.length) throw new Error('Model Garden 未返回可用于 generateContent 的 Gemini 模型。可手动填写官方模型 ID。');
        this.cached = result;
        this.inputs = inputs;
        this.fetchedAt = this.now();
        this.cachedScope = scope;
        delete this.backoffUntil[scope];
        this.store.write('models.json', { fetchedAt: this.fetchedAt, project, location, models: result,
          inputs: Object.fromEntries(inputs) } satisfies StoredCatalog);
        return result;
      } catch (error) {
        if (generation === this.generation && isTransientCatalogFailure(error)) {
          this.backoffUntil[scope] = this.now() + CATALOG_BACKOFF_MS;
          return this.snapshot(scope);
        }
        throw error;
      } finally {
        if (generation === this.generation) delete this.inFlight[scope];
      }
    })();

    this.inFlight[scope] = task;
    return task;
  }

  clear(): void {
    this.generation++;
    for (const key of Object.keys(this.inFlight)) delete this.inFlight[key];
    this.cached = [];
    this.inputs.clear();
    this.fetchedAt = 0;
    this.cachedScope = '';
    for (const key of Object.keys(this.backoffUntil)) delete this.backoffUntil[key];
    this.store.remove('models.json');
  }

  snapshot(scope?: string): ListedModel[] {
    return this.cached.length && (scope === undefined || this.cachedScope === scope) ? this.cached : DECLARATIONS.map(row => listed(row.id));
  }
}
