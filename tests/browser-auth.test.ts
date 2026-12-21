import { describe, expect, it } from 'vitest';
import { googleAuthorizationUrl, openGoogleAuthorization } from '../src/webui/browser-auth.ts';

const authorization = 'https://accounts.google.com/o/oauth2/v2/auth?client_id=fixture.apps.googleusercontent.com&state=fixture-state&code_challenge=fixture-challenge&code_challenge_method=S256&redirect_uri=http%3A%2F%2F127.0.0.1%3A12345%2Foauth%2Fcallback';

describe('Google authorization browser launch', () => {
  it('reaches the system browser when Electron denies blank windows and returns null for external URLs', () => {
    const external: string[] = [];
    const attempted: Array<{ url: string; target: string; features: string }> = [];
    const electronOpen = (url: string, target: string, features: string) => {
      attempted.push({ url, target, features });
      // Coopanion forwards external HTTPS URLs to the system browser and denies the child window.
      if (url.startsWith('https://')) external.push(url);
      return null;
    };

    expect(() => openGoogleAuthorization(authorization, electronOpen)).not.toThrow();
    expect(external).toEqual([authorization]);
    expect(attempted).toHaveLength(1);
    expect(attempted[0]).toMatchObject({ target: '_blank', features: 'noopener,noreferrer' });
    expect(new URL(external[0]).searchParams.get('state')).toBe('fixture-state');
    expect(new URL(external[0]).searchParams.get('code_challenge')).toBe('fixture-challenge');
    expect(new URL(external[0]).searchParams.get('redirect_uri')).toBe('http://127.0.0.1:12345/oauth/callback');
  });

  it('preserves the complete authorization URL for reopening the pending sign-in', () => {
    const opened: string[] = [];
    const open = (url: string) => { opened.push(url); return null; };
    const validated = googleAuthorizationUrl(authorization);
    openGoogleAuthorization(validated, open);
    openGoogleAuthorization(validated, open);
    expect(opened).toEqual([authorization, authorization]);
  });

  it.each([
    'not a URL',
    'about:blank',
    'javascript:alert(1)',
    'http://accounts.google.com/o/oauth2/v2/auth',
    'https://accounts.google.com.evil.test/o/oauth2/v2/auth',
    'https://evil.test/o/oauth2/v2/auth',
    'https://accounts.google.com:444/o/oauth2/v2/auth',
    'https://accounts.google.com/',
    'https://accounts.google.com/o/oauth2/v2/auth/other',
    'https://accounts.google.com/o/oauth2/v2/auth.evil',
    'https://fixture@accounts.google.com/o/oauth2/v2/auth',
    'https://fixture:password@accounts.google.com/o/oauth2/v2/auth',
  ])('rejects an invalid authorization target before opening it: %s', value => {
    const opened: string[] = [];
    expect(() => googleAuthorizationUrl(value)).toThrow();
    expect(() => openGoogleAuthorization(value, url => { opened.push(url); })).toThrow();
    expect(opened).toEqual([]);
  });
});
