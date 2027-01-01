import { it, expect, vi, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { nullLogger } from 'cortico/core/util.ts';
import { ProviderRegistry } from 'cortico/providers/registry.ts';
import { ProviderSettings } from 'cortico/providers/webui/settings.ts';
import { ProviderHub } from 'cortico/providers/webui/hub.ts';
import { message } from 'cortico/protocol/open-responses/context.ts';
import { responseRequest } from 'cortico/protocol/open-responses/context-helpers.ts';
import { GeminiEnterpriseProvider } from '../src/native.ts';
import { StateStore } from '../src/state.ts';
import provider from '../src/index.ts';
import { GoogleAuth } from '../src/oauth.ts';
import type { PlatformControl } from '../src/control.ts';
import { endpointControl } from '../src/endpoint.ts';
import { LivePricingCatalog } from '../src/live-pricing.ts';
import { clearLivePricingCatalog, modelPricing } from '../src/pricing.ts';
const dirs: string[] = [];
afterEach(() => { vi.unstubAllGlobals(); for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }) });
function setup() {
  vi.stubGlobal('fetch', async () => { throw Error('network not allowed') });
  const home = mkdtempSync(join(tmpdir(), 'release-audit-')); dirs.push(home);
  const root = join(home, 'providers'); mkdirSync(root);
  const file = join(home, 'config.json'); writeFileSync(file, '{}');
  const config: any = { providers: {}, activeProvider: '' };
  const host = { stateRoot: root, readBlob: () => null, keepThinking: () => true, log: nullLogger() };
  const registry = new ProviderRegistry(() => config.providers, host, [provider]);
  const settings = new ProviderSettings(config, registry, file, root, [provider]);
  const hub = new ProviderHub(config, registry, settings, file, root, [provider]);
  const profile = randomUUID(), store = new StateStore(join(root, '.gemini-enterprise-oauth', profile));
  store.write('oauth-tokens.json', { accessToken: 'fixture', refreshToken: 'fixture', expiresAtMs: Date.now() + 3600000 });
  const spec = { model: 'gemini-4-argon', thinking: false };
  const original = hub.save(null, { name: 'Original', entry: { kind: provider.id, baseUrl: provider.defaultBaseUrl, spec, options: { project: 'fixture-project', oauthProfile: profile } } }, 'zh');
  const call = async (d: any, action = 'status') => (await hub.preview(d.name, d.entry, 'google', action, [{ name: d.name }], 'zh')).result as any;
  return { original, store, registry, hub, call, host, root, spec };
}
it('checks the authentication boundary of a host duplicate', async () => {
  const { original, hub, call } = setup();
  expect((await call(original)).signedIn).toBe(true);
  const draft = { name: 'Original-Copy', entry: structuredClone(original.entry), copyFrom: { name: original.name, revision: original.revision } };
  const preview = await call(draft);
  const saved = hub.save(null, draft, 'zh');
  const copy = await call(saved);
  await call(saved, 'logout');
  expect(preview.signedIn).toBe(false);
  expect((await call(original)).signedIn).toBe(true);
  expect(copy.signedIn).toBe(false);
});
it('checks deletion of the last endpoint with a saved login', async () => {
  const { original, hub, store, call, root, registry } = setup(); expect((await call(original)).signedIn).toBe(true);
  const auth = (registry.resolve(original.name).control as PlatformControl).auth;
  const file = join(root, original.name, '.gemini-enterprise-oauth', String(original.entry.options?.oauthProfile), 'oauth-tokens.json');
  expect(readFileSync(file, 'utf8')).not.toContain('fixture');
  hub.delete(original.name, original.revision);
  expect(existsSync(join(store.dir, 'oauth-tokens.json'))).toBe(false);
  expect(existsSync(file)).toBe(false);
  const recreated = hub.save(null, { name: original.name, entry: original.entry }, 'zh');
  expect((await call(recreated)).signedIn).toBe(false);
  expect(auth.status().signedIn).toBe(false);
  await expect(auth.accessToken()).rejects.toThrow();
  expect(existsSync(file)).toBe(false);
});
it('checks readiness when local authorization has been lost', async () => {
  const { original, hub, call } = setup();
  await call(original, 'logout');
  const status = await call(original);
  expect(status.signedIn).toBe(false);
  expect(hub.detail(original.name, 'zh').readiness.state).not.toBe('ready');
});
it('keeps a queued retry bound to the session that submitted it', async () => {
  const { original, host, root, spec } = setup();
  let session = 'first';
  const visits: string[] = [];
  const auth = { accessToken: async () => session, status: () => ({ signedIn: true, session }) };
  const client = new GeminiEnterpriseProvider(() => original.entry, { ...host, stateDir: root, secret: () => '' }, auth,
    { sleep: async () => { session = 'second' }, post429SpacingMs: 0, max429Attempts: 2 });
  vi.stubGlobal('fetch', async (_: unknown, init: RequestInit) => {
    visits.push(new Headers(init.headers).get('authorization') === 'Bearer first' ? 'first' : 'second');
    return visits.length === 1 ? new Response('limited', { status: 429 }) : Response.json({ candidates: [{ content: { role: 'model', parts: [{ text: 'OK' }] }, finishReason: 'STOP' }] });
  });
  await client.respond(responseRequest(spec, [message('user', 'fixture')])).catch(() => undefined);
  expect(visits).toEqual(['first']);
});
it('keeps the latest public price when a second profile opens an older cache', async () => {
  const { root } = setup(), now = Date.now();
  function load(id: string, minutes: number, input: number) {
    const store = new StateStore(join(root, id));
    const models = Object.fromEntries(['gemini-4-argon', 'gemini-4-carbon', 'gemini-helium'].map(key => [key, { global: { input, output: 7, cachedInput: 0.1 } }]));
    store.write('pricing-cache-v2.json', { models, fetchedAt: now - minutes * 60000, checkedAt: new Date(now - minutes * 60000).toISOString().slice(0, 10) });
    return new LivePricingCatalog(store);
  }
  try {
    const first = load('A', 2, 2);
    expect(modelPricing('gemini-4-argon').rates?.input).toBe(2);
    load('B', 360, 1);
    await first.refresh();
    expect(modelPricing('gemini-4-argon').rates?.input).toBe(2);
  } finally { clearLivePricingCatalog() }
});
it('discards obsolete billing details after sign-out while awaiting a response', async () => {
  const { original, hub, registry, call } = setup();
  const control = registry.resolve(original.name).control as any;
  let finish!: (data: unknown) => void;
  const pending = new Promise(resolve => { finish = resolve });
  vi.spyOn(control.cloud, 'billing').mockReturnValue(pending);
  vi.spyOn(control.cloud, 'billingAccount').mockResolvedValue({ displayName: 'Former account', open: true });
  const read = hub.preview(original.name, original.entry, 'balance', 'billing-status', [{ name: original.name }], 'zh');
  await call(original, 'logout');
  finish({ billingEnabled: true, billingAccountName: 'billingAccounts/FIXTURE' });
  expect((await read).result).not.toHaveProperty('billingAccountDisplayName', 'Former account');
  expect(control.cloud.billingAccount).not.toHaveBeenCalled();
});

