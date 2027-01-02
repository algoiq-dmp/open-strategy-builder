import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { isAllowedBrowserOrigin } from '../auth/origin-allowlist';

/**
 * Minimal CSRF protection for cookie-authenticated browsers:
 * state-changing requests that carry an Origin/Referer must come from an allowed origin.
 * Non-browser clients (no Origin header) are unaffected.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const method = (request.method || 'GET').toUpperCase();
    if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return true;

    const origin: string | undefined = request.headers.origin;
    const referer: string | undefined = request.headers.referer;
    const hasCookieAuth = Boolean(request.cookies?.osf_token || request.cookies?.osf_refresh);
    const hasBearer = typeof request.headers.authorization === 'string' &&
      request.headers.authorization.toLowerCase().startsWith('bearer ');

    if (origin) {
      if (isAllowedBrowserOrigin(origin)) return true;
      throw new ForbiddenException('Origin not allowed');
    }

    // Cookie-authenticated browser mutations must carry a verifiable allowed Origin/Referer.
    // Server-to-server callers (HMAC/Bearer API clients with no cookies) remain unaffected.
    if (hasCookieAuth && !hasBearer) {
      if (referer) {
        try {
          const refererOrigin = new URL(referer).origin;
          if (isAllowedBrowserOrigin(refererOrigin)) return true;
        } catch {
          // fall through to rejection
        }
      }
      throw new ForbiddenException('Origin or Referer required for cookie-authenticated mutations');
    }
    return true;
  }
}
