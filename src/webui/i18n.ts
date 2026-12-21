import zhLocale from '../locales/zh.json';
import enLocale from '../locales/en.json';

export type ClientLocaleKey = keyof typeof zhLocale & string;
const PLACEHOLDER_RE = /\{([A-Za-z0-9_.-]+)\}/g;

export function pickLang<T>(language: string | undefined, table: { zh: T; en: T }): T {
  return language === 'zh' || language === 'zh-Hant' ? table.zh : table.en;
}

export function formatClientMessage(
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

export function createClientI18n(language: string | undefined) {
  const base: Record<string, string> = { ...pickLang(language, { zh: zhLocale, en: enLocale }) };
  let merged: Record<string, string> = base;

  return {
    isZh: language === 'zh' || language === 'zh-Hant',
    applyOverlay(overlay?: Record<string, string>): void {
      if (!overlay) {
        merged = base;
        return;
      }
      merged = { ...base, ...overlay };
    },
    t(key: ClientLocaleKey, vars?: Readonly<Record<string, string | number>>): string {
      return formatClientMessage(merged[key] ?? base[key] ?? key, vars);
    },
  };
}
