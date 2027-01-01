import { createServer, type Server } from 'node:http';
import { randomBytes, createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DraftStore, StateStore } from './state.ts';
import { CLIENT_FILE, TOKENS_FILE, CredentialVault, type KeySource, type StorageMode } from './credential-vault.ts';
import { readLimitedText, parseJsonText, auxiliarySignal } from './http.ts';

export const OAUTH_SCOPES = ['openid', 'https://www.googleapis.com/auth/userinfo.email', 'https://www.googleapis.com/auth/cloud-platform'] as const;
const DEFAULT_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export interface DesktopClient { client_id: string; client_secret?: string; token_uri?: string; }
interface Tokens { accessToken: string; refreshToken: string; expiresAtMs: number; email?: string; client?: string; }
export interface AuthStatus {
  configured: boolean; signedIn: boolean; email?: string; clientId?: string; customClient: boolean;
  pending: boolean; error?: string; storage: StorageMode; session?: string; managedClient: boolean;
}
type Fetch = typeof fetch;
export class GoogleAuthorizationError extends Error {}

function clientBinding(client: DesktopClient): string {
  return createHash('sha256').update(JSON.stringify([client.client_id, client.token_uri ?? DEFAULT_TOKEN_URL])).digest('hex');
}

function permitsEmail(data: Record<string, unknown>): boolean {
  if (data.scope === undefined) return true;
  const scopes = String(data.scope).split(/\s+/);
  return scopes.includes('openid') && (scopes.includes('email') || scopes.includes(OAUTH_SCOPES[1]));
}

function validTokenUri(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !value) throw new Error('Invalid OAuth token URI');
  let parsed: URL;
  try { parsed = new URL(value); } catch { throw new Error('Invalid OAuth token URI'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new Error('OAuth token URI must use HTTPS without embedded credentials');
  }
  return parsed.href;
}

export function desktopClient(raw: unknown): DesktopClient {
  const value = (raw as { installed?: DesktopClient })?.installed;
  if (!value || typeof value.client_id !== 'string' || !/^[\w.-]+\.apps\.googleusercontent\.com$/.test(value.client_id))
    throw new Error('请导入 Google「桌面应用」客户端 JSON。');
  if (value.client_secret !== undefined && typeof value.client_secret !== 'string') throw new Error('Invalid OAuth client secret');
  const tokenUri = validTokenUri(value.token_uri);
  return {
    client_id: value.client_id,
    ...(value.client_secret ? { client_secret: value.client_secret } : {}),
    ...(tokenUri ? { token_uri: tokenUri } : {}),
  };
}

