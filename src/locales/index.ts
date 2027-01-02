import { readFileSync } from 'node:fs';
import type { Language } from 'cortico/core/language.ts';
import { createI18n } from './i18n-kit.ts';
import type zhShape from './zh.json';

export type ProviderLocale = typeof zhShape;
export type LocaleKey = keyof ProviderLocale & string;

export const ZH_LOCALE: ProviderLocale = JSON.parse(
  readFileSync(new URL('./zh.json', import.meta.url), 'utf8'),
) as ProviderLocale;

export const EN_LOCALE: ProviderLocale = JSON.parse(
  readFileSync(new URL('./en.json', import.meta.url), 'utf8'),
) as ProviderLocale;

export const i18n = createI18n<ProviderLocale>({ zh: ZH_LOCALE, en: EN_LOCALE });

export function msg(
  language: Language | undefined,
  key: LocaleKey,
  vars?: Readonly<Record<string, string | number>>,
): string {
  return i18n.t(language ?? 'zh', key, vars);
}
