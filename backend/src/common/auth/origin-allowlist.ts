/**
 * Single source of truth for browser origins allowed to call the API with
 * credentials (CORS and CSRF guard must agree).
 */
export const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:8030',
  'http://127.0.0.1:8030',
] as const;

const PRIVATE_LAN_ORIGIN_RE =
  /^https?:\/\/(?:(?:10|127)\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(?::\d+)?$/;

export function resolveAllowedOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const raw = env.CORS_ORIGINS?.trim();
  const defaults = [...DEFAULT_ALLOWED_ORIGINS];
  if (!raw) return defaults;
  const parsed = raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  return parsed.length > 0 ? parsed : defaults;
}

export function isAllowedBrowserOrigin(
  origin: string | undefined | null,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  // Same-origin / curl / server-to-server requests have no Origin header.
  if (!origin) return true;
  if (resolveAllowedOrigins(env).includes(origin)) return true;
  // Phase 0 security: private-LAN origins are no longer implicitly trusted. Operators must list
  // them explicitly in CORS_ORIGINS or opt in with CORS_ALLOW_LAN=true.
  if (env.CORS_ALLOW_LAN === 'true' && PRIVATE_LAN_ORIGIN_RE.test(origin)) return true;
  return false;
}
