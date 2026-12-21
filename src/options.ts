import type { LLMProviderEntry } from 'cortico/core/types.ts';
import { platformOrigin } from './locations.ts';
export { projectId } from './cloud.ts';
export { locationId, platformOrigin } from './locations.ts';

export const DEFAULT_BASE_URL = 'https://aiplatform.googleapis.com';
export const MODEL_ID_PATTERN = /^gemini-[a-zA-Z0-9._-]+$/;
export function normalizeEntry(entry: LLMProviderEntry): LLMProviderEntry {
  const options = { ...entry.options, location: entry.options?.location ?? 'global' };
  const { secret: _secret, ...rest } = entry;
  // The native dropdown represents LOW with the legacy false setting; accept old explicit LOW entries too.
  let spec = entry.spec;
  if (spec?.thinking && spec.reasoningEffort === 'low') {
    const { reasoningEffort: _effort, ...settings } = spec;
    spec = { ...settings, thinking: false };
  }
  return { ...rest, ...(spec ? { spec } : {}), baseUrl: platformOrigin(String(options.location)), options };
}
