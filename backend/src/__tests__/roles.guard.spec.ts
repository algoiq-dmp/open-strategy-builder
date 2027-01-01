import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RolesGuard } from '../common/guards/roles.guard';
import { Reflector } from '@nestjs/core';
import { UnauthorizedException, ForbiddenException } from '@nestjs/common';

describe('RolesGuard', () => {
  let guard: RolesGuard;
  let reflector: Reflector;

  const makeContext = (user: any) => {
    const request = { user };
    const context = {
      getHandler: vi.fn(),
      switchToHttp: () => ({ getRequest: () => request }),
    };
    return context as any;
  };

  beforeEach(() => {
    reflector = { get: vi.fn() } as any;
    guard = new RolesGuard(reflector);
  });

  it('should allow access when no roles are required', () => {
    (reflector.get as any).mockReturnValue(null);
    const ctx = makeContext(null);
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('should allow access when roles list is empty', () => {
    (reflector.get as any).mockReturnValue([]);
    const ctx = makeContext(null);
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('should throw UnauthorizedException when user is not authenticated', () => {
    (reflector.get as any).mockReturnValue(['admin']);
    const ctx = makeContext(null);
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });

  it('should throw ForbiddenException for unknown role', () => {
    (reflector.get as any).mockReturnValue(['admin']);
    const ctx = makeContext({ role: 'superadmin' });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('should throw ForbiddenException for insufficient role', () => {
    (reflector.get as any).mockReturnValue(['admin']);
    const ctx = makeContext({ role: 'trader' });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('should allow access when user has higher role than minimum required', () => {
    (reflector.get as any).mockReturnValue(['trader', 'analyst']);
    const ctx = makeContext({ role: 'admin' });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('should allow access when user has exact role required', () => {
    (reflector.get as any).mockReturnValue(['admin']);
    const ctx = makeContext({ role: 'admin' });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('should allow when any of multiple roles match', () => {
    (reflector.get as any).mockReturnValue(['admin', 'trader']);
    const ctx = makeContext({ role: 'trader' });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('enforces the full role hierarchy matrix (viewer < analyst < trader < risk_approver < admin)', () => {
    const roles = ['viewer', 'analyst', 'trader', 'risk_approver', 'admin'];
    const hierarchy = ['viewer', 'analyst', 'trader', 'risk_approver', 'admin'];
    for (const required of roles) {
      for (const have of roles) {
        (reflector.get as any).mockReturnValue([required]);
        const ctx = makeContext({ role: have });
        const shouldAllow = hierarchy.indexOf(have) >= hierarchy.indexOf(required);
        if (shouldAllow) {
          expect(guard.canActivate(ctx), `${have} should satisfy ${required}`).toBe(true);
        } else {
          expect(() => guard.canActivate(ctx), `${have} should NOT satisfy ${required}`).toThrow(ForbiddenException);
        }
      }
    }
    // risk_approver does not gain admin-only endpoints.
    (reflector.get as any).mockReturnValue(['admin']);
    expect(() => guard.canActivate(makeContext({ role: 'risk_approver' }))).toThrow(ForbiddenException);
    // admin satisfies risk_approver endpoints; trader does not.
    (reflector.get as any).mockReturnValue(['risk_approver']);
    expect(guard.canActivate(makeContext({ role: 'admin' }))).toBe(true);
    expect(() => guard.canActivate(makeContext({ role: 'trader' }))).toThrow(ForbiddenException);
  });

  it('should throw ForbiddenException with helpful message', () => {
    (reflector.get as any).mockReturnValue(['admin']);
    const ctx = makeContext({ role: 'viewer' });
    try {
      guard.canActivate(ctx);
      expect.fail('Should have thrown');
    } catch (e: any) {
      expect(e.message).toContain('Insufficient role');
      expect(e.message).toContain('admin');
      expect(e.message).toContain('viewer');
    }
  });
});
