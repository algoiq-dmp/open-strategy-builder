import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaClient } from '@prisma/client';

const TEST_DB = process.env.TEST_DATABASE_URL;
const suite = TEST_DB ? describe : describe.skip;

// Must be set before AppModule is imported dynamically.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'integration-test-secret';
if (TEST_DB) process.env.DATABASE_URL = TEST_DB;
process.env.ALLOW_REGISTRATION = 'false';
process.env.COOKIE_SECURE = 'false';
process.env.CORS_ORIGINS = 'http://localhost:8030,http://127.0.0.1:8030';

const PASSWORD = 'Test1234';
const ROLE_PERMISSIONS: Record<string, string[]> = {
  admin: ['strategies:read', 'strategies:write', 'users:read', 'users:write', 'roles:read', 'roles:write'],
  trader: ['strategies:read', 'strategies:write'],
  analyst: ['strategies:read'],
  viewer: ['strategies:read'],
};

suite('API integration (auth, RBAC, lifecycle, CSRF)', () => {
  let app: any;
  let base = '';
  let prisma: PrismaClient;
  const tokens: Record<string, string> = {};

  const login = async (loginId: string) => {
    const res = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ loginId, password: PASSWORD }),
    });
    const body = await res.json();
    const setCookies: string[] = (res.headers as any).getSetCookie?.() || [];
    // Node 18 fallback: get('set-cookie') may return one combined header.
    const raw = setCookies.length > 0 ? setCookies.join(';') : res.headers.get('set-cookie') || '';
    const cookie = ['osf_token', 'osf_refresh']
      .map((name) => {
        const match = raw.match(new RegExp(`(?:^|[;,])\\s*${name}=([^;]+)`));
        return match ? `${name}=${match[1]}` : null;
      })
      .filter(Boolean)
      .join('; ');
    return { status: res.status, body, cookie, setCookies };
  };

  const call = (path: string, options: RequestInit = {}, cookie?: string) =>
    fetch(base + path, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        // Cookie-authenticated mutations require an allowed Origin/Referer
        // (CsrfGuard). Tests act as the local Strategy Factory browser origin;
        // the CSRF rejection test overrides this with an evil origin.
        Origin: 'http://localhost:8030',
        ...(cookie ? { cookie } : {}),
        ...(options.headers as Record<string, string>),
      },
    });

  beforeAll(async () => {
    if (!TEST_DB) return;
    prisma = new PrismaClient({ datasources: { db: { url: TEST_DB } } });

    for (const [name, permissions] of Object.entries(ROLE_PERMISSIONS)) {
      await prisma.role.upsert({
        where: { name },
        update: { permissions },
        create: { name, displayName: name, permissions, level: name === 'admin' ? 100 : 10, isSystem: true },
      });
    }

    const hash = await bcrypt.hash(PASSWORD, 10);
    for (const [email, role] of [
      ['admin@it.test', 'admin'],
      ['trader@it.test', 'trader'],
      ['viewer@it.test', 'viewer'],
      ['logout@it.test', 'admin'],
    ] as const) {
      await prisma.user.upsert({
        where: { email },
        update: { password: hash, role, isActive: true, tokenVersion: 0 },
        create: { email, name: email, password: hash, role, desk: 'IT' },
      });
    }

    const { AppModule } = await import('../app.module');
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    const { parseCookies } = await import('../common/auth/auth-cookies');
    app.use((req: any, _res: any, next: () => void) => {
      req.cookies = parseCookies(req.headers?.cookie);
      next();
    });
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address();
    base = `http://127.0.0.1:${typeof address === 'object' ? address.port : 0}`;

    for (const [key, email] of [
      ['admin', 'admin@it.test'],
      ['trader', 'trader@it.test'],
      ['viewer', 'viewer@it.test'],
    ] as const) {
      const result = await login(email);
      expect(result.status).toBe(201);
      tokens[key] = result.cookie;
    }
  }, 300000);

  afterAll(async () => {
    if (!TEST_DB) return;
    await prisma.strategy.deleteMany({ where: { name: { startsWith: 'IT ' } } }).catch(() => {});
    await prisma.user.deleteMany({ where: { email: { endsWith: '@it.test' } } }).catch(() => {});
    await prisma.$disconnect();
    if (app) await app.close();
  });

  it('health endpoint is public', async () => {
    const res = await call('/api/health');
    expect(res.status).toBe(200);
  });

  it('login sets HttpOnly cookies and returns an admin profile', async () => {
    const result = await login('admin@it.test');
    expect(result.status).toBe(201);
    expect(result.body.user.role).toBe('admin');
    expect(result.cookie).toContain('osf_token=');
    expect(result.cookie).toContain('osf_refresh=');
    if (result.setCookies.length > 0) {
      const joined = result.setCookies.join(';').toLowerCase();
      expect(joined).toContain('httponly');
      expect(joined).toContain('samesite=lax');
    }

    const profile = await call('/api/auth/profile', {}, result.cookie);
    expect(profile.status).toBe(200);
    const body = await profile.json();
    expect(body.email).toBe('admin@it.test');
  });

  it('RBAC: viewer cannot list users, admin can', async () => {
    const viewer = await call('/api/users', {}, tokens.viewer);
    expect(viewer.status).toBe(403);
    const admin = await call('/api/users', {}, tokens.admin);
    expect(admin.status).toBe(200);
  });

  it('CSRF: a state-changing request from an unknown origin is rejected', async () => {
    const res = await call(
      '/api/strategies',
      {
        method: 'POST',
        headers: { Origin: 'http://evil.example' },
        body: JSON.stringify({ name: 'IT CSRF', family: 'CUSTOM' }),
      },
      tokens.admin,
    );
    expect(res.status).toBe(403);
  });

  it('strategy lifecycle: create with legs, ownership, list, delete', async () => {
    const create = await call(
      '/api/strategies',
      {
        method: 'POST',
        body: JSON.stringify({
          name: 'IT Lifecycle Strategy',
          description: 'integration test',
          family: 'CUSTOM',
          legs: [{ action: 'BUY', side: 'CE', strikeMethod: 'ATM', strikeDistance: 0, expiry: 'WEEKLY', quantity: 1, lotRatio: 1 }],
        }),
      },
      tokens.admin,
    );
    expect(create.status).toBe(201);
    const created = await create.json();
    expect(created.legs?.[0]?.legNumber).toBe(1);

    const list = await call('/api/strategies', {}, tokens.admin);
    expect(list.status).toBe(200);
    const items = await list.json();
    expect(items.some((s: any) => s.id === created.id)).toBe(true);

    const traderStatus = await call(
      `/api/strategies/${created.id}/status`,
      { method: 'PATCH', body: JSON.stringify({ status: 'DISABLED' }) },
      tokens.trader,
    );
    expect(traderStatus.status).toBe(403);

    const del = await call(`/api/strategies/${created.id}`, { method: 'DELETE' }, tokens.admin);
    expect(del.status).toBe(200);

    const after = await call(`/api/strategies/${created.id}`, {}, tokens.admin);
    expect(after.status).toBe(404);
  });

  it('logout revokes the session', async () => {
    const result = await login('logout@it.test');
    expect(result.status).toBe(201);
    const before = await call('/api/auth/profile', {}, result.cookie);
    expect(before.status).toBe(200);

    const logout = await call('/api/auth/logout', { method: 'POST', body: '{}' }, result.cookie);
    expect(logout.status).toBe(201);

    const after = await call('/api/auth/profile', {}, result.cookie);
    expect(after.status).toBe(401);
  });

  it('public registration is disabled', async () => {
    const res = await call('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email: 'new-user@it.test', name: 'New', password: 'Test1234' }),
    });
    expect(res.status).toBe(403);
  });
});
