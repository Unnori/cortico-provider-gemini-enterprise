import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import type { LLMProviderEntry } from 'cortico/core/types.ts';
import { providersRoot } from 'cortico/paths.ts';
import { PlatformControl } from './control.ts';
import { CredentialVault } from './credential-vault.ts';
import { DraftStore, StateStore } from './state.ts';

const folder = '.gemini-enterprise-oauth';
const saved = new Map<string, { store: StateStore; control: PlatformControl }>();
const drafts = new Map<string, { store: DraftStore; control: PlatformControl; expiry: NodeJS.Timeout }>();
const roots = new Map<string, string>();

function profileOf(entry: LLMProviderEntry): string {
  const profile = entry.options?.oauthProfile;
  if (profile === undefined) return '';
  if (typeof profile !== 'string' || !/^[a-f0-9-]{36}$/.test(profile)) throw new Error('Invalid OAuth profile');
  return profile;
}

function directoryId(path: string): string | undefined {
  const info = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  if (!info) return;
  if (!info.isDirectory()) throw new Error('Invalid Gemini Enterprise state directory');
  return `${info.dev}:${info.ino}:${info.birthtimeNs}`;
}

function savedProfile(dir: string): string | undefined {
  const file = join(dir, 'config.json');
  if (!existsSync(file)) return;
  try {
    const entry = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as LLMProviderEntry;
    return entry?.kind === 'gemini-enterprise' ? profileOf(entry) : undefined;
  } catch {
    return undefined;
  }
}

/** Preserve the UUID basename authenticated by the vault. A shared pre-upgrade profile has no proven owner. */
function migrate(endpoint: string, profile: string, dir: string): void {
  const root = dirname(endpoint);
  const parent = join(root, folder);
  const old = join(parent, profile);
  if (!directoryId(parent) || !directoryId(old) || existsSync(join(old, '.ambiguous'))) return;
  const owners = readdirSync(root, { withFileTypes: true }).filter(item => item.isDirectory()
    && !item.name.startsWith('.transaction-') && !item.name.startsWith('.deleted-') && savedProfile(join(root, item.name)) === profile);
  if (owners.length !== 1 || owners[0].name !== basename(endpoint)) {
    new StateStore(old).write('.ambiguous', true);
    return;
  }
  mkdirSync(dirname(dir), { recursive: true, mode: 0o700 });
  renameSync(old, dir);
}

function preview(root: string, profile: string): PlatformControl {
  const prior = profile && drafts.get(join(root, profile));
  if (prior) {
    prior.expiry.refresh();
    return prior.control;
  }
  const id = randomUUID();
  const key = join(root, id);
  const store = new DraftStore(key);
  const control = new PlatformControl({ stateDir: key }, store, id);
  const expiry = setTimeout(() => {
    drafts.delete(key);
    roots.delete(id);
    control.auth.discardDraft();
    store.current = () => false;
  }, 30 * 60_000).unref();
  drafts.set(key, { store, control, expiry });
  roots.set(id, root);
  return control;
}

/** ProviderHub moves the directory on rename, removes it on delete and creates a fresh one on copy. */
export function endpointControl(stateDir: string, entry: LLMProviderEntry): PlatformControl {
  const endpoint = resolve(stateDir);
  const root = dirname(endpoint);
  const profile = profileOf(entry);
  const identity = directoryId(endpoint);
  if (!identity || savedProfile(endpoint) !== profile) return preview(root, profile);
  // The editor sends 'draft' as the identity of every new connection, even a verbatim copy.
  if (basename(endpoint).toLowerCase() === 'draft')
    throw new Error('请将名为 draft 的连接改名后再使用。Rename the connection named draft before use.');
  roots.set(profile || `endpoint:${basename(endpoint)}`, root);
  const key = `${root}:${identity}:${profile}`;
  const direct = !profile && ['oauth-client.json', 'oauth-tokens.json'].some(file => existsSync(join(endpoint, file)));
  const dir = direct ? endpoint : join(endpoint, folder, profile || 'default');
  const current = () => directoryId(endpoint) === identity && savedProfile(endpoint) === profile;
  const prior = saved.get(key);
  if (prior) {
    prior.store.dir = dir;
    prior.store.current = current;
    return prior.control;
  }
  const pending = profile ? drafts.get(join(root, profile)) : undefined;
  if (!direct) {
    directoryId(dirname(dir));
    if (!directoryId(dir) && !pending && profile) migrate(endpoint, profile, dir);
  }
  if (pending) {
    pending.store.commit(dir, current);
    pending.control.draftProfile = undefined;
    clearTimeout(pending.expiry);
    drafts.delete(join(root, profile));
    saved.set(key, { store: pending.store, control: pending.control });
    return pending.control;
  }
  const store = new StateStore(dir, current);
  const control = new PlatformControl({ stateDir: dir }, store);
  saved.set(key, { store, control });
  return control;
}

/** The synchronous availability hook has no ProviderHost. Require a matching saved configuration. */
export function localStatus(name: string, entry: LLMProviderEntry) {
  const profile = profileOf(entry);
  const root = roots.get(profile || `endpoint:${name}`) ?? providersRoot();
  const dir = resolve(root, name);
  if (dirname(dir) !== root || !directoryId(dir) || savedProfile(dir) !== profile) return;
  return endpointControl(dir, entry).status();
}

/**
 * Releases resources outside `stateDir` (OS keyring password, loopback callback server, in-memory caches)
 * before the host removes the endpoint directory. Never modifies `config.json` or `.env`.
 */
export async function cleanupEndpoint(name: string, entry: LLMProviderEntry, stateDir: string): Promise<void> {
  const endpoint = resolve(stateDir);
  const root = dirname(endpoint);
  let profile = '';
  try { profile = profileOf(entry); } catch { /* Invalid profile string; still clean cached controls. */ }
  let identity: string | undefined;
  try { identity = directoryId(endpoint); } catch { /* Directory already gone or invalid. */ }

  let purgedInMemory = false;
  if (identity) {
    const key = `${root}:${identity}:${profile}`;
    const existing = saved.get(key);
    if (existing) {
      saved.delete(key);
      existing.control.monitoring.clear();
      existing.control.catalog.clear();
      existing.control.auth.purge();
      purgedInMemory = true;
    }
  }
  // Evict any cached control whose store lives inside this endpoint directory.
  for (const [key, item] of [...saved.entries()]) {
    if (item.store.dir === endpoint || item.store.dir.startsWith(`${endpoint}\\`) || item.store.dir.startsWith(`${endpoint}/`)) {
      saved.delete(key);
      item.control.monitoring.clear();
      item.control.catalog.clear();
      item.control.auth.purge();
      purgedInMemory = true;
    }
  }
  // Cold deletion (before endpointControl loaded): still purge keyring entry from this endpoint's own vault dir.
  if (!purgedInMemory && identity) {
    const direct = !profile && ['oauth-client.json', 'oauth-tokens.json'].some(file => existsSync(join(endpoint, file)));
    const vaultDir = direct ? endpoint : join(endpoint, folder, profile || 'default');
    if (existsSync(vaultDir)) {
      new CredentialVault(new StateStore(vaultDir)).purge();
    }
  }
  const rootKey = profile || `endpoint:${name}`;
  if (roots.get(rootKey) === root) roots.delete(rootKey);
}
