import zhLocale from '../locales/zh.json';
import enLocale from '../locales/en.json';

export type ClientLocaleKey = keyof typeof zhLocale & string;
const PLACEHOLDER_RE = /\{([A-Za-z0-9_.-]+)\}/g;

function pickLang<T>(language: string | undefined, table: { zh: T; en: T }): T {
  return language === 'zh' || language === 'zh-Hant' ? table.zh : table.en;
}

function formatClientMessage(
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
  const dict: Record<string, string> = pickLang(language, { zh: zhLocale, en: enLocale });

  return {
    isZh: language === 'zh' || language === 'zh-Hant',
    t(key: ClientLocaleKey, vars?: Readonly<Record<string, string | number>>): string {
      return formatClientMessage(dict[key] ?? key, vars);
    },
  };
}