it('detaches the host draft before any login, including after a same-profile copy is restored', async () => {
  const { original, hub, call, root } = setup();
  const status = await call(original);
  const draft = await hub.preview('draft', structuredClone(original.entry), 'google', 'status', [{ name: 'draft' }], 'zh');
  expect(draft.result).toMatchObject({ signedIn: false, draftLogin: true });
  expect(draft.entry.options?.oauthProfile).not.toBe(original.entry.options?.oauthProfile);
  const copy = hub.save(null, { name: 'Duplicate', entry: original.entry, copyFrom: original }, 'zh');
  expect(copy.readiness.state).not.toBe('ready');
  const restore = (name: string) => new GoogleAuth(new StateStore(
    join(root, name, '.gemini-enterprise-oauth', String(original.entry.options?.oauthProfile)))).status().signedIn;
  expect(restore(copy.name)).toBe(false);
  expect(restore(original.name)).toBe(true);
  expect((await call(original)).session).toBe(status.session);
});

it('never assigns ambiguous pre-upgrade credentials to the last remaining copy', async () => {
  const { original, hub, call, root, store } = setup();
  new StateStore(join(root, 'Other')).write('config.json', original.entry);
  const other = hub.detail('Other', 'zh');
  expect((await call(other)).signedIn).toBe(false);
  expect((await call(original)).signedIn).toBe(false);
  hub.delete('Other', other.revision);
  expect((await call(original)).signedIn).toBe(false);
  expect(store.read('oauth-tokens.json')).toBeDefined();
});

it('reports locked and unready on an unreadable vault and preserves the record', async () => {
  const { original, hub, call, store, root } = setup();
  const damaged = { version: 42, data: 'opaque' };
  store.write('oauth-tokens.json', damaged);
  expect(await call(original)).toMatchObject({ storage: 'locked', signedIn: false });
  expect(hub.detail(original.name, 'zh').readiness.state).not.toBe('ready');
  const dir = join(root, original.name, '.gemini-enterprise-oauth', String(original.entry.options?.oauthProfile));
  expect(new StateStore(dir).read('oauth-tokens.json')).toEqual(damaged);
});

