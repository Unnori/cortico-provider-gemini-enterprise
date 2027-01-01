import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateLocaleParity } from '../src/locales/i18n-kit.ts';
import { createProviderI18n, EN_LOCALE, ZH_LOCALE } from '../src/locales/index.ts';
import { plainRemote, sanitizeUpstreamText } from '../src/http.ts';
import { CATALOG_BACKOFF_MS, CATALOG_TTL_MS, DECLARATIONS, ModelCatalog } from '../src/catalog.ts';
import { GoogleCloud } from '../src/cloud.ts';
import { StateStore } from '../src/state.ts';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('i18n parity and external user translation guardrails', () => {
  it('keeps zh.json and en.json keys and {var} placeholders 100% aligned', () => {
    const parity = validateLocaleParity(ZH_LOCALE, EN_LOCALE);
    expect(parity).toEqual({
      ok: true,
      missingInEn: [],
      extraInEn: [],
      placeholderMismatches: [],
    });
  });

  it('loads valid external overlay, falls back on empty/bad-placeholder keys, ignores unknown keys, and survives corrupt JSON', () => {
    const dir = mkdtempSync(join(tmpdir(), 'geap-i18n-')); dirs.push(dir);
    const warnings: string[] = [];
    const instance = createProviderI18n(() => dir, msg => warnings.push(msg));

    // Baseline fallback before overlay: ja -> en, zh-Hant -> zh
    expect(instance.t('ja', 'ui.auth.signIn')).toBe(EN_LOCALE['ui.auth.signIn']);
    expect(instance.t('zh-Hant', 'ui.auth.signIn')).toBe(ZH_LOCALE['ui.auth.signIn']);

    writeFileSync(join(dir, 'ja.json'), JSON.stringify({
      _meta: { ignored: true },
      'ui.auth.signIn': 'Googleでログイン',
      'ui.auth.signOut': '',
      'ui.project.selectedMsg': '選択済み: {wrongPlaceholder}',
      'ui.routing.locationChanged': 'リージョン変更: {location}',
      'legacy.removed.key': 'should be ignored',
      constructor: 'polluted',
    }), 'utf8');

    expect(instance.t('ja', 'ui.auth.signIn')).toBe('Googleでログイン');
    // Empty slot falls back to English
    expect(instance.t('ja', 'ui.auth.signOut')).toBe(EN_LOCALE['ui.auth.signOut']);
    // Placeholder mismatch drops ONLY that single key while valid sibling keys stay active
    expect(instance.t('ja', 'ui.project.selectedMsg', { project: 'demo' })).toBe('Selected project: demo');
    expect(instance.t('ja', 'ui.routing.locationChanged', { location: 'asia-northeast1' })).toBe('リージョン変更: asia-northeast1');
    expect(instance.clientOverlay('ja', 'ui.')).toEqual({
      'ui.auth.signIn': 'Googleでログイン',
      'ui.routing.locationChanged': 'リージョン変更: {location}',
    });
    expect(warnings.some(w => w.includes('placeholder mismatch'))).toBe(true);

    // Corrupt JSON degrades gracefully without throwing
    writeFileSync(join(dir, 'ko.json'), '{not valid json', 'utf8');
    expect(instance.t('ko', 'ui.auth.signIn')).toBe(EN_LOCALE['ui.auth.signIn']);
    expect(warnings.some(w => w.includes('invalid locale file'))).toBe(true);
  });
});

describe('HTTP transport security helpers', () => {
  it('sanitizes credentials, tokens, proxy passwords, and emails BEFORE truncating', () => {
    const raw = `Error: Bearer ya29.a0ARrdaM1234567890abcdef and GOCSPX-secretValue123456 and 1//0gRefreshTokenValue123456 for alice.smith@example.com via https://ops:superpass@proxy.local/path with customSecret1234 ${'x'.repeat(300)}`;
    const scrubbed = sanitizeUpstreamText(raw, ['customSecret1234'], 200);
    expect(scrubbed).not.toContain('ya29.');
    expect(scrubbed).not.toContain('GOCSPX-');
    expect(scrubbed).not.toContain('1//0g');
    expect(scrubbed).not.toContain('superpass');
    expect(scrubbed).not.toContain('alice.smith@example.com');
    expect(scrubbed).not.toContain('customSecret1234');
    expect(scrubbed).toContain('al***@example.com');
    expect(scrubbed.length).toBeLessThanOrEqual(200);
  });

  it('rejects public plaintext HTTP while allowing loopback and RFC1918 LAN targets', () => {
    expect(plainRemote('http://api.example.com/v1')).toBe(true);
    expect(plainRemote('https://api.example.com/v1')).toBe(false);
    expect(plainRemote('http://127.0.0.1:8080/oauth/callback')).toBe(false);
    expect(plainRemote('http://localhost:3000')).toBe(false);
    expect(plainRemote('http://192.168.1.50:8080')).toBe(false);
    expect(plainRemote('http://10.0.0.8:8080')).toBe(false);
  });
});

