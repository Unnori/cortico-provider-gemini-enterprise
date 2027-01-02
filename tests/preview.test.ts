import { afterEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CoreConfig, LLMProviderEntry } from 'cortico/core/types.ts';
import { nullLogger } from 'cortico/core/util.ts';
import { ProviderRegistry } from 'cortico/providers/registry.ts';
import { ProviderSettings } from 'cortico/providers/webui/settings.ts';
import { ProviderHub } from 'cortico/providers/webui/hub.ts';
import GEMINI_ENTERPRISE from '../src/index.ts';
import type { PlatformControl } from '../src/control.ts';
import { GoogleAuth } from '../src/oauth.ts';
import { StateStore } from '../src/state.ts';
import { CredentialVault, TOKENS_FILE } from '../src/credential-vault.ts';
import { DECLARATIONS } from '../src/catalog.ts';

const localFetch = fetch;
const dirs: string[] = [];
const controls = new Set<PlatformControl>();
afterEach(() => {
  for (const control of controls) control.auth.stop();
  controls.clear(); vi.unstubAllGlobals();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'geap-preview-')); dirs.push(dir);
  const root = join(dir, 'providers'); mkdirSync(root);
  const file = join(dir, 'config.json'); writeFileSync(file, '{}');
  const config = { providers: {}, activeProvider: '' } as unknown as CoreConfig;
  const registry = new ProviderRegistry(() => config.providers, { stateRoot: root, readBlob: () => null, keepThinking: () => true, log: nullLogger() }, [GEMINI_ENTERPRISE]);
  const settings = new ProviderSettings(config, registry, file, root, [GEMINI_ENTERPRISE]);
  const hub = new ProviderHub(config, registry, settings, file, root, [GEMINI_ENTERPRISE]);
  let entry: LLMProviderEntry = { kind: 'gemini-enterprise', baseUrl: 'https://aiplatform.googleapis.com', spec: { model: DECLARATIONS[0].id, thinking: false }, options: { project: 'fixture-project' } };
  return {
    hub, registry, root, current: () => entry, load: (value: LLMProviderEntry) => { entry = value; },
    async invoke(method: string, name = 'draft') {
      const response = await hub.preview(name, entry, 'google', method, [{ name }], 'zh');
      entry = response.entry;
      controls.add(registry.preview(name, entry).control as PlatformControl);
      return response.result as Record<string, unknown>;
    },
  };
}

