/**
 * Built-in zh/en i18n helper using Cortico's official 11-language fallback (`pick()`):
 * `zh` and `zh-Hant` resolve to `zh`; all other locales fall back to `en`.
 */
import {
  isLanguage,
  pick,
  type Language,
  type LanguageTable,
} from 'cortico/core/language.ts';

export type LocaleDict = Readonly<Record<string, string>>;

const PLACEHOLDER_RE = /\{([A-Za-z0-9_.-]+)\}/g;

function extractPlaceholders(template: string): Set<string> | null {
  const vars = new Set<string>();
  let depth = 0;
  for (let i = 0; i < template.length; i++) {
    const ch = template[i];
    if (ch === '{') {
      if (depth > 0) return null;
      depth++;
    } else if (ch === '}') {
      if (depth === 0) return null;
      depth--;
    }
  }
  if (depth !== 0) return null;
  PLACEHOLDER_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = PLACEHOLDER_RE.exec(template)) !== null) {
    vars.add(match[1]);
  }
  return vars;
}

function samePlaceholderSet(a: Set<string> | null, b: Set<string> | null): boolean {
  if (!a || !b || a.size !== b.size) return false;
  for (const key of a) {
    if (!b.has(key)) return false;
  }
  return true;
}

function formatMessage(
  template: string,
  vars?: Readonly<Record<string, string | number>>,
): string {
  if (!vars) return template;
  return template.replace(PLACEHOLDER_RE, (raw, name: string) => {
    if (!Object.prototype.hasOwnProperty.call(vars, name)) return raw;
    const val = vars[name];
    return val === undefined || val === null ? raw : String(val);
  });
}

export function validateLocaleParity<T extends LocaleDict>(
  zh: T,
  en: T,
): { ok: boolean; missingInEn: string[]; extraInEn: string[]; placeholderMismatches: string[] } {
  const zhKeys = new Set(Object.keys(zh));
  const enKeys = new Set(Object.keys(en));
  const missingInEn = [...zhKeys].filter((k) => !enKeys.has(k));
  const extraInEn = [...enKeys].filter((k) => !zhKeys.has(k));
  const placeholderMismatches: string[] = [];

  for (const key of zhKeys) {
    if (!enKeys.has(key)) continue;
    const zhVars = extractPlaceholders(zh[key]);
    const enVars = extractPlaceholders(en[key]);
    if (!samePlaceholderSet(zhVars, enVars)) {
      placeholderMismatches.push(key);
    }
  }

  return {
    ok: missingInEn.length === 0 && extraInEn.length === 0 && placeholderMismatches.length === 0,
    missingInEn,
    extraInEn,
    placeholderMismatches,
  };
}

export function createI18n<T extends LocaleDict>(options: { zh: T; en: T }) {
  const table = { zh: options.zh, en: options.en } as unknown as LanguageTable<T>;

  function resolve(language: Language): T {
    const safeLang: Language = isLanguage(language) ? language : 'zh';
    return pick(safeLang, table);
  }

  function t<K extends keyof T & string>(
    language: Language,
    key: K,
    vars?: Readonly<Record<string, string | number>>,
  ): string {
    return formatMessage(resolve(language)[key], vars);
  }

  return { resolve, t, format: formatMessage };
}