describe('three-layer ModelCatalog caching and fallback', () => {
  it('deduplicates in-flight fetches, respects 24h TTL, and degrades gracefully on 5xx with 5m backoff', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'geap-catalog-')); dirs.push(dir);
    let clock = 1_700_000_000_000;
    let mode: 'ok' | '503' | '429' | '403' = 'ok';
    const request = vi.fn(async () => {
      if (mode === '503') return new Response(JSON.stringify({ error: { message: 'upstream unavailable' } }), { status: 503 });
      if (mode === '429') return new Response(JSON.stringify({ error: { message: 'Resource exhausted' } }), { status: 429 });
      if (mode === '403') return new Response(JSON.stringify({ error: { message: 'permission denied' } }), { status: 403 });
      await new Promise(resolve => setTimeout(resolve, 15));
      return new Response(JSON.stringify({
        publisherModels: [{ name: `publishers/google/models/${DECLARATIONS[0].id}` }],
      }), { status: 200 });
    });
    const cloud = new GoogleCloud({ accessToken: async () => 'token' }, request);
    const catalog = new ModelCatalog(cloud, new StateStore(dir), () => clock);

    // Concurrent calls deduplicate to 1 network fetch
    const [a, b] = await Promise.all([
      catalog.list('fixture-project', 'global'),
      catalog.list('fixture-project', 'global'),
    ]);
    expect(a).toEqual(b);
    expect(request).toHaveBeenCalledTimes(1);

    // Within 24h TTL -> served from cache without network call
    clock += CATALOG_TTL_MS - 1000;
    await catalog.list('fixture-project', 'global');
    expect(request).toHaveBeenCalledTimes(1);

    // Past 24h TTL + 503 -> falls back to last valid cache and enters 5m backoff
    clock += 2000;
    mode = '503';
    const degraded = await catalog.list('fixture-project', 'global');
    expect(degraded).toEqual(a);
    expect(request).toHaveBeenCalledTimes(2);

    // During 5m backoff -> returns fallback immediately without hammering upstream
    clock += CATALOG_BACKOFF_MS - 1000;
    expect(await catalog.list('fixture-project', 'global')).toEqual(a);
    expect(request).toHaveBeenCalledTimes(2);

    // After 5m backoff + non-transient 403 -> surfaces real auth/permission error honestly
    clock += 2000;
    mode = '403';
    await expect(catalog.list('fixture-project', 'global')).rejects.toThrow('HTTP 403');
    expect(request).toHaveBeenCalledTimes(3);

    // Uncached 429 also degrades to static DECLARATIONS baseline with backoff
    const freshDir = mkdtempSync(join(tmpdir(), 'geap-catalog-empty-')); dirs.push(freshDir);
    mode = '429';
    const emptyCatalog = new ModelCatalog(cloud, new StateStore(freshDir), () => clock);
    const baseline = await emptyCatalog.list('fixture-project', 'global');
    expect(baseline.map(m => m.id)).toEqual(DECLARATIONS.map(d => d.id));
    const callsAfter429 = request.mock.calls.length;
    expect(await emptyCatalog.list('fixture-project', 'global')).toEqual(baseline);
    expect(request.mock.calls.length).toBe(callsAfter429);
  });

  it('loads legacy array-shaped models.json cleanly for backward compatibility', () => {
    const dir = mkdtempSync(join(tmpdir(), 'geap-catalog-legacy-')); dirs.push(dir);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'models.json'), JSON.stringify([{ id: 'gemini-3.8-flash', displayName: 'Legacy' }]), 'utf8');
    const catalog = new ModelCatalog(new GoogleCloud({ accessToken: async () => 't' }), new StateStore(dir));
    expect(catalog.snapshot()).toEqual([{ id: 'gemini-3.8-flash', displayName: 'Legacy' }]);
  });
});

describe('content-hashed WebUI bundle integrity', () => {
  it('matches package.json hashed webUiClient/webUiStyle paths with actual file SHA-256 digests', () => {
    const root = new URL('../', import.meta.url);
    const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')) as {
      cortico?: { webUiClient?: string; webUiStyle?: string };
    };
    for (const rel of [pkg.cortico?.webUiClient, pkg.cortico?.webUiStyle]) {
      expect(rel).toMatch(/^dist\/webui-[a-f0-9]{12}\.(?:js|css)$/);
      const content = readFileSync(new URL(rel!, root), 'utf8').replace(/\r\n?/g, '\n');
      const actual = createHash('sha256').update(content, 'utf8').digest('hex').slice(0, 12);
      expect(rel).toContain(`webui-${actual}.`);
      expect(content).not.toMatch(/\bfrom\s*['"]cortico\//);
    }
    const css = readFileSync(new URL(pkg.cortico!.webUiStyle!, root), 'utf8');
    expect(css).toContain('color-mix(in oklab, var(--accent)');
    expect(css).toContain('var(--ok)');
    expect(css).toContain('var(--warn)');
    expect(css).toContain('var(--danger)');
    expect(css).not.toMatch(/#(?:e6e0ff|fce1ee|d8f5e5|d8f1fa|fcecc8|9275df|2da58e|d66b90|d28a3d)/i);
    expect(css).not.toContain('--studio-violet');
    expect(readFileSync(new URL('assets/icons/phosphor/LICENSE.txt', root), 'utf8')).toContain('MIT License');
  });
});