describe('host connection previews', () => {
  function signedIn(request: typeof fetch) {
    vi.stubGlobal('fetch', request);
    const preview = fixture();
    const profile = crypto.randomUUID();
    const name = 'Monitoring';
    const entry = preview.current();
    preview.load(preview.hub.save(null, { name, entry: { ...entry, options: { ...entry.options, oauthProfile: profile } } }, 'zh').entry);
    const store = new StateStore(join(preview.root, name, '.gemini-enterprise-oauth', profile));
    new CredentialVault(store).save(TOKENS_FILE, { accessToken: 'sample', refreshToken: 'renew', expiresAtMs: Date.now() + 3600_000 });
    const call = async (panel: string, method: string, args: Record<string, unknown> = {}) => {
      const response = await preview.hub.preview(name, preview.current(), panel, method, [{ name, ...args }], 'zh');
      preview.load(response.entry);
      return response.result as Record<string, unknown>;
    };
    const control = preview.registry.resolve(name).control as PlatformControl;
    controls.add(control);
    return { call, control, current: preview.current };
  }

  const project = 'fixture-project';
  const service = 'monitoring.googleapis.com';
  const statusUrl = `https://serviceusage.googleapis.com/v1/projects/${project}/services/${service}`;
  const statusBody = (enabled: boolean) => Response.json({
    parent: 'projects/123', name: `projects/123/services/${service}`, state: enabled ? 'ENABLED' : 'DISABLED',
  });
  const disabled = () => Response.json({ error: { details: [{
    '@type': 'type.googleapis.com/google.rpc.ErrorInfo', domain: 'googleapis.com', reason: 'SERVICE_DISABLED',
    metadata: { service, consumer: 'projects/123' },
  }] } }, { status: 403 });

  it('issues a single-use, project-bound confirmation and repairs monitoring without billing or inference', async () => {
    const calls: string[] = [];
    let enabled = false;
    const { call, current, control } = signedIn(async (input, init) => {
      const url = String(input);
      calls.push(`${init?.method} ${url.split('?')[0]}`);
      if (url.startsWith(`https://${service}/`)) return enabled ? Response.json({}) : disabled();
      if (url === statusUrl) return statusBody(enabled);
      if (url === `${statusUrl}:enable`) { enabled = true; return Response.json({ done: true }); }
      throw Error('unexpected request');
    });
    const before = structuredClone(current());
    const { session } = await call('google', 'status');
    const read = () => call('balance', 'monitoring-status', { consent: session });
    const { activation } = await read();
    expect(activation).toEqual(expect.any(String));
    const confirm = (args: Record<string, unknown> = {}) =>
      call('balance', 'enable-monitoring', { project, activation, confirmed: true, ...args });
    for (const bad of [{ confirmed: false }, { project: 'other-project' }, { activation: 'fake' }]) {
      expect(await confirm(bad)).toEqual({ monitoring: 'stale' });
    }
    expect(calls).toHaveLength(4);
    const clear = vi.spyOn(control.monitoring, 'clear');
    const first = confirm();
    expect(await confirm()).toEqual({ monitoring: 'stale' });
    expect(await first).toEqual({ monitoring: 'enabled' });
    expect(await confirm()).toEqual({ monitoring: 'stale' });
    expect(calls.slice(4)).toEqual([`GET ${statusUrl}`, `POST ${statusUrl}:enable`, `GET ${statusUrl}`]);
    expect(clear).toHaveBeenCalled();
    expect(await read()).toMatchObject({ status: 'ready', snapshot: { issues: {} } });
    expect(calls).toHaveLength(10);
    expect(current()).toEqual(before);
    expect(control.status().session).toBe(session);
  });

  it('invalidates an old offer after switching away and back or expiring the confirmation', async () => {
    const writes: string[] = [];
    const { call } = signedIn(async (input, init) => {
      if (init?.method !== 'GET') writes.push(String(input));
      return String(input) === statusUrl ? statusBody(false) : disabled();
    });
    const { session } = await call('google', 'status');
    const { activation } = await call('balance', 'monitoring-status', { consent: session });
    await call('google', 'select-project', { project: 'other-project' });
    await call('google', 'select-project', { project });
    const confirm = (token: unknown) => call('balance', 'enable-monitoring', { confirmed: true, project, activation: token });
    expect(await confirm(activation)).toMatchObject({ monitoring: 'stale' });
    const next = await call('balance', 'monitoring-status');
    expect(next.activation).toEqual(expect.any(String));
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 301_000);
    try { expect(await confirm(next.activation)).toMatchObject({ monitoring: 'stale' }); }
    finally { clock.mockRestore(); }
    expect(writes).toEqual([]);
  });

  it.each([false, true])('keeps setup independent of optional monitoring (requested: %s)', async enableMonitoring => {
    const calls: string[] = [];
    const billing = `https://cloudbilling.googleapis.com/v1/projects/${project}/billingInfo`;
    const model = statusUrl.replace(service, 'aiplatform.googleapis.com') + ':enable';
    const { call, current } = signedIn(async (input, init) => {
      const url = String(input);
      calls.push(`${init?.method} ${url}`);
      if (url === billing) return Response.json({ billingEnabled: true });
      if (url === model) return Response.json({ done: true });
      if (url === statusUrl) return statusBody(false);
      return Response.json({ error: { message: 'sensitive' } }, { status: 403 });
    });
    const before = structuredClone(current());
    const { session } = await call('google', 'status');
    const setup = (more: object) => call('google', 'setup', { project, session, confirmed: true, enableMonitoring, ...more });
    await expect(setup({ session: 'expired' })).rejects.toThrow();
    await expect(setup({ project: 'other-project' })).rejects.toThrow();
    if (enableMonitoring) await expect(setup({ confirmed: false })).rejects.toThrow();
    expect(calls).toHaveLength(0);
    const result = await setup({});
    expect(result.monitoring).toBe(enableMonitoring ? 'permission' : undefined);
    expect(result.signedIn).toBe(true);
    expect(JSON.stringify(result)).not.toContain('sensitive');
    expect(calls).toEqual([`GET ${billing}`, `POST ${model}`, ...(enableMonitoring ? [`GET ${statusUrl}`, `POST ${statusUrl}:enable`] : [])]);
    expect(current()).toEqual(before);
  });

  it('gates metrics per login and clears authorization and selections after a confirmed disconnect', async () => {
    const request = vi.fn(async (url: string | URL | Request) => {
      if (String(url) === 'https://oauth2.googleapis.com/revoke') return Response.json({});
      if (String(url).startsWith('https://monitoring.googleapis.com/')) return Response.json({ timeSeries: [] });
      throw new Error('Unexpected request');
    });
    vi.stubGlobal('fetch', request);
    const preview = fixture();
    const profile = '22222222-1111-3333-4444-555555555555';
    preview.load({ ...preview.current(), options: { ...preview.current().options, oauthProfile: profile } });
    const name = 'Metrics';
    preview.load(preview.hub.save(null, { name, entry: preview.current() }, 'zh').entry);
    const store = new StateStore(join(preview.root, name, '.gemini-enterprise-oauth', profile));
    new CredentialVault(store).save(TOKENS_FILE, { accessToken: 'sample', refreshToken: 'renew', expiresAtMs: Date.now() + 3600_000 });
    const status = await preview.invoke('status', name);
    const metrics = async (consent?: unknown) => (await preview.hub.preview(name, preview.current(), 'balance',
      'monitoring-status', [{ name, consent }], 'zh')).result;
    expect(await metrics()).toMatchObject({ status: 'consent-required' });
    expect(await metrics('stale')).toMatchObject({ status: 'consent-required' });
    expect(request).not.toHaveBeenCalled();
    expect(await metrics(status.session)).toMatchObject({ status: 'ready' });
    expect(await metrics()).toMatchObject({ status: 'ready' });
    expect(request).toHaveBeenCalled();
    const reply = await preview.hub.preview(name, preview.current(), 'google', 'revoke',
      [{ name, session: status.session }], 'zh');
    expect(reply.result).toMatchObject({ signedIn: false });
    expect(reply.entry.options?.project).toBeUndefined();
    expect(reply.entry.spec).toBeUndefined();
    expect(store.read('oauth-tokens.json')).toBeUndefined();
    expect(existsSync(join(preview.root, name, '.gemini-enterprise-oauth', profile, 'oauth-tokens.json'))).toBe(false);
    expect(await metrics(status.session)).toMatchObject({ status: 'signed-out' });
  });

  it('keeps the callback and login through separate previews, saving, renaming and process restoration', async () => {
    const request = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('userinfo')) return new Response(JSON.stringify({ email: 'preview@fixture.test' }));
      if (String(url) !== 'https://cortico-cloud.sqnori.com/oauth/token') throw new Error(`Unexpected OAuth token request: ${String(url)}`);
      return new Response(JSON.stringify({ access_token: 'fixture-access', refresh_token: 'fixture-refresh', expires_in: 3600 }));
    });
    vi.stubGlobal('fetch', request);
    const preview = fixture();
    expect(await preview.invoke('status')).toMatchObject({ configured: true, signedIn: false, saved: false });
    const profile = String(preview.current().options?.oauthProfile);
    const control = preview.registry.preview('draft', preview.current()).control as PlatformControl;
    expect(request).not.toHaveBeenCalled();
    const login = await preview.invoke('login');
    expect(await preview.invoke('status')).toMatchObject({ pending: true });
    expect((await preview.invoke('login')).url).toBe(login.url);
    const url = new URL(String(login.url));
    const callback = new URL(url.searchParams.get('redirect_uri')!);
    callback.search = new URLSearchParams({ state: url.searchParams.get('state')!, code: 'fixture-code' }).toString();
    expect((await localFetch(callback)).status).toBe(200);
    for (let n = 0; n < 100 && control.status().pending; n++) await new Promise(resolve => setTimeout(resolve, 10));
    expect(await preview.invoke('status')).toMatchObject({ signedIn: true, pending: false, email: 'preview@fixture.test' });
    expect(existsSync(join(preview.root, '.gemini-enterprise-oauth', profile))).toBe(false);
    const saved = preview.hub.save(null, { name: 'GeminiEnterprise', entry: preview.current() }, 'zh');
    expect(saved.readiness.state).toBe('ready');
    preview.load(saved.entry);
    expect(preview.registry.resolve('GeminiEnterprise').control).toBe(control);
    expect(await preview.invoke('status', 'GeminiEnterprise')).toMatchObject({ signedIn: true, saved: true });
    preview.hub.save('GeminiEnterprise', { name: 'GeminiEnterpriseRenamed', entry: preview.current(), expectedRevision: saved.revision }, 'zh');
    expect(preview.registry.resolve('GeminiEnterpriseRenamed').control).toBe(control);
    const restored = new GoogleAuth(new StateStore(join(preview.root, 'GeminiEnterpriseRenamed', '.gemini-enterprise-oauth', profile)));
    expect(restored.status()).toMatchObject({ signedIn: true, email: 'preview@fixture.test' });
    expect(JSON.stringify(preview.current())).not.toContain('fixture-refresh');
    expect(JSON.stringify(await preview.invoke('status', 'GeminiEnterpriseRenamed'))).not.toContain('fixture-access');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('isolates two unsaved connections and cancels the pending callback across previews', async () => {
    const first = fixture();
    await first.invoke('status');
    const second = await first.hub.preview('draft', { ...first.current(), options: { project: 'fixture-project' } }, 'google', 'status', [{ name: 'draft' }], 'zh');
    const secondControl = first.registry.preview('draft', second.entry).control as PlatformControl; controls.add(secondControl);
    expect(second.entry.options?.oauthProfile).not.toBe(first.current().options?.oauthProfile);
    await first.invoke('login');
    expect(secondControl.status().pending).toBe(false);
    expect(await first.invoke('status')).toMatchObject({ pending: true });
    expect(await first.invoke('cancel-login')).toMatchObject({ pending: false });
    expect(await first.invoke('status')).toMatchObject({ pending: false, signedIn: false });
  });
});
