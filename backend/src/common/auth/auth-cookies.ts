import { Response } from 'express';

export const ACCESS_COOKIE = 'osf_token';
export const REFRESH_COOKIE = 'osf_refresh';

/**
 * Secure cookies are required over HTTPS but break plain-HTTP LAN access.
 * Decide per request (direct TLS, a forwarding proxy, or an explicit override).
 */
export function isSecureRequest(req: any): boolean {
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (req?.secure) return true;
  const proto = String(req?.headers?.['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return proto === 'https';
}

const baseOptions = (secure: boolean) => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure,
  path: '/',
});

export function setAuthCookies(
  res: Response,
  token: string,
  refreshToken: string,
  refreshExpiresAt: string,
  secure = false,
): void {
  const accessMaxAge = 7 * 24 * 60 * 60 * 1000;
  const refreshMaxAge = Math.max(new Date(refreshExpiresAt).getTime() - Date.now(), 0);
  res.cookie(ACCESS_COOKIE, token, { ...baseOptions(secure), maxAge: accessMaxAge });
  res.cookie(REFRESH_COOKIE, refreshToken, { ...baseOptions(secure), maxAge: refreshMaxAge });
}

export function clearAuthCookies(res: Response, secure = false): void {
  res.clearCookie(ACCESS_COOKIE, baseOptions(secure));
  res.clearCookie(REFRESH_COOKIE, baseOptions(secure));
}

export function parseCookies(header?: string): Record<string, string> {
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(value);
    } catch {
      // Malformed percent-encoding must never crash request handling.
      out[key] = value;
    }
  }
  return out;
}