it('drops the account detail and project links when logout races the second billing read', async () => {
  const { original, hub, registry, call } = setup();
  const control = registry.resolve(original.name).control as PlatformControl;
  vi.spyOn(control.cloud, 'billing').mockResolvedValue({ billingEnabled: true, billingAccountName: 'billingAccounts/FIXTURE' });
  let finish!: () => void;
  const detail = new Promise<{ name: string; displayName: string; open: boolean }>(resolve => {
    finish = () => resolve({ name: 'billingAccounts/FIXTURE', displayName: 'Former account', open: true });
  });
  const account = vi.spyOn(control.cloud, 'billingAccount').mockReturnValue(detail);
  const read = hub.preview(original.name, original.entry, 'balance', 'billing-status', [{ name: original.name }], 'zh');
  await Promise.resolve();
  expect(account).toHaveBeenCalledOnce();
  await call(original, 'logout');
  finish();
  const result = (await read).result;
  expect(result).toMatchObject({ status: 'signed-out', project: '' });
  expect(JSON.stringify(result)).not.toMatch(/FIXTURE|Former account|fixture-project/);
});

it('restores a migrated login on a cold availability check and refuses a saved draft collision', async () => {
  const { original, hub, root, call } = setup();
  expect((await call(original)).signedIn).toBe(true);
  const duplicate = hub.save(null, { name: 'draft', entry: original.entry, copyFrom: original }, 'zh');
  expect(duplicate.readiness.state).not.toBe('ready');
  await expect(call(duplicate, 'logout')).rejects.toThrow(/draft/);
  expect((await call(original)).signedIn).toBe(true);
  vi.resetModules();
  vi.doMock('cortico/paths.ts', async importOriginal => ({
    ...await importOriginal<typeof import('cortico/paths.ts')>(), providersRoot: () => root,
  }));
  try {
    const fresh = (await import('../src/index.ts')).default;
    expect(fresh.availability(original.name, original.entry, 'zh').ready).toBe(true);
    const recreated = hub.save('draft', { name: 'RenamedCopy', entry: duplicate.entry, expectedRevision: duplicate.revision }, 'zh');
    expect(fresh.availability(recreated.name, recreated.entry, 'zh').ready).toBe(false);
    await call(original, 'logout');
    vi.resetModules();
    const restarted = (await import('../src/index.ts')).default;
    expect(restarted.availability(original.name, original.entry, 'zh').ready).toBe(false);
  } finally { vi.doUnmock('cortico/paths.ts'); }
});

it('releases OAuth server and vault files in onDelete without modifying config.json or .env, and survives corrupt sibling configs during migration', async () => {
  const { original, hub, registry, root, call } = setup();
  expect((await call(original)).signedIn).toBe(true);
  const stateDir = join(root, original.name);
  const configBefore = readFileSync(join(stateDir, 'config.json'), 'utf8');
  writeFileSync(join(stateDir, '.env'), 'FIXTURE_KEY=1\n');
  const beforeDelete = hub.detail(original.name, 'zh');
  const control = registry.resolve(original.name).control as PlatformControl;
  await control.auth.login();
  expect(control.auth.status().pending).toBe(true);

  await provider.onDelete(original.name, original.entry, stateDir);
  expect(control.auth.status().pending).toBe(false);
  expect(control.auth.status().signedIn).toBe(false);
  // Host revision contract: config.json and .env must stay untouched by onDelete.
  expect(readFileSync(join(stateDir, 'config.json'), 'utf8')).toBe(configBefore);
  expect(readFileSync(join(stateDir, '.env'), 'utf8')).toBe('FIXTURE_KEY=1\n');
  const tokenFile = join(stateDir, '.gemini-enterprise-oauth', String(original.entry.options?.oauthProfile), 'oauth-tokens.json');
  expect(existsSync(tokenFile)).toBe(false);
  // Deleting through ProviderHub still succeeds cleanly because revision stayed intact.
  hub.delete(original.name, beforeDelete.revision);
  expect(existsSync(stateDir)).toBe(false);

  // Migration scan (savedProfile across sibling directories) must survive a corrupt sibling config.json.
  const isolatedRoot = mkdtempSync(join(tmpdir(), 'geap-corrupt-sibling-'));
  dirs.push(isolatedRoot);
  const profile = randomUUID();
  const entry = { ...original.entry, options: { ...original.entry.options, oauthProfile: profile } };
  new StateStore(join(isolatedRoot, '.gemini-enterprise-oauth', profile)).write('oauth-tokens.json', {
    accessToken: 'fixture', refreshToken: 'fixture', expiresAtMs: Date.now() + 3600_000,
  });
  mkdirSync(join(isolatedRoot, 'GoodEndpoint'), { recursive: true });
  writeFileSync(join(isolatedRoot, 'GoodEndpoint', 'config.json'), JSON.stringify(entry));
  mkdirSync(join(isolatedRoot, 'CorruptSibling'), { recursive: true });
  writeFileSync(join(isolatedRoot, 'CorruptSibling', 'config.json'), '{not valid json');
  const migrated = endpointControl(join(isolatedRoot, 'GoodEndpoint'), entry);
  expect(migrated.status().signedIn).toBe(true);
  await provider.onDelete('GoodEndpoint', entry, join(isolatedRoot, 'GoodEndpoint'));
});
