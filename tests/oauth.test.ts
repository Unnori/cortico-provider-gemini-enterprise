import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { GoogleAuth, OAUTH_SCOPES, desktopClient } from '../src/oauth.ts';
import { StateStore } from '../src/state.ts';
import { CredentialVault, TOKENS_FILE } from '../src/credential-vault.ts';

const dirs: string[] = []; const auths: GoogleAuth[] = [];
const client = { installed: { client_id: 'fixture.apps.googleusercontent.com', client_secret: 'fixture-secret' } };
function seedTokens(store: StateStore, tokens: Record<string, unknown>) {
  const vault = new CredentialVault(store);
  vault.restore(() => {});
  vault.save(TOKENS_FILE, tokens);
}
function fixture(request: typeof fetch) {
  const dir = mkdtempSync(join(tmpdir(), 'geap-auth-')); dirs.push(dir);
  const store = new StateStore(dir); const auth = new GoogleAuth(store, undefined, request); auths.push(auth);
  auth.importClient(client); return { auth, store, dir };
}
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
async function until(done: () => boolean) {
  for (let n = 0; n < 100; n++) { if (done()) return; await new Promise(resolve => setTimeout(resolve, 10)); }
  throw new Error('OAuth callback did not finish');
}
afterEach(() => {
  for (const auth of auths.splice(0)) auth.stop();
  for (const dir of dirs.splice(0)) { const path = join(dir); rmSync(path, { recursive: true, force: true }); }
});

