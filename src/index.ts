import type { ProviderModule, ProviderHost } from 'cortico/providers/base.ts';
import type { LLMProviderEntry } from 'cortico/core/types.ts';
import type { Language } from 'cortico/core/language.ts';
import { DEFAULT_BASE_URL, MODEL_ID_PATTERN, normalizeEntry } from './options.ts';
import { projectId } from './cloud.ts';
import { locationId, PRESET_LOCATION_IDS, parseFailoverLocations } from './locations.ts';
import { mediaPolicy, bindCatalog } from './control.ts';
import { cleanupEndpoint, endpointControl, localStatus } from './endpoint.ts';
import { GeminiEnterpriseProvider } from './native.ts';
import { DECLARATIONS } from './catalog.ts';
import { accepts } from './attachments.ts';
import { platformWebUi } from './panels.ts';
import { providerPrices } from './pricing.ts';
import { msg, registerLocaleStateRoot, ZH_LOCALE } from './locales/index.ts';

/** Forward-compatible ProviderModule hooks added in Cortico 0.2.22+. */
type CompatibleProviderModule = ProviderModule & {
  onDelete?(name: string, entry: LLMProviderEntry, stateDir: string): Promise<void>;
};

export const GEMINI_ENTERPRISE = {
  id: 'gemini-enterprise',
  title: ZH_LOCALE['provider.title'],
  description: ZH_LOCALE['provider.description'],
  defaultBaseUrl: DEFAULT_BASE_URL,
  reasoningTiers: [
    { id: 'default', label: ZH_LOCALE['tier.default.label'], thinking: true },
    { id: 'minimal', label: ZH_LOCALE['tier.minimal.label'], thinking: true, effort: 'minimal' },
    { id: 'low', label: ZH_LOCALE['tier.low.label'], thinking: false },
    { id: 'medium', label: ZH_LOCALE['tier.medium.label'], thinking: true, effort: 'medium' },
    { id: 'high', label: ZH_LOCALE['tier.high.label'], thinking: true, effort: 'high' },
    { id: 'xhigh', label: ZH_LOCALE['tier.xhigh.label'], thinking: true, effort: 'xhigh', note: ZH_LOCALE['tier.xhigh.note'] },
  ],
  serviceTiers: [
    { id: 'standard', label: ZH_LOCALE['serviceTier.standard.label'], note: ZH_LOCALE['serviceTier.standard.note'] },
    { id: 'priority', label: ZH_LOCALE['serviceTier.priority.label'], note: ZH_LOCALE['serviceTier.priority.note'] },
  ],
  localize(language) {
    return {
      title: msg(language, 'provider.title'),
      description: msg(language, 'provider.description'),
      reasoningTiers: [
        { id: 'default', label: msg(language, 'tier.default.label'), thinking: true },
        { id: 'minimal', label: msg(language, 'tier.minimal.label'), thinking: true, effort: 'minimal' },
        { id: 'low', label: msg(language, 'tier.low.label'), thinking: false },
        { id: 'medium', label: msg(language, 'tier.medium.label'), thinking: true, effort: 'medium' },
        { id: 'high', label: msg(language, 'tier.high.label'), thinking: true, effort: 'high' },
        { id: 'xhigh', label: msg(language, 'tier.xhigh.label'), thinking: true, effort: 'xhigh', note: msg(language, 'tier.xhigh.note') },
      ],
      serviceTiers: [
        { id: 'standard', label: msg(language, 'serviceTier.standard.label'), note: msg(language, 'serviceTier.standard.note') },
        { id: 'priority', label: msg(language, 'serviceTier.priority.label'), note: msg(language, 'serviceTier.priority.note') },
      ],
    };
  },
  prices: (entry, request, at) => providerPrices(
    request.model ?? entry.spec?.model ?? '',
    String(entry.options?.location ?? 'global'),
    at.startedAt,
    at.requestedServiceTier ?? entry.serviceTier ?? null,
  ),
  describe: { protocols: ['gemini'], auth: ['oauth'], local: false, input: ['text', 'image', 'audio', 'video'] },
  normalize: normalizeEntry,
  validateEntry(entry, language: Language = 'zh') {
    locationId(entry.options?.location ?? 'global');
    if (entry.options?.project) projectId(entry.options.project);
    for (const key of ['inputAudio', 'inputVideo', 'inputFiles', 'failoverOn429', 'escalatePriorityOn429', 'fallbackModelOn429']) {
      if (entry.options?.[key] !== undefined && typeof entry.options[key] !== 'boolean') {
        throw new Error(msg(language, 'validation.booleanOption', { key }));
      }
    }
    if (entry.options?.failoverLocations !== undefined) {
      parseFailoverLocations(entry.options.failoverLocations);
    }
    if (entry.options?.fallbackModel !== undefined && entry.options.fallbackModel !== '') {
      if (typeof entry.options.fallbackModel !== 'string' || !MODEL_ID_PATTERN.test(entry.options.fallbackModel)) {
        throw new Error(msg(language, 'validation.fallbackModelId'));
      }
    }
    if (entry.options?.oauthProfile !== undefined && (typeof entry.options.oauthProfile !== 'string' || !/^[a-f0-9-]{36}$/.test(entry.options.oauthProfile))) {
      throw new Error(msg(language, 'validation.oauthProfile'));
    }
  },
  validateModel(_entry, spec) {
    if (!MODEL_ID_PATTERN.test(spec.model)) throw new Error(msg('zh', 'validation.modelId'));
    const declaration = DECLARATIONS.find(row => row.id === spec.model);
    if (!declaration && (!spec.thinking || spec.reasoningEffort !== undefined)) throw new Error(msg('zh', 'validation.reasoningUnverified'));
    if (declaration && spec.thinking && spec.reasoningEffort && !declaration.levels.includes(spec.reasoningEffort)) throw new Error(msg('zh', 'validation.reasoningUnsupported'));
  },
  contextOverflow(error) {
    if (error.status === 413) return true;
    if (error.status !== 400) return false;
    return /input token count.*exceeds|exceeds the maximum number of tokens|request payload size exceeds|prompt is too long/i.test(error.body);
  },
  availability(name, entry, language) {
    if (name.toLowerCase() === 'draft') return { ready: false, reason: msg(language, 'availability.renameDraft') };
    try {
      const status = localStatus(name, entry);
      if (status?.storage === 'locked' || status?.storage === 'migration')
        return { ready: false, reason: msg(language, status.storage === 'locked' ? 'ui.auth.locked' : 'ui.auth.migration') };
      if (!status?.signedIn) return { ready: false, reason: msg(language, 'ui.balance.signInFirst') };
    } catch {
      return { ready: false, reason: msg(language, 'ui.auth.locked') };
    }
    if (!entry.options?.project) return { ready: false, reason: msg(language, 'availability.noProject') };
    return { ready: true };
  },
  accepts: (entry, spec, mime) => accepts(mediaPolicy(entry, spec.model), mime),
  config: (name, _entry, language) => {
    return [{
      id: `llm.gemini-enterprise.${name}.platform`,
      owner: 'provider:gemini-enterprise',
      schema: {
        type: 'object',
        title: msg(language, 'provider.title'),
        properties: {
          [`providers.${name}.options.project`]: {
            type: 'string',
            title: msg(language, 'config.project.title'),
            'x-hot': true,
          },
          [`providers.${name}.options.location`]: {
            type: 'string',
            title: msg(language, 'config.location.title'),
            description: msg(language, 'config.location.desc'),
            enum: [...PRESET_LOCATION_IDS],
            'x-hot': true,
          },
          [`providers.${name}.options.failoverOn429`]: {
            type: 'boolean',
            title: msg(language, 'config.failover.title'),
            description: msg(language, 'config.failover.desc'),
            'x-hot': true,
          },
          [`providers.${name}.options.escalatePriorityOn429`]: {
            type: 'boolean',
            title: msg(language, 'config.escalatePriorityOn429.title'),
            description: msg(language, 'config.escalatePriorityOn429.desc'),
            'x-hot': true,
          },
          [`providers.${name}.options.fallbackModelOn429`]: {
            type: 'boolean',
            title: msg(language, 'config.fallbackModelOn429.title'),
            description: msg(language, 'config.fallbackModelOn429.desc'),
            'x-hot': true,
          },
          [`providers.${name}.options.fallbackModel`]: {
            type: 'string',
            title: msg(language, 'config.fallbackModel.title'),
            description: msg(language, 'config.fallbackModel.desc'),
            'x-hot': true,
          },
        },
      },
    }];
  },
  webUi: platformWebUi,
  onDelete: cleanupEndpoint,
  create(_name: string, entry: LLMProviderEntry, host: ProviderHost) {
    registerLocaleStateRoot(host.stateDir);
    const control = endpointControl(host.stateDir, entry);
    bindCatalog(entry, control);
    const current = () => normalizeEntry(host.currentEntry?.() ?? entry);
    return {
      client: new GeminiEnterpriseProvider(current, host, control.auth, {}, control.catalog),
      handlesRefusedAttachments: true,
      control,
      listModels: () => control.models(current()),
      contextWindow: model => DECLARATIONS.find(row => row.id === model)?.contextWindow,
      compatibilityKey: () => ['gemini-enterprise', current().options?.project, current().options?.location, control.status().email],
      stop: async () => { control.monitoring.clear(); control.auth.stop(); },
    };
  },
} satisfies CompatibleProviderModule;

export default GEMINI_ENTERPRISE;
