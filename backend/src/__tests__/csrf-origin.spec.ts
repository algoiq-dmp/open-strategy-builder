import 'reflect-metadata';
import { describe, it, expect } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { isAllowedBrowserOrigin, resolveAllowedOrigins } from '../common/auth/origin-allowlist';
import { CsrfGuard } from '../common/guards/csrf.guard';

function contextFor(request: Record<string, any>): any {
  return {
    switchToHttp: () => ({ getRequest: () => request })
  };
}

describe('Origin allowlist (Phase 0 hardening)', () => {
  it('defaults to the two local app origins and no longer trusts private LAN implicitly', () => {
    const env = {} as NodeJS.ProcessEnv;
    expect(resolveAllowedOrigins(env)).toEqual(['http://localhost:8030', 'http://127.0.0.1:8030']);
    expect(isAllowedBrowserOrigin('http://localhost:8030', env)).toBe(true);
    expect(isAllowedBrowserOrigin('http://192.168.180.235:8030', env)).toBe(false);
    expect(isAllowedBrowserOrigin('http://evil.example', env)).toBe(false);
  });

  it('allows private LAN only with explicit CORS_ALLOW_LAN=true or an explicit CORS_ORIGINS entry', () => {
    expect(isAllowedBrowserOrigin('http://192.168.180.235:8030', { CORS_ALLOW_LAN: 'true' } as NodeJS.ProcessEnv)).toBe(true);
    const explicit = { CORS_ORIGINS: 'http://192.168.180.235:8030' } as NodeJS.ProcessEnv;
    expect(resolveAllowedOrigins(explicit)).toEqual(['http://192.168.180.235:8030']);
    expect(isAllowedBrowserOrigin('http://192.168.180.235:8030', explicit)).toBe(true);
    expect(isAllowedBrowserOrigin('http://192.168.180.235:9999', explicit)).toBe(false);
  });
});

describe('CsrfGuard (Phase 0 hardening)', () => {
  const guard = new CsrfGuard();
  const originalEnv = { ...process.env };

  function restoreEnv() {
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) delete process.env[key];
    }
    Object.assign(process.env, originalEnv);
  }

  it('lets safe methods and server-to-server bearer calls without Origin through', () => {
    try {
      expect(guard.canActivate(contextFor({ method: 'GET', headers: {} }))).toBe(true);
      expect(guard.canActivate(contextFor({ method: 'POST', headers: { authorization: 'Bearer token' } }))).toBe(true);
    } finally {
      restoreEnv();
    }
  });

  it('rejects mutations with a disallowed Origin header', () => {
    try {
      expect(() =>
        guard.canActivate(contextFor({ method: 'POST', headers: { origin: 'http://evil.example' }, cookies: {} }))
      ).toThrow(ForbiddenException);
      expect(guard.canActivate(contextFor({ method: 'POST', headers: { origin: 'http://localhost:8030' }, cookies: {} }))).toBe(true);
    } finally {
      restoreEnv();
    }
  });

  it('requires an allowed Origin/Referer for cookie-authenticated mutations', () => {
    try {
      process.env.CORS_ORIGINS = 'http://localhost:8030';
      delete process.env.CORS_ALLOW_LAN;
      expect(() =>
        guard.canActivate(contextFor({ method: 'POST', headers: {}, cookies: { osf_token: 'cookie' } }))
      ).toThrow(ForbiddenException);
      expect(guard.canActivate(contextFor({
        method: 'POST',
        headers: { referer: 'http://localhost:8030/strategies' },
        cookies: { osf_token: 'cookie' }
      }))).toBe(true);
      expect(() =>
        guard.canActivate(contextFor({
          method: 'POST',
          headers: { referer: 'http://evil.example/page' },
          cookies: { osf_token: 'cookie' }
        }))
      ).toThrow(ForbiddenException);
    } finally {
      restoreEnv();
    }
  });
});