describe('desktop OAuth', () => {
  it.each([
    [OAUTH_SCOPES[2], false, true],
    [`openid email ${OAUTH_SCOPES[2]}`, true, true],
    ['openid email', false, false],
  ] as const)('honors the granted scope set: %s', async (scope, identity, signedIn) => {
    let queried = false;
    const { auth } = fixture(async url => {
      if (String(url).includes('userinfo')) { queried = true; return json({ email: 'granted@fixture.test' }); }
      return json({ access_token: 'a', refresh_token: 'r', expires_in: 3600, scope });
    });
    const grant = new URL((await auth.login()).url);
    const callback = new URL(grant.searchParams.get('redirect_uri')!);
    callback.search = new URLSearchParams({ state: grant.searchParams.get('state')!, code: 'test' }).toString();
    await fetch(callback);
    await until(() => !auth.status().pending);
    expect(queried).toBe(identity);
    expect(auth.status().signedIn).toBe(signedIn);
    expect(auth.status().email).toBe(identity ? 'granted@fixture.test' : undefined);
  });

  it('requires the current session and confirmed remote revocation before deleting the local credential', async () => {
    const { store } = fixture(async () => json({}));
    seedTokens(store, { accessToken: 'expired', refreshToken: 'private-value', expiresAtMs: 0 });
    let attempts = 0;
    const auth = new GoogleAuth(store, undefined, async (url, init) => {
      attempts++;
      expect(String(url)).toBe('https://oauth2.googleapis.com/revoke');
      expect(init?.redirect).toBe('error');
      expect(init?.method).toBe('POST');
      expect((init?.body as URLSearchParams).get('token')).toBe('private-value');
      return json({ error: 'private-value' }, attempts === 1 ? 503 : 200);
    });
    const session = auth.status().session!;
    await expect(auth.revoke('stale')).rejects.toThrow();
    expect(attempts).toBe(0);
    await expect(auth.revoke(session)).rejects.not.toThrow('private-value');
    expect(auth.status().signedIn).toBe(true);
    expect(store.read('oauth-tokens.json')).toBeDefined();
    await auth.revoke(session);
    expect(auth.status().signedIn).toBe(false);
    expect(store.read('oauth-tokens.json')).toBeUndefined();
    expect(store.read('oauth-client.json')).toBeDefined();
  });

  it('keeps the current credentials after transient failures and ignores late invalid_grant replies', async () => {
    const { store } = fixture(async () => json({}));
    seedTokens(store, { accessToken: 'expired', refreshToken: 'original', expiresAtMs: 0 });
    let finish!: (rep: Response) => void;
    const slow = new Promise<Response>(resolve => { finish = resolve; });
    let attempt = 0;
    const auth = new GoogleAuth(store, undefined, async () => ++attempt === 1 ? json({ error: 'invalid_grant' }, 503) : slow);
    await expect(auth.accessToken()).rejects.toThrow();
    expect(auth.status().signedIn).toBe(true);
    const pending = auth.accessToken();
    auth.logout();
    seedTokens(store, { accessToken: 'new', refreshToken: 'new', expiresAtMs: 0 });
    finish(json({ error: 'invalid_grant' }, 400));
    await expect(pending).rejects.toThrow();
    expect(new GoogleAuth(store, undefined, async () => json({})).status().signedIn).toBe(true);
  });

  it('uses a real loopback callback, rejects incorrect state, and exchanges PKCE without exposing tokens', async () => {
    let verifier = ''; let tokenRequests = 0;
    const request: typeof fetch = async (url, init) => {
      if (String(url).includes('userinfo')) return json({ email: 'person@fixture.test' });
      const params = init?.body as URLSearchParams; verifier = params.get('code_verifier')!;
      tokenRequests++; expect(params.get('code')).toBe('fixture-code');
      return json({ access_token: 'fixture-access', refresh_token: 'fixture-refresh', expires_in: 3600, scope: OAUTH_SCOPES.join(' ') });
    };
    const { auth, dir } = fixture(request);
    const { url } = await auth.login(); const authorize = new URL(url);
    expect(authorize.origin).toBe('https://accounts.google.com');
    const redirect = new URL(authorize.searchParams.get('redirect_uri')!);
    expect(redirect.hostname).toBe('127.0.0.1');
    expect(authorize.searchParams.get('code_challenge_method')).toBe('S256');
    redirect.search = new URLSearchParams({ state: 'bad', code: 'fixture-code' }).toString();
    expect((await fetch(redirect)).status).toBe(400); expect(tokenRequests).toBe(0);
    redirect.search = new URLSearchParams({ state: authorize.searchParams.get('state')!, code: 'fixture-code' }).toString();
    expect((await fetch(redirect)).status).toBe(200);
    await until(() => auth.status().signedIn && !auth.status().pending);
    expect(createHash('sha256').update(verifier).digest('base64url')).toBe(authorize.searchParams.get('code_challenge'));
    expect(auth.status().email).toBe('person@fixture.test');
    expect(JSON.stringify(auth.status())).not.toContain('fixture-refresh');
    expect(JSON.stringify(auth.status())).not.toContain('fixture-secret');
    expect(await auth.accessToken()).toBe('fixture-access');
    expect(tokenRequests).toBe(1);
    expect(readFileSync(join(dir, 'oauth-tokens.json'), 'utf8')).not.toMatch(/fixture-refresh|fixture-access|person@fixture/);
    expect(readFileSync(join(dir, 'oauth-client.json'), 'utf8')).not.toContain('fixture-secret');
    expect(new GoogleAuth(new StateStore(dir), undefined, request).status().signedIn).toBe(true);
  });

  it('does not carry over the previous account email when re-signing in and userinfo fails', async () => {
    let failUserinfo = false;
    const request: typeof fetch = async url => {
      if (String(url).includes('userinfo')) {
        return failUserinfo ? json({}, 500) : json({ email: 'first@fixture.test' });
      }
      return json({ access_token: 'fixture-access', refresh_token: 'fixture-refresh', expires_in: 3600, scope: OAUTH_SCOPES.join(' ') });
    };
    const { auth } = fixture(request);
    const first = new URL((await auth.login()).url);
    const firstCb = new URL(first.searchParams.get('redirect_uri')!);
    firstCb.search = new URLSearchParams({ state: first.searchParams.get('state')!, code: 'c1' }).toString();
    await fetch(firstCb);
    await until(() => auth.status().signedIn && !auth.status().pending);
    expect(auth.status().email).toBe('first@fixture.test');

    failUserinfo = true;
    const second = new URL((await auth.login()).url);
    const secondCb = new URL(second.searchParams.get('redirect_uri')!);
    secondCb.search = new URLSearchParams({ state: second.searchParams.get('state')!, code: 'c2' }).toString();
    await fetch(secondCb);
    await until(() => auth.status().signedIn && !auth.status().pending);
    expect(auth.status().email).toBeUndefined();
  });

  it('clears sticky errors on cancelLogin and records an expiry hint on invalid_grant refresh', async () => {
    const { store, dir } = fixture(async () => json({}));
    seedTokens(store, { accessToken: 'expired', refreshToken: 'refresh', expiresAtMs: 0, email: 'user@fixture.test' });
    const restored = new GoogleAuth(new StateStore(dir), undefined, async () => json({ error: 'invalid_grant', error_description: 'fixture-secret refresh' }, 400));
    auths.push(restored);
    await expect(restored.accessToken()).rejects.toThrow('invalid_grant');
    expect(restored.status().signedIn).toBe(false);
    expect(store.read('oauth-tokens.json')).toBeUndefined();
    await expect(restored.accessToken()).rejects.not.toThrow('fixture-secret');
    expect(restored.status().error).toContain('重新登录');
    restored.cancelLogin();
    expect(restored.status().error).toBeUndefined();
  });

  it('coalesces concurrent refreshes and preserves the existing refresh token and email', async () => {
    let requests = 0;
    const { store, dir } = fixture(async () => json({}));
    seedTokens(store, { accessToken: 'expired', refreshToken: 'refresh', expiresAtMs: 0, email: 'keep@fixture.test' });
    const restored = new GoogleAuth(new StateStore(dir), undefined, async () => { requests++; await new Promise(resolve => setTimeout(resolve, 20)); return json({ access_token: 'renewed', expires_in: 3600 }); });
    auths.push(restored);
    expect(await Promise.all([restored.accessToken(), restored.accessToken(), restored.accessToken()])).toEqual(['renewed', 'renewed', 'renewed']);
    expect(requests).toBe(1);
    const reloaded = new GoogleAuth(store, undefined, async (_url, init) => {
      expect((init?.body as URLSearchParams).get('refresh_token')).toBe('refresh');
      return json({ access_token: 'again', expires_in: 3600 });
    });
    expect(reloaded.status().email).toBe('keep@fixture.test');
    expect(await reloaded.accessToken(true)).toBe('again');
  });

  it('does not restore credentials when logout races with an in-flight refresh', async () => {
    let release!: () => void;
    const blocked = new Promise<void>(resolve => { release = resolve; });
    const { store, dir } = fixture(async () => json({}));
    seedTokens(store, { accessToken: 'expired', refreshToken: 'refresh', expiresAtMs: 0 });
    const restored = new GoogleAuth(new StateStore(dir), undefined, async () => { await blocked; return json({ access_token: 'renewed', expires_in: 3600 }); });
    auths.push(restored);
    const pending = restored.accessToken(); restored.logout(); release();
    await expect(pending).rejects.toThrow('状态已改变');
    expect(restored.status().signedIn).toBe(false); expect(store.read('oauth-tokens.json')).toBeUndefined();
  });

  it('rejects non-desktop clients, enforces HTTPS token_uri, uses secretless bundled relay by default, and supports resetClient', async () => {
    expect(() => desktopClient({ web: client.installed })).toThrow('桌面');
    expect(() => desktopClient({ installed: { client_id: client.installed.client_id, token_uri: 'http://insecure.example/token' } })).toThrow('HTTPS');
    const dir = mkdtempSync(join(tmpdir(), 'geap-bundled-')); dirs.push(dir);
    const store = new StateStore(dir);
    let exchangedUrl = '';
    let sentSecret: string | null = null;
    const relayRequest: typeof fetch = async (url, init) => {
      if (String(url).includes('userinfo')) return json({ email: 'relay@fixture.test' });
      exchangedUrl = String(url);
      sentSecret = (init?.body as URLSearchParams).get('client_secret');
      return json({ access_token: 'relay-access', refresh_token: 'relay-refresh', expires_in: 3600, scope: OAUTH_SCOPES.join(' ') });
    };
    const bundled = new GoogleAuth(store, undefined, relayRequest); auths.push(bundled);
    expect(bundled.status()).toMatchObject({ configured: true, signedIn: false, pending: false, customClient: false });
    expect(bundled.status().clientId).toMatch(/\.apps\.googleusercontent\.com$/);
    expect(store.read('oauth-client.json')).toBeUndefined();
    const { url } = await bundled.login();
    const cb = new URL(new URL(url).searchParams.get('redirect_uri')!);
    cb.search = new URLSearchParams({ state: new URL(url).searchParams.get('state')!, code: 'relay-code' }).toString();
    expect((await fetch(cb)).status).toBe(200);
    await until(() => bundled.status().signedIn && !bundled.status().pending);
    expect(exchangedUrl).toBe('https://cortico-cloud.sqnori.com/oauth/token');
    expect(sentSecret).toBeNull();

    bundled.importClient(client);
    expect(new GoogleAuth(store).status()).toMatchObject({ clientId: client.installed.client_id, customClient: true });
    bundled.resetClient();
    expect(new GoogleAuth(store).status().customClient).toBe(false);
    expect(store.read('oauth-client.json')).toBeUndefined();
    const override = { installed: { client_id: 'override.apps.googleusercontent.com' } };
    store.write('explicit-client.json', override);
    expect(new GoogleAuth(store, join(dir, 'explicit-client.json')).status().clientId).toBe(override.installed.client_id);
  });

  it('rejects duplicate state/code callback parameters and oversized authorization codes', async () => {
    let tokenRequests = 0;
    const { auth } = fixture(async () => {
      tokenRequests++;
      return json({ access_token: 'a', refresh_token: 'r', expires_in: 3600, scope: OAUTH_SCOPES.join(' ') });
    });
    const grant = new URL((await auth.login()).url);
    const state = grant.searchParams.get('state')!;
    const base = grant.searchParams.get('redirect_uri')!;

    // Duplicate state parameters -> 400 without consuming login
    expect((await fetch(`${base}?state=${encodeURIComponent(state)}&state=extra&code=ok`)).status).toBe(400);
    // Duplicate code parameters -> 400 without consuming login
    expect((await fetch(`${base}?state=${encodeURIComponent(state)}&code=one&code=two`)).status).toBe(400);
    expect(tokenRequests).toBe(0);
    expect(auth.status().pending).toBe(true);

    // Oversized authorization code (> 2048 chars) fails exchange without contacting token endpoint
    const hugeCode = 'x'.repeat(2049);
    expect((await fetch(`${base}?state=${encodeURIComponent(state)}&code=${hugeCode}`)).status).toBe(200);
    await until(() => !auth.status().pending);
    expect(tokenRequests).toBe(0);
    expect(auth.status().signedIn).toBe(false);
    expect(auth.status().error).toBeTruthy();
  });
});
