import type { ModelSpec } from 'cortico/core/types.ts';
import { declaration, modelId } from './catalog.ts';

/** Defaults are tied to exact, verified model IDs, not model-name prefixes. */
const DEFAULT_LEVELS: Readonly<Record<string, string>> = {
  'gemini-3.8-flash': 'medium',
  'gemini-4-argon': 'medium',
  'gemini-4-carbon': 'medium',
  'gemini-4-hydrogen': 'high',
  'gemini-4-neon': 'high',
  'gemini-helium': 'high',
};

export interface ThinkingOptions {
  levels: readonly string[];
  defaultLevel?: string;
  source?: string;
  checkedAt?: string;
}

export function thinkingOptions(model: string): ThinkingOptions {
  const facts = declaration(model);
  if (!facts) return { levels: [] };
  return { levels: [...facts.levels], defaultLevel: DEFAULT_LEVELS[modelId(model)],
    source: facts.source, checkedAt: facts.checkedAt };
}

export function geminiThinking(spec: ModelSpec): Record<string, unknown> | undefined {
  const facts = declaration(spec.model);
  if (!facts) {
    if (!spec.thinking || spec.reasoningEffort !== undefined) throw new Error('当前模型没有已核实的推理档位，请选择「上游默认」。');
    return undefined;
  }
  // An absent level means the upstream default, which differs between models.
  if (spec.thinking && spec.reasoningEffort === undefined) return undefined;
  // The host maps LOW to false, even when the model also offers MINIMAL.
  const level = spec.thinking ? spec.reasoningEffort! : 'low';
  if (!facts.levels.includes(level)) throw new Error(`模型未声明此思考档位：${level}`);
  return { thinkingLevel: level.toUpperCase() };
}
