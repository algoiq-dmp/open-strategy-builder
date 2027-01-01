/**
 * Helpers for post-login redirects. The redirect query parameter is
 * attacker-controllable, so only same-origin relative paths are accepted:
 * a single leading "/", no "//" or "\", no scheme/host, no control chars.
 */

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export function sanitizeRedirectPath(raw: string | null | undefined, fallback = "/dashboard"): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\") || trimmed.includes("\\")) return fallback;
  if (CONTROL_CHARS.test(trimmed)) return fallback;

  try {
    const base = "http://localhost";
    const url = new URL(trimmed, base);
    if (url.origin !== base) return fallback;
    if (!url.pathname.startsWith("/")) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

const PUBLIC_EXACT = new Set(["/", "/login", "/about", "/guidelines"]);
const PUBLIC_PREFIXES = ["/api", "/strategy-factory"];

export function isPublicPath(pathname: string | null | undefined): boolean {
  if (!pathname) return true;
  if (PUBLIC_EXACT.has(pathname)) return true;
  return PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function buildLoginUrl(redirectPath?: string | null): string {
  const safe = sanitizeRedirectPath(redirectPath);
  return `/login?redirect=${encodeURIComponent(safe)}`;
}
