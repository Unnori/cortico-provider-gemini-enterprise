import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { basename } from 'node:path';
import type { StateStore } from './state.ts';

export const CLIENT_FILE = 'oauth-client.json';
export const TOKENS_FILE = 'oauth-tokens.json';
const files = [CLIENT_FILE, TOKENS_FILE] as const;
type FileName = typeof files[number];
type Backend = 'system' | 'external';
export type StorageMode = Backend | 'memory' | 'locked' | 'migration' | 'uninitialized';
type Envelope = { version: 1; backend: Backend; id: string; iv: string; tag: string; data: string };
type Entry = { getPassword(): string | null; setPassword(value: string): void; deletePassword(): boolean };
export interface KeySource {
  external?: string;
  entry(id: string): Entry;
}

function systemEntry(id: string): Entry {
  if (!['win32', 'darwin', 'linux'].includes(process.platform)) throw new Error('No credential store');
  // Optional native module: missing binaries must not prevent the provider from loading.
  const { Entry } = createRequire(import.meta.url)('@napi-rs/keyring') as typeof import('@napi-rs/keyring');
  return new Entry('Cortico Cloud Bridge', id, { linux: { store: 'secret-service' } });
}

function decode(value: unknown, length?: number): Buffer {
  if (typeof value === 'string' && value.length) {
    const bytes = Buffer.from(value, 'base64');
    if (bytes.toString('base64') === value && (length === undefined || bytes.length === length)) return bytes;
  }
  throw new Error('Invalid OAuth credential encoding');
}

function envelope(raw: unknown): Envelope {
  const item = raw as Partial<Envelope> | null;
  if (item?.version !== 1 || (item.backend !== 'system' && item.backend !== 'external')
      || typeof item.id !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(item.id))
    throw new Error('Invalid OAuth credential format');
  return item as Envelope;
}

/** A profile shares one random key reference. Never provision a new key for existing ciphertext. */
export class CredentialVault {
  private key?: Buffer;
  private id = '';
  private entry?: Entry;
  private readonly present = new Set<FileName>();
  mode: StorageMode = 'uninitialized';
  constructor(private readonly store: StateStore, private readonly source: KeySource = {
    external: process.env.CORTICO_GEMINI_ENTERPRISE_OAUTH_KEY,
    entry: systemEntry,
  }) {}

  private unlock(item?: Envelope): void {
    const backend = item?.backend ?? (this.source.external !== undefined ? 'external' : 'system');
    this.id = item?.id ?? randomUUID();
    if (backend === 'external') {
      this.key = Buffer.from(hkdfSync('sha256', decode(this.source.external, 32), this.id, 'Cortico Cloud Bridge v1', 32));
    } else {
      const entry = this.source.entry(this.id);
      let value = entry.getPassword();
      if (!item) {
        if (value !== null) throw new Error('Unexpected credential entry');
        const generated = randomBytes(32).toString('base64');
        entry.setPassword(generated);
        value = entry.getPassword();
        if (value !== generated) throw new Error('Credential store verification failed');
      }
      this.key = decode(value, 32);
      this.entry = entry;
    }
    this.mode = backend;
  }

  private aad(file: FileName): Buffer {
    return Buffer.from(JSON.stringify(['gemini-enterprise', 1, this.mode, this.id, basename(this.store.dir), file]));
  }

  private open(file: FileName, raw: unknown): string {
    const item = envelope(raw);
    if (!this.key || item.id !== this.id || item.backend !== this.mode) throw new Error('Mismatched credential key');
    const cipher = createDecipheriv('aes-256-gcm', this.key, decode(item.iv, 12), { authTagLength: 16 });
    cipher.setAAD(this.aad(file));
    cipher.setAuthTag(decode(item.tag, 16));
    return Buffer.concat([cipher.update(decode(item.data)), cipher.final()]).toString('utf8');
  }

  restore(validate: (file: FileName, value: unknown) => void): Partial<Record<FileName, unknown>> {
    const result: Partial<Record<FileName, unknown>> = {};
    const legacy: FileName[] = [];
    try {
      for (const file of files) {
        const raw = this.store.read<Record<string, unknown>>(file);
        if (raw === undefined) continue;
        this.present.add(file);
        if (raw && !('version' in raw) && (file === CLIENT_FILE ? 'installed' in raw : 'refreshToken' in raw)) {
          result[file] = raw;
          legacy.push(file);
        } else {
          if (!this.key) this.unlock(envelope(raw));
          result[file] = JSON.parse(this.open(file, raw));
        }
        validate(file, result[file]);
      }
      // Authenticate and validate both files before replacing either one.
      for (const file of legacy) this.save(file, result[file]);
      return result;
    } catch {
      this.mode = legacy.length ? 'migration' : 'locked';
      return {};
    }
  }

  save(file: FileName, value: unknown): void {
    if (this.mode === 'uninitialized') {
      try { this.unlock(); }
      catch {
        if (this.present.size || this.source.external !== undefined) throw new Error('OAuth 加密密钥不可用，请检查配置。');
        this.mode = 'memory';
      }
    }
    if (this.mode === 'memory') return;
    if (!this.key || (this.mode !== 'external' && this.mode !== 'system')) throw new Error('OAuth 凭据已锁定。');
    const text = JSON.stringify(value);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    cipher.setAAD(this.aad(file));
    const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    const item: Envelope = { version: 1, backend: this.mode, id: this.id,
      iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') };
    try {
      this.store.write(file, item, stored => {
        if (this.open(file, stored) !== text) throw new Error('Verification failed');
      });
      this.present.add(file);
    } catch { throw new Error('无法安全保存 OAuth 凭据，请检查本机存储。'); }
  }

  remove(file: FileName): void {
    if (this.mode === 'locked' || this.mode === 'migration') throw new Error('OAuth 凭据已锁定。');
    try { this.store.remove(file); }
    catch { throw new Error('无法删除本机 OAuth 凭据，请检查目录权限。'); }
    this.present.delete(file);
    if (this.present.size || !this.key) return;
    this.key.fill(0);
    this.key = undefined;
    this.mode = 'uninitialized';
    // The key alone cannot restore a removed credential. Never delete a different key on failure.
    const entry = this.entry;
    this.entry = undefined;
    try { entry?.deletePassword(); }
    catch { /* The OS may retain an orphaned random key. */ }
  }

  /** Removes local credential files and releases any associated OS keyring entry on endpoint deletion. */
  purge(): void {
    const keyIds = new Set<string>();
    for (const file of files) {
      try {
        const raw = this.store.read<unknown>(file);
        if (raw !== undefined) {
          const item = envelope(raw);
          if (item.backend === 'system') keyIds.add(item.id);
        }
      } catch { /* Ignore unreadable or legacy files when inspecting key ids. */ }
      try { this.store.remove(file); }
      catch { /* Endpoint directory is about to be removed by the host. */ }
    }
    this.present.clear();
    if (this.key) {
      this.key.fill(0);
      this.key = undefined;
    }
    this.mode = 'uninitialized';
    const loadedEntry = this.entry;
    this.entry = undefined;
    if (loadedEntry) {
      keyIds.delete(this.id);
      try { loadedEntry.deletePassword(); }
      catch { /* Ignore keyring errors during cleanup. */ }
    }
    for (const id of keyIds) {
      try { this.source.entry(id).deletePassword(); }
      catch { /* Ignore keyring errors during cleanup. */ }
    }
  }
}
