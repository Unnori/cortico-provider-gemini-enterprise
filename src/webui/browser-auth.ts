export type AuthorizationOpener = (url: string, target: string, features: string) => unknown;

export function googleAuthorizationUrl(value: string): string {
  const url = new URL(value);
  if (url.origin !== 'https://accounts.google.com' || url.pathname !== '/o/oauth2/v2/auth' || url.username || url.password)
    throw new Error('Invalid Google authorization URL');
  return url.href;
}

/** Electron forwards HTTPS links to the system browser and can return null after opening them. */
export function openGoogleAuthorization(value: string, open: AuthorizationOpener): void {
  open(googleAuthorizationUrl(value), '_blank', 'noopener,noreferrer');
}