export class GoogleAuth {
  private client?: DesktopClient;
  private customClient = false;
  private tokens?: Tokens;
  private server?: Server;
  private timer?: NodeJS.Timeout;
  private refreshing?: Promise<string>;
  private epoch = 0;
  private lastError?: string;
  private authorizationUrl?: string;
  private readonly vault: CredentialVault;
  private session = randomUUID();
  private revoking = false;
  constructor(private readonly store: StateStore, private readonly clientFile?: string, private readonly request: Fetch = fetch,
    private readonly onAccountChanged?: () => void, source?: KeySource) {
    this.vault = new CredentialVault(store, source);
    const records = this.vault.restore((file, value) => {
      if (file === CLIENT_FILE) { desktopClient(value); return; }
      const t = value as Partial<Tokens> | null;
      if (!t || typeof t.refreshToken !== 'string' || !t.refreshToken || typeof t.accessToken !== 'string'
          || !Number.isFinite(t.expiresAtMs) || (t.email !== undefined && typeof t.email !== 'string'))
        throw new Error('Invalid OAuth credential');
    });
    if (this.vault.mode === 'locked' || this.vault.mode === 'migration') return;
    this.loadClient(records[CLIENT_FILE]);
    const tokens = records[TOKENS_FILE] as Tokens | undefined;
    if (tokens?.client && this.client && tokens.client !== clientBinding(this.client)) {
      this.lastError = 'OAuth 客户端已改变，请恢复原配置或重新登录。';
    } else this.tokens = tokens;
  }
  private loadClient(local?: unknown): void {
    if (this.clientFile) {
      const raw = parseJsonText(readFileSync(this.clientFile, 'utf8'), 'OAuth client');
      this.client = desktopClient(raw);
      this.customClient = true;
      return;
    }
    if (local) {
      this.client = desktopClient(local);
      this.customClient = true;
      return;
    }
    const bundled = parseJsonText(readFileSync(new URL('../resources/desktop-oauth.json', import.meta.url), 'utf8'), 'Bundled OAuth client');
    this.client = desktopClient(bundled);
    this.customClient = false;
  }
  status(): AuthStatus {
    if (!this.store.current()) return { configured: false, signedIn: false, customClient: false,
      pending: false, storage: 'locked', managedClient: Boolean(this.clientFile) };
    return {
      configured: Boolean(this.client),
      signedIn: Boolean(this.tokens?.refreshToken),
      email: this.tokens?.email,
      clientId: this.client?.client_id,
      customClient: this.customClient,
      managedClient: Boolean(this.clientFile),
      storage: this.vault.mode,
      session: this.tokens ? this.session : undefined,
      pending: Boolean(this.server),
      error: this.lastError,
    };
  }
  importClient(raw: unknown): AuthStatus {
    if (this.clientFile) throw new Error('OAuth 客户端由环境配置管理。');
    const client = desktopClient(raw);
    this.logout();
    this.vault.save(CLIENT_FILE, { installed: client });
    this.client = client;
    this.customClient = true;
    return this.status();
  }
  resetClient(): AuthStatus {
    if (this.clientFile) throw new Error('OAuth 客户端由环境配置管理。');
    this.logout();
    this.vault.remove(CLIENT_FILE);
    this.loadClient();
    return this.status();
  }
  stop(): void {
    this.epoch++;
    if (this.timer) clearTimeout(this.timer);
    this.server?.close();
    this.server?.closeAllConnections?.();
    this.server = undefined; this.timer = undefined; this.authorizationUrl = undefined;
  }
  cancelLogin(): AuthStatus {
    this.stop();
    this.lastError = undefined;
    return this.status();
  }
  discardDraft(): void {
    if (!(this.store instanceof DraftStore) || !this.store.unsaved) return;
    this.stop();
    this.tokens = undefined;
    this.client = undefined;
    this.vault.remove(TOKENS_FILE);
    this.vault.remove(CLIENT_FILE);
  }
  purge(): void {
    this.stop();
    this.tokens = undefined;
    this.client = undefined;
    this.refreshing = undefined;
    this.lastError = undefined;
    this.session = randomUUID();
    this.vault.purge();
    this.onAccountChanged?.();
  }
  logout(): AuthStatus {
    if (this.revoking) throw new Error('正在撤销授权。');
    this.stop(); this.tokens = undefined; this.refreshing = undefined; this.lastError = undefined;
    this.session = randomUUID();
    try { this.vault.remove(TOKENS_FILE); }
    finally { this.onAccountChanged?.(); }
    return this.status();
  }
  async revoke(session: string): Promise<void> {
    if (!this.tokens || session !== this.session || this.revoking || this.server)
      throw new Error('登录状态已改变，请刷新后重试。');
    this.revoking = true;
    this.epoch++;
    this.refreshing = undefined;
    try {
      const rep = await this.request('https://oauth2.googleapis.com/revoke', {
        method: 'POST', body: new URLSearchParams({ token: this.tokens.refreshToken }),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, redirect: 'error', signal: auxiliarySignal(),
      });
      if (rep.status !== 200) throw new Error('Revocation not confirmed');
    } catch {
      throw new GoogleAuthorizationError('未能确认 Google 撤权结果。请重试或在 Google 账号中检查授权。');
    } finally { this.revoking = false; }
    this.logout();
  }
  async login(): Promise<{ url: string }> {
    if (this.revoking) throw new Error('正在撤销授权。');
    if (!this.client) throw new Error('请先导入 OAuth 桌面客户端 JSON。');
    if (this.authorizationUrl) return { url: this.authorizationUrl };
    if (this.server) throw new Error('登录窗口正在准备，请稍后重试。');
    this.stop(); this.lastError = undefined;
    const epoch = this.epoch;
    const client = this.client;
    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(48).toString('base64url');
    let redirect = '';
    let consumed = false;
    const server = createServer((req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
      const url = URL.parse(req.url ?? '/', 'http://127.0.0.1');
      if (!url) { res.writeHead(400); res.end('Invalid OAuth callback'); return; }
      const states = url.searchParams.getAll('state');
      const codes = url.searchParams.getAll('code');
      const received = states.length === 1 ? states[0] : '';
      const receivedBytes = Buffer.from(received);
      const matches = states.length === 1 && codes.length <= 1
        && receivedBytes.length === Buffer.byteLength(state) && timingSafeEqual(receivedBytes, Buffer.from(state));
      if (req.method !== 'GET' || url.pathname !== '/oauth/callback' || !matches || consumed) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Invalid OAuth callback'); return;
      }
      consumed = true;
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Google 授权已返回。请关闭此页，在 Provider 面板查看登录结果。');
      const code = codes[0] ?? null;
      void (async () => {
        try {
          if (!code || code.length > 2048 || url.searchParams.has('error')) throw new Error('Google 授权未完成，请重新登录。');
          const data = await this.exchange(client, {
            client_id: client.client_id,
            ...(client.client_secret ? { client_secret: client.client_secret } : {}),
            grant_type: 'authorization_code',
            code,
            redirect_uri: redirect,
            code_verifier: verifier,
          });
          if (epoch !== this.epoch) return;
          if (typeof data.refresh_token !== 'string' || !data.refresh_token) throw new Error('Google 未返回刷新令牌，请重新授权。');
          // Do not carry over any previously signed-in account's email on a fresh sign-in.
          const tokens = this.readTokens(data, data.refresh_token, client);
          // Userinfo is for display only; its failure does not invalidate a Cloud authorization.
          if (permitsEmail(data)) {
            try {
              const rep = await this.request('https://openidconnect.googleapis.com/v1/userinfo', {
                headers: { Authorization: `Bearer ${tokens.accessToken}` }, redirect: 'error', signal: auxiliarySignal() });
              const info = parseJsonText(await readLimitedText(rep, 32_768, 'Google account'), 'Google account') as { email?: unknown };
              if (rep.ok && typeof info.email === 'string') tokens.email = info.email;
            } catch { /* Display falls back to signed-in state without a stale email. */ }
          }
          if (epoch !== this.epoch) return;
          this.vault.save(TOKENS_FILE, tokens); this.tokens = tokens; this.lastError = undefined;
          this.session = randomUUID();
          this.onAccountChanged?.();
        } catch (error) { if (epoch === this.epoch) this.lastError = error instanceof Error ? error.message : 'Google login failed'; }
        finally { if (epoch === this.epoch) this.stop(); }
      })();
    });
    this.server = server;
    try {
      await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    } catch (error) { this.stop(); throw error; }
    const address = server.address();
    if (!address || typeof address === 'string') { this.stop(); throw new Error('Cannot bind OAuth callback'); }
    redirect = `http://127.0.0.1:${address.port}/oauth/callback`;
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({ client_id: client.client_id, redirect_uri: redirect, response_type: 'code',
      scope: OAUTH_SCOPES.join(' '), access_type: 'offline', prompt: 'consent', state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' }).toString();
    this.authorizationUrl = url.href;
    this.timer = setTimeout(() => { this.stop(); this.lastError = '登录等待超时，请重新登录。'; }, 5 * 60_000);
    this.timer.unref(); server.unref();
    return { url: url.href };
  }
  private async exchange(client: DesktopClient, body: Record<string, string>): Promise<Record<string, unknown>> {
    const tokenUrl = client.token_uri ?? DEFAULT_TOKEN_URL;
    let rep: Response, text: string;
    try {
      rep = await this.request(tokenUrl, { method: 'POST', body: new URLSearchParams(body),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, redirect: 'error', signal: auxiliarySignal() });
      text = await readLimitedText(rep, 65_536, 'Google OAuth');
    } catch { throw new Error('Google OAuth 请求失败，请检查网络或稍后重试。'); }
    if (!rep.ok) {
      let code = ''; try { code = String((JSON.parse(text) as { error?: unknown }).error ?? ''); } catch { /* Do not reflect token payloads. */ }
      if (body.grant_type === 'refresh_token' && code === 'invalid_grant' && (rep.status === 400 || rep.status === 401))
        throw new InvalidRefreshGrant('Google OAuth invalid_grant，请重新登录。');
      const known = ['invalid_grant', 'invalid_client', 'unauthorized_client', 'invalid_scope', 'invalid_request', 'access_denied'];
      const message = `Google OAuth HTTP ${rep.status}${known.includes(code) ? ` (${code})` : ''}，请检查授权配置或重新登录。`;
      if (code === 'invalid_grant' || rep.status === 401) throw new GoogleAuthorizationError(message);
      throw new Error(message);
    }
    return parseJsonText(text, 'Google OAuth') as Record<string, unknown>;
  }
  private readTokens(data: Record<string, unknown>, refreshToken: string, client: DesktopClient, fallbackEmail?: string): Tokens {
    if (typeof data.access_token !== 'string' || !data.access_token || typeof data.expires_in !== 'number' || data.expires_in <= 0)
      throw new Error('Invalid Google OAuth token response');
    if (data.scope !== undefined && (typeof data.scope !== 'string' || !data.scope.split(/\s+/).includes(OAUTH_SCOPES[2])))
      throw new GoogleAuthorizationError('缺少 Google Cloud 授权，请重新登录并允许 Cloud 权限。');
    return { accessToken: data.access_token, refreshToken, client: clientBinding(client),
      expiresAtMs: Date.now() + data.expires_in * 1000, ...(fallbackEmail && permitsEmail(data) ? { email: fallbackEmail } : {}) };
  }
  async accessToken(force = false): Promise<string> {
    if (!this.store.current()) throw new GoogleAuthorizationError('连接已删除或更改，请重新打开。');
    if (this.revoking) throw new GoogleAuthorizationError('正在撤销授权。');
    if (this.refreshing) return this.refreshing;
    if (!this.tokens?.refreshToken || !this.client) throw new Error('请先在「GCP 云桥」面板登录 Google。');
    if (!force && this.tokens.expiresAtMs > Date.now() + 60_000) return this.tokens.accessToken;
    const epoch = this.epoch;
    const old = this.tokens;
    const client = this.client;
    const task = (async () => {
      const data = await this.exchange(client, {
        client_id: client.client_id,
        ...(client.client_secret ? { client_secret: client.client_secret } : {}),
        grant_type: 'refresh_token',
        refresh_token: old.refreshToken,
      });
      if (epoch !== this.epoch || old !== this.tokens) throw new Error('Google 登录状态已改变，请重试。');
      const tokens = this.readTokens(data, typeof data.refresh_token === 'string' && data.refresh_token ? data.refresh_token : old.refreshToken, client, old.email);
      this.vault.save(TOKENS_FILE, tokens); this.tokens = tokens; this.lastError = undefined;
      return tokens.accessToken;
    })();
    this.refreshing = task;
    try { return await task; }
    catch (error) {
      if (error instanceof InvalidRefreshGrant && epoch === this.epoch && this.tokens === old) {
        this.logout();
        this.lastError = 'Google 授权已过期或被撤销，请重新登录。';
      }
      throw error;
    } finally { if (this.refreshing === task) this.refreshing = undefined; }
  }
}

class InvalidRefreshGrant extends GoogleAuthorizationError {}
