import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { GoogleAuth } from '../src/oauth.ts';
import { StateStore } from '../src/state.ts';
import { CLIENT_FILE, TOKENS_FILE, CredentialVault, type KeySource } from '../src/credential-vault.ts';

const dirs: string[] = [];
const tokens = { accessToken: 'old-access', refreshToken: 'old-refresh', email: 'user@fixture.test', expiresAtMs: 0 };
const client = { installed: { client_id: 'desktop.apps.googleusercontent.com', client_secret: 'old-secret' } };
const unavailable = { entry() { throw new Error('locked keyring'); } };
const external = () => ({ ...unavailable, external: randomBytes(32).toString('base64') });
const offline = async () => { throw new Error('Unexpected network'); };
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'geap-vault-'));
  dirs.push(dir);
  return new StateStore(dir);
}
function restore(store: StateStore, source: KeySource, request: typeof fetch = offline) {
  return new GoogleAuth(store, undefined, request, undefined, source);
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { force: true, recursive: true });
});

describe('OAuth credential storage', () => {
  it('migrates both legacy files, reopens, rotates the nonce, and keeps the client key until reset', async () => {
    const store = fixture();
    const entries = new Map<string, string>();
    const system: KeySource = { entry: id => ({
      getPassword: () => entries.get(id) ?? null,
      setPassword: value => { entries.set(id, value); },
      deletePassword: () => entries.delete(id),
    }) };
    store.write(CLIENT_FILE, client);
    store.write(TOKENS_FILE, tokens);
    expect(restore(store, system).status()).toMatchObject({ storage: 'system', signedIn: true, customClient: true });
    expect(entries.size).toBe(1);
    const first = store.read<{ iv: string }>(TOKENS_FILE);
    const saved = JSON.stringify([first, store.read(CLIENT_FILE)]);
    expect(saved).not.toMatch(/old-access|old-refresh|old-secret|fixture\.test/);
    expect(saved).not.toContain([...entries.values()][0]);
    expect(readdirSync(store.dir).sort()).toEqual([CLIENT_FILE, TOKENS_FILE]);
    const auth = restore(store, system, async (_url, init) => {
      expect((init?.body as URLSearchParams).get('client_secret')).toBe(client.installed.client_secret);
      return Response.json({ access_token: 'next', expires_in: 3600 });
    });
    expect(await auth.accessToken()).toBe('next');
    expect(store.read<{ iv: string }>(TOKENS_FILE)?.iv).not.toBe(first?.iv);
    expect(await restore(store, system).accessToken()).toBe('next');
    auth.logout();
    expect(entries.size).toBe(1);
    auth.resetClient();
    expect(entries.size).toBe(0);
    expect(readdirSync(store.dir)).toEqual([]);
  });

  it('never replaces unreadable ciphertext or switches it to a different key source', async () => {
    const store = fixture(), source = external();
    store.write(TOKENS_FILE, tokens);
    expect(restore(store, source).status().storage).toBe('external');
    const original = store.read<{ tag: string }>(TOKENS_FILE)!;
    for (const key of [unavailable, external(), { ...unavailable, external: 'short' }]) {
      const auth = restore(store, key);
      expect(auth.status()).toMatchObject({ storage: 'locked', signedIn: false, configured: false });
      await expect(auth.login()).rejects.toThrow();
      expect(() => auth.resetClient()).toThrow();
      expect(store.read(TOKENS_FILE)).toEqual(original);
    }
    expect(restore(store, source).status().signedIn).toBe(true);
    const other = fixture();
    other.write(TOKENS_FILE, original);
    expect(restore(other, source).status().storage).toBe('locked');
    store.write(TOKENS_FILE, { ...original, tag: randomBytes(16).toString('base64') });
    expect(restore(store, source).status().storage).toBe('locked');
  });

  it('retains a legacy file on storage failure, then completes a partially finished migration', () => {
    const store = fixture(), source = external();
    store.write(CLIENT_FILE, client);
    store.write(TOKENS_FILE, tokens);
    expect(restore(store, unavailable).status().storage).toBe('migration');
    expect(store.read(CLIENT_FILE)).toEqual(client);
    const write = store.write.bind(store);
    const spy = vi.spyOn(store, 'write').mockImplementation((file, item, verify) => {
      if (file === TOKENS_FILE) write(file, item, () => { throw new Error('Simulated failed readback'); });
      else write(file, item, verify);
    });
    expect(restore(store, source).status().storage).toBe('migration');
    spy.mockRestore();
    expect(store.read(TOKENS_FILE)).toEqual(tokens);
    expect(store.read(CLIENT_FILE)).toMatchObject({ backend: 'external' });
    expect(readdirSync(store.dir).sort()).toEqual([CLIENT_FILE, TOKENS_FILE]);
    expect(restore(store, source).status().signedIn).toBe(true);
    expect(store.read(TOKENS_FILE)).toMatchObject({ backend: 'external' });
  });

  it('allows a full memory-only login and refresh without leaving credentials behind', async () => {
    const store = fixture();
    const auth = restore(store, unavailable, async () => Response.json({
      access_token: 'volatile', refresh_token: 'volatile-refresh', expires_in: 3600,
      scope: 'https://www.googleapis.com/auth/cloud-platform',
    }));
    auth.importClient(client);
    expect(auth.status().storage).toBe('memory');
    try {
      const url = new URL((await auth.login()).url);
      const callback = new URL(url.searchParams.get('redirect_uri')!);
      callback.search = new URLSearchParams({ state: url.searchParams.get('state')!, code: 'fixture' }).toString();
      await fetch(callback);
      await vi.waitFor(() => expect(auth.status().signedIn).toBe(true));
      expect(await auth.accessToken(true)).toBe('volatile');
      expect(readdirSync(store.dir)).toEqual([]);
      expect(restore(store, unavailable).status()).toMatchObject({ signedIn: false, customClient: false });
    } finally { auth.stop(); }
  });

  it('purges local files and OS keyring entries even from a cold, unrestored CredentialVault instance', () => {
    const store = fixture();
    const entries = new Map<string, string>();
    const system: KeySource = { entry: id => ({
      getPassword: () => entries.get(id) ?? null,
      setPassword: value => { entries.set(id, value); },
      deletePassword: () => entries.delete(id),
    }) };
    const seeded = new CredentialVault(store, system);
    seeded.save(CLIENT_FILE, client);
    seeded.save(TOKENS_FILE, tokens);
    expect(entries.size).toBe(1);
    expect(readdirSync(store.dir).sort()).toEqual([CLIENT_FILE, TOKENS_FILE]);

    // Cold vault (never called restore()) still reads envelope key IDs and cleans keyring + files.
    const cold = new CredentialVault(store, system);
    cold.purge();
    expect(entries.size).toBe(0);
    expect(readdirSync(store.dir)).toEqual([]);
  });
});
