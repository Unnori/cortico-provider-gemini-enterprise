import { afterEach, describe, expect, it, vi } from 'vitest';
import { OAUTH_SCOPES } from '../src/oauth.ts';

const modulePath = '../worker/worker.js';
const worker: { fetch(req: Request, env: Record<string, string>): Promise<Response> } = (await import(modulePath)).default;
const host = 'cortico-cloud.sqnori.com';
const env = { GOOGLE_CLIENT_ID: 'fixture', GOOGLE_CLIENT_SECRET: 'fixture-secret' };
const request = (url: string, init?: RequestInit) => worker.fetch(new Request(url, init), env);
afterEach(() => vi.unstubAllGlobals());

describe('Cloud Bridge Worker', () => {
  it('upgrades public pages to the canonical host without reflecting query data', async () => {
    for (const path of ['/', '/privacy', '/terms']) {
      const redirect = await request(`http://example.invalid${path}?private=1`);
      expect(redirect.status).toBe(308);
      expect(redirect.headers.get('location')).toBe(`https://${host}${path}`);
      const page = await request(`https://${host}${path}`);
      expect(page.status).toBe(200);
      expect(page.headers.get('strict-transport-security')).toMatch(/^max-age=\d+$/);
      const html = await page.text();
      expect(html).toContain('href="/privacy"');
      expect(html).not.toMatch(/pre-release|after Google completes|not yet publicly available/i);
      if (path === '/') expect(html).toContain('cortico-provider-gemini-enterprise');
      if (path !== '/terms') for (const scope of OAUTH_SCOPES) expect(html).toContain(`<code>${scope}</code>`);
      if (path === '/privacy') {
        expect(html).toContain('id="data-security"');
        expect(html).toContain('AES-256-GCM');
        expect(html).toContain('Revoke Google access');
        expect(html).toContain('30 minutes of inactivity');
        expect(html).toContain('.ambiguous');
        expect(html).toContain('does not revoke Google access');
        expect(html).not.toContain('resets the project and model');
      }
    }
  });

  it('refuses insecure or query-bearing token requests before reading the body or calling Google', async () => {
    const upstream = vi.fn();
    vi.stubGlobal('fetch', upstream);
    for (const url of [`http://${host}/oauth/token`, `http://${host}/oauth/token/`, `https://${host}/oauth/token?code=unused`]) {
      const req = new Request(url, { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: 'private' }) });
      const res = await worker.fetch(req, env);
      expect(res.status).toBe(url.startsWith('http:') ? 403 : 400);
      expect(req.bodyUsed).toBe(false);
      expect(res.headers.get('location')).toBeNull();
      expect(res.headers.get('cache-control')).toBe('no-store');
    }
    expect(upstream).not.toHaveBeenCalled();
  });

  it('uses a non-redirecting POST and never relays an upstream redirect', async () => {
    const upstream = vi.fn(async () => Response.redirect('https://example.invalid/', 307));
    vi.stubGlobal('fetch', upstream);
    const res = await request(`https://${host}/oauth/token`, { method: 'POST',
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: 'private' }) });
    expect(upstream).toHaveBeenCalledWith('https://oauth2.googleapis.com/token',
      expect.objectContaining({ method: 'POST', redirect: expect.stringMatching(/^(manual|error)$/) }));
    expect(res.status).toBe(502);
    expect(res.headers.get('location')).toBeNull();
    expect(await res.text()).not.toContain('private');
  });

  it('distinguishes upstream timeouts (504) and network failures (502 upstream_unavailable) from redirects', async () => {
    const tokenBody = () => new URLSearchParams({ grant_type: 'refresh_token', refresh_token: 'private-token' });

    const timeoutFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(init?.signal).toBeDefined();
      const err = new Error('timed out');
      err.name = 'TimeoutError';
      throw err;
    });
    vi.stubGlobal('fetch', timeoutFetch);
    const timeoutRes = await request(`https://${host}/oauth/token`, { method: 'POST', body: tokenBody() });
    expect(timeoutRes.status).toBe(504);
    expect(await timeoutRes.json()).toEqual({ error: 'upstream_timeout' });

    const networkFetch = vi.fn(async () => { throw new TypeError('fetch failed'); });
    vi.stubGlobal('fetch', networkFetch);
    const netRes = await request(`https://${host}/oauth/token`, { method: 'POST', body: tokenBody() });
    expect(netRes.status).toBe(502);
    expect(await netRes.json()).toEqual({ error: 'upstream_unavailable' });

    const redirectThrowFetch = vi.fn(async () => { throw new TypeError('unexpected redirect'); });
    vi.stubGlobal('fetch', redirectThrowFetch);
    const redirRes = await request(`https://${host}/oauth/token`, { method: 'POST', body: tokenBody() });
    expect(redirRes.status).toBe(502);
    expect(await redirRes.json()).toEqual({ error: 'unexpected_redirect' });
  });
});
