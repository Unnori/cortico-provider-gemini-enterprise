import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Language } from 'cortico/core/language.ts';
import { createI18n, type OptionalLocaleMap } from './i18n-kit.ts';
import type zhShape from './zh.json';

export type ProviderLocale = typeof zhShape;
export type LocaleKey = keyof ProviderLocale & string;

export const ZH_LOCALE: ProviderLocale = JSON.parse(
  readFileSync(new URL('./zh.json', import.meta.url), 'utf8'),
) as ProviderLocale;

export const EN_LOCALE: ProviderLocale = JSON.parse(
  readFileSync(new URL('./en.json', import.meta.url), 'utf8'),
) as ProviderLocale;

/** 其余 9 语种代码槽位（预留供社区 PR 增量挂载）。 */
const EXTRA_LOCALES: OptionalLocaleMap<ProviderLocale> = {};

let providerStateRoot: string | undefined;

/** 记录宿主持久化状态根目录，用于从包外 `<stateRoot>/_locales/gemini-enterprise/<lang>.json` 读取用户 AI 翻译。 */
export function registerLocaleStateRoot(stateDir: string): void {
  const root = dirname(stateDir);
  if (root) providerStateRoot = root;
}

export function createProviderI18n(
  overrideDir?: () => string | null | undefined,
  onWarn?: (message: string) => void,
) {
  return createI18n<ProviderLocale>({
    extensionId: 'cortico-provider-gemini-enterprise',
    zh: ZH_LOCALE,
    en: EN_LOCALE,
    extra: EXTRA_LOCALES,
    overrideDir: overrideDir ?? (() => (providerStateRoot ? join(providerStateRoot, '_locales', 'gemini-enterprise') : null)),
    onWarn,
  });
}

export const i18n = createProviderI18n();

export function msg(
  language: Language | undefined,
  key: LocaleKey,
  vars?: Readonly<Record<string, string | number>>,
): string {
  return i18n.t(language ?? 'zh', key, vars);
}
