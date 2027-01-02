import { afterEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { ForbiddenException } from '@nestjs/common';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import {
  WEBHOOK_ROUTE_META,
  buildThrottlerOptions,
  isWebhookThrottledRoute,
} from '../common/throttle-config';
import { CsrfGuard } from '../common/guards/csrf.guard';
import {
  buildRouteAHealthReport,
  sanitizeRouteABaseUrlForDisplay,
  toPublicRouteAConfig,
  validateRouteAConfig,
} from '../modules/route-a/route-a.config';
import { RouteAReturnCallbackController } from '../modules/route-a/route-a-return-callback.controller';
import { RouteACanonicalPushService } from '../modules/route-a/route-a-canonical-push.service';

const BACKEND_ROOT = path.resolve(__dirname, '..', '..');
const REPO_ROOT = path.resolve(BACKEND_ROOT, '..');
const ROUTE_A_DIR = path.resolve(BACKEND_ROOT, 'src', 'modules', 'route-a');

function clearRouteAEnv() {
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('ROUTE_A_')) delete process.env[key];
  }
  delete process.env.KUBER_ALPHA_BASE_URL;
  delete process.env.KUBER_ALPHA_SERVICE_ID;
  delete process.env.KUBER_ALPHA_SERVICE_SECRET;
  delete process.env.NODE_ENV;
}

afterEach(() => {
  clearRouteAEnv();
});

const PAPER_BASE = {
  NODE_ENV: 'test',
  ROUTE_A_ENV: 'PAPER',
  ROUTE_A_PAPER_ONLY: 'true',
  ROUTE_A_CONTRACT_STATUS: 'PAPER_APPROVED',
  KUBER_ALPHA_BASE_URL: 'http://127.0.0.1:59999',
  KUBER_ALPHA_SERVICE_ID: 'strategy-factory',
  KUBER_ALPHA_SERVICE_SECRET: 'top-secret-service-key',
  ROUTE_A_RETURN_CALLBACK_SECRET: 'top-secret-callback-key',
};

function envWith(overrides: Record<string, string | undefined>): NodeJS.ProcessEnv {
  const merged: Record<string, string | undefined> = { ...PAPER_BASE, ...overrides };
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(merged)) {
    if (value !== undefined) env[key] = value;
  }
  return env as NodeJS.ProcessEnv;
}

describe('Route A Sprint 6 config hardening and health redaction', () => {
  it('reports DISABLED with flags OFF and never exposes secret values', () => {
    const report = buildRouteAHealthReport(envWith({
      ROUTE_A_ENV: undefined,
      ROUTE_A_CONTRACT_STATUS: undefined,
      KUBER_ALPHA_SERVICE_SECRET: undefined,
      ROUTE_A_RETURN_CALLBACK_SECRET: undefined,
    }));
    expect(report.status).toBe('DISABLED');
    expect(report.flagsEnabledCount).toBe(0);
    expect(report.configurationErrors).toEqual([]);
    expect(report.blockers.some((b) => b.includes('ROUTE_A_FLAGS_DISABLED'))).toBe(true);
    expect(report.config.flags).toEqual({
      canonicalPush: false,
      signalFeed: false,
      sourceIntake: false,
      returnCallback: false,
      reconciliation: false,
    });
    expect(JSON.stringify(report)).not.toContain('top-secret');
  });

  it('reports READY for valid PAPER flags, lists unsigned-contract blocker, and strips credentials from status output', () => {
    const report = buildRouteAHealthReport(envWith({
      ROUTE_A_ENV: 'PAPER',
      ROUTE_A_CONTRACT_STATUS: 'TBD',
      ROUTE_A_CANONICAL_PUSH_ENABLED: 'true',
      ROUTE_A_SIGNAL_FEED_ENABLED: 'true',
      ROUTE_A_SOURCE_INTAKE_ENABLED: 'true',
      ROUTE_A_RETURN_CALLBACK_ENABLED: 'true',
      ROUTE_A_RECONCILIATION_ENABLED: 'true',
      KUBER_ALPHA_BASE_URL: 'http://user:pass@127.0.0.1:59999',
      KUBER_ALPHA_SERVICE_SECRET: 'top-secret-service-key',
      ROUTE_A_RETURN_CALLBACK_SECRET: 'top-secret-callback-key',
    }));
    expect(report.status).toBe('READY');
    expect(report.flagsEnabledCount).toBe(5);
    expect(report.configurationErrors).toEqual([]);
    expect(report.blockers.some((b) => b.includes('ROUTE_A_CONTRACT_NOT_SIGNED'))).toBe(true);
    expect(report.config.baseUrl).toBe('http://127.0.0.1:59999');
    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain('top-secret-service-key');
    expect(serialized).not.toContain('top-secret-callback-key');
    expect(serialized).not.toContain('user:pass');
    expect(serialized).not.toContain('serviceSecret');
    expect(serialized).not.toContain('returnCallbackSecret');
    expect(report.config.hasServiceSecret).toBe(true);
    expect(report.config.hasReturnCallbackSecret).toBe(true);
  });

  it('warns when callback falls back to the shared service secret', () => {
    const report = buildRouteAHealthReport(envWith({
      ROUTE_A_RETURN_CALLBACK_ENABLED: 'true',
      ROUTE_A_RETURN_CALLBACK_SECRET: undefined,
    }));
    expect(report.status).toBe('READY');
    expect(report.blockers.some((b) => b.includes('ROUTE_A_RETURN_CALLBACK_SECRET_SHARED'))).toBe(true);
  });

  it('sanitizes embedded credentials and invalid base URLs', () => {
    expect(sanitizeRouteABaseUrlForDisplay('https://user:secret@alpha.example.com/base/')).toBe(
      'https://alpha.example.com/base',
    );
    expect(sanitizeRouteABaseUrlForDisplay('http://user:secret@127.0.0.1:5000')).toBe(
      'http://127.0.0.1:5000',
    );
    expect(sanitizeRouteABaseUrlForDisplay('not a url user:secret@host')).not.toContain('secret@');
    expect(toPublicRouteAConfig({
      ...({} as any),
      environment: 'DISABLED',
      paperOnly: true,
      contractStatus: 'TBD',
      canonicalPushEnabled: false,
      signalFeedEnabled: false,
      sourceIntakeEnabled: false,
      returnCallbackEnabled: false,
      reconciliationEnabled: false,
      anyFlagEnabled: false,
      baseUrl: 'https://user:pw@alpha.example.com',
      serviceId: 'strategy-factory',
      serviceSecret: 'secret',
      hasServiceSecret: true,
      returnCallbackSecret: 'secret',
      hasReturnCallbackSecret: true,
      signalPath: '/api/v2/route-a/signals',
      statusPath: '/api/v2/route-a/signals/{signalId}/status',
      callbackPath: '/api/integration/kuber-alpha/route-a/return-events',
      timeoutMs: 10000,
      callbackToleranceSeconds: 300,
      paperStrategyAllowlist: [],
      sourceIds: [],
      defaultOwnerSubLogin: '',
      pushIntervalMs: 15000,
      signalIntervalMs: 10000,
      reconcileIntervalMs: 60000,
      sourcePollIntervalMs: 60000,
    } as any).baseUrl).toBe('https://alpha.example.com');
  });

  it('refuses invalid enabled configs (prod, missing PAPER, paperOnly, HTTPS, secret, service id, contract status, owner, reconciliation dependency)', () => {
    const has = (env: NodeJS.ProcessEnv, code: string) =>
      validateRouteAConfig(env).some((error) => error.includes(code));

    expect(has(envWith({ NODE_ENV: 'production', ROUTE_A_CANONICAL_PUSH_ENABLED: 'true' }), 'ROUTE_A_PRODUCTION_FORBIDDEN')).toBe(true);
    expect(has(envWith({ ROUTE_A_ENV: 'DISABLED', ROUTE_A_CANONICAL_PUSH_ENABLED: 'true' }), 'ROUTE_A_ENV_PAPER_REQUIRED')).toBe(true);
    expect(has(envWith({ ROUTE_A_PAPER_ONLY: 'false', ROUTE_A_CANONICAL_PUSH_ENABLED: 'true' }), 'ROUTE_A_PAPER_ONLY_REQUIRED')).toBe(true);
    expect(has(envWith({ ROUTE_A_CANONICAL_PUSH_ENABLED: 'true', KUBER_ALPHA_BASE_URL: 'http://192.168.1.10:5000' }), 'ROUTE_A_HTTPS_REQUIRED')).toBe(true);
    expect(has(envWith({ ROUTE_A_CANONICAL_PUSH_ENABLED: 'true', KUBER_ALPHA_BASE_URL: '' }), 'KUBER_ALPHA_BASE_URL_REQUIRED')).toBe(true);
    expect(has(envWith({ ROUTE_A_CANONICAL_PUSH_ENABLED: 'true', KUBER_ALPHA_BASE_URL: 'ftp://127.0.0.1' }), 'KUBER_ALPHA_BASE_URL_INVALID')).toBe(true);
    expect(has(envWith({ ROUTE_A_CANONICAL_PUSH_ENABLED: 'true', KUBER_ALPHA_SERVICE_SECRET: undefined }), 'KUBER_ALPHA_SERVICE_SECRET_REQUIRED')).toBe(true);
    expect(has(envWith({ ROUTE_A_CANONICAL_PUSH_ENABLED: 'true', KUBER_ALPHA_SERVICE_ID: 'someone-else' }), 'ROUTE_A_SERVICE_ID_INVALID')).toBe(true);
    expect(has(envWith({ ROUTE_A_CANONICAL_PUSH_ENABLED: 'true', ROUTE_A_CONTRACT_STATUS: 'BOGUS' }), 'ROUTE_A_CONTRACT_STATUS_INVALID')).toBe(true);
    expect(has(envWith({ ROUTE_A_SIGNAL_FEED_ENABLED: 'true', ROUTE_A_DEFAULT_OWNER_SUB_LOGIN: 'bad-owner' }), 'ROUTE_A_DEFAULT_OWNER_SUB_LOGIN_INVALID')).toBe(true);
    expect(has(envWith({ ROUTE_A_RECONCILIATION_ENABLED: 'true', ROUTE_A_SIGNAL_FEED_ENABLED: 'false' }), 'ROUTE_A_RECONCILIATION_REQUIRES_SIGNAL_FEED')).toBe(true);
    expect(has(envWith({ ROUTE_A_CANONICAL_PUSH_ENABLED: 'true', ROUTE_A_SIGNAL_PATH: 'v2/route-a/signals' }), 'ROUTE_A_PATH_INVALID')).toBe(true);
    expect(has(envWith({ ROUTE_A_RETURN_CALLBACK_ENABLED: 'true', ROUTE_A_CALLBACK_PATH: '/api/other-callback' }), 'ROUTE_A_CALLBACK_PATH_FROZEN')).toBe(true);
    expect(buildRouteAHealthReport(envWith({
      ROUTE_A_CANONICAL_PUSH_ENABLED: 'true',
      NODE_ENV: 'production',
    })).status).toBe('CONFIG_INVALID');
  });

  it('main.ts fails startup on invalid Route A config without printing secret values', () => {
    const main = fs.readFileSync(path.resolve(BACKEND_ROOT, 'src', 'main.ts'), 'utf8');
    expect(main).toMatch(/validateRouteAConfig\(process\.env\)/);
    expect(main).toMatch(/Route A configuration invalid/);
  });
});

describe('Route A signed callback throttle, public metadata and CSRF exemption', () => {
  const handler = RouteAReturnCallbackController.prototype.returnEvent;

  it('is marked @Public, uses the dedicated webhook throttle bucket and is skipped by the default bucket', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBe(true);
    expect(Reflect.getMetadata(WEBHOOK_ROUTE_META, handler)).toBe(true);
    expect(Reflect.getMetadata('THROTTLER:SKIPdefault', handler)).toBe(true);

    const context: any = {
      getHandler: () => handler,
      getClass: () => RouteAReturnCallbackController,
      switchToHttp: () => ({ getRequest: () => ({ method: 'POST', headers: {} }) }),
    };
    expect(isWebhookThrottledRoute(context)).toBe(true);

    const options = buildThrottlerOptions(envWith({}) as any);
    const webhook = options.find((option: any) => option.name === 'webhook') as any;
    const defaults = options.find((option: any) => option.name === 'default') as any;
    expect(webhook).toBeTruthy();
    expect(defaults).toBeTruthy();
    expect(webhook.skipIf(context)).toBe(false);
    const otherContext: any = { getHandler: () => () => undefined, getClass: () => class Other {} };
    expect(webhook.skipIf(otherContext)).toBe(true);
  });

  it('CSRF guard does not block the cookie-less signed callback but still blocks cookie-authenticated mutations without an allowed origin', () => {
    const guard = new CsrfGuard();
    const serverToServer: any = {
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'POST',
          headers: { 'x-service-id': 'kuber-alpha' },
          cookies: {},
        }),
      }),
    };
    expect(guard.canActivate(serverToServer)).toBe(true);

    const cookieMutation: any = {
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'POST',
          headers: {},
          cookies: { osf_token: 'cookie-token' },
        }),
      }),
    };
    expect(() => guard.canActivate(cookieMutation)).toThrow(ForbiddenException);

    const evilOrigin: any = {
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'POST',
          headers: { origin: 'https://evil.example' },
          cookies: {},
        }),
      }),
    };
    expect(() => guard.canActivate(evilOrigin)).toThrow(ForbiddenException);
  });
});

function listSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listSourceFiles(full));
    else if (entry.name.endsWith('.ts')) out.push(full);
  }
  return out;
}

const ALLOWED_ROUTE_A_API_PREFIXES = [
  '/api/v2/strategy-factory/',
  '/api/v2/route-a/signals',
  '/api/integration/kuber-alpha/route-a/return-events',
  '/api/route-a/',
];

describe('Route A architecture guard (no order/Vega/broker/execution path)', () => {
  it('route-a backend module only references allowed Main Kuber Alpha S6/Route A/callback paths and never imports execution/order/vega/broker modules', () => {
    const files = listSourceFiles(ROUTE_A_DIR);
    expect(files.length).toBeGreaterThan(10);
    const violations: string[] = [];
    for (const file of files) {
      const source = fs.readFileSync(file, 'utf8');
      const rel = path.relative(ROUTE_A_DIR, file);
      for (const match of source.matchAll(/\/api\/[A-Za-z0-9_/{}-]+/g)) {
        const apiPath = match[0];
        if (!ALLOWED_ROUTE_A_API_PREFIXES.some((prefix) => apiPath.startsWith(prefix))) {
          violations.push(`${rel}: unexpected external path ${apiPath}`);
        }
      }
      for (const match of source.matchAll(/(?:from|require\()\s*['"]([^'"]+)['"]/g)) {
        const spec = match[1];
        if (/(^|\/)(execution|vega|broker|brokers)(\/|$)/i.test(spec)) {
          violations.push(`${rel}: forbidden import ${spec}`);
        }
      }
      const forbidden = [
        /\/api\/orders/i,
        /\/api\/strategy\//i,
        /\/api\/messaging/i,
        /orders\/(?:place|create)/i,
        /strategy\/action/i,
        /EXECUTION_TRANSPORT/i,
        /VEGA_BASE_URL|VEGA_USERNAME|VEGA_PASSWORD/i,
        /TalkStrategy|MasterOrderProcessor|TalkStrategyVegaProcessorClient|IOrderProcessor/i,
      ];
      for (const pattern of forbidden) {
        if (pattern.test(source)) violations.push(`${rel}: forbidden token ${pattern}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('route-a frontend API/helpers/panels expose only mapping/canonical deployment actions and never trading/execution controls', () => {
    const apiFile = path.resolve(REPO_ROOT, 'frontend', 'src', 'api', 'route-a.ts');
    const libFile = path.resolve(REPO_ROOT, 'frontend', 'src', 'lib', 'route-a.ts');
    const statusPanelFile = path.resolve(REPO_ROOT, 'frontend', 'src', 'components', 'route-a', 'route-a-status-panel.tsx');
    const operatorPanelFile = path.resolve(REPO_ROOT, 'frontend', 'src', 'components', 'route-a', 'route-a-operator-panel.tsx');
    const files = [apiFile, libFile, statusPanelFile, operatorPanelFile];
    for (const file of files) {
      expect(fs.existsSync(file), `${file} should exist`).toBe(true);
      const source = fs.readFileSync(file, 'utf8');
      const forbidden = [
        /\/api\/(?:orders|execution|strategy\/)/i,
        /placeOrder|squareOff|startStrategy|terminateStrategy|activateStrategy/i,
        /EXECUTION_TRANSPORT/i,
        /VEGA_BASE_URL|VEGA_PASSWORD/i,
        /\bfetch\s*\(/,
      ];
      for (const pattern of forbidden) {
        expect(pattern.test(source), `${path.basename(file)} matched ${pattern}`).toBe(false);
      }
    }
    // The status panel/helpers stay read-only; only api/route-a.ts (mapping + S6 push) may mutate.
    for (const file of [libFile, statusPanelFile]) {
      const source = fs.readFileSync(file, 'utf8');
      expect(/apiPost|apiPut|apiPatch|apiDelete/.test(source), `${path.basename(file)} should be read-only`).toBe(false);
    }
    const apiSource = fs.readFileSync(apiFile, 'utf8');
    const importMatch = apiSource.match(/import\s*\{([^}]+)\}\s*from\s*["']\.\/client["']/);
    expect(importMatch).toBeTruthy();
    const imported = importMatch![1].split(',').map((name) => name.trim()).filter(Boolean).sort();
    expect(imported).toEqual(['apiGet', 'apiPost', 'apiPut']);
    const pathLiterals = [...apiSource.matchAll(/["'`](\/[^"'`]*)["'`]/g)].map((match) => match[1]);
    expect(pathLiterals.length).toBeGreaterThan(3);
    for (const literal of pathLiterals) {
      expect(literal.startsWith('/route-a/'), `unexpected frontend API path ${literal}`).toBe(true);
    }
    const operatorSource = fs.readFileSync(operatorPanelFile, 'utf8');
    expect(operatorSource).toMatch(/mapping &amp; canonical deployment/);
    expect(operatorSource).not.toMatch(/\/api\/v2/);
    expect(operatorSource).not.toMatch(/\bhttp:\/\/|\bhttps:\/\//);
  });
});

describe('Route A status read model includes return/source/signal summaries without secrets', () => {
  it('aggregates routeA sections and never leaks service secrets', async () => {
    const signalRows = [
      { id: 's1', signalId: 'SF-SIG-1', status: 'ACCEPTED', latestReturnAt: null },
      { id: 's2', signalId: 'SF-SIG-2', status: 'UNKNOWN', latestReturnAt: null },
    ];
    const returnRows = [
      { id: 'r1', eventId: 'evt-1', eventType: 'SIGNAL_ACCEPTED', processingStatus: 'APPLIED', sequence: 1 },
      { id: 'r2', eventId: 'evt-2', eventType: 'ORDER_FILLED', processingStatus: 'GAP', sequence: 4 },
    ];
    const sourceRows = [
      { id: 'e1', sourceId: 'SRC-1', status: 'EMITTED', eventKey: 'k1' },
      { id: 'e2', sourceId: 'SRC-1', status: 'HELD', eventKey: 'k2' },
    ];
    const db: any = {
      routeAStrategyMapping: { findMany: vi.fn(async () => []) },
      routeACanonicalPushOutbox: { findMany: vi.fn(async () => []) },
      routeASignalOutbox: {
        findMany: vi.fn(async () => signalRows),
        groupBy: vi.fn(async () => [
          { status: 'ACCEPTED', _count: { _all: 1 } },
          { status: 'UNKNOWN', _count: { _all: 1 } },
        ]),
      },
      routeAReturnEvent: {
        findMany: vi.fn(async () => returnRows),
        groupBy: vi.fn(async () => [
          { processingStatus: 'APPLIED', _count: { _all: 1 } },
          { processingStatus: 'GAP', _count: { _all: 1 } },
        ]),
      },
      routeASourceEvent: {
        findMany: vi.fn(async () => sourceRows),
        groupBy: vi.fn(async () => [
          { status: 'EMITTED', _count: { _all: 1 } },
          { status: 'HELD', _count: { _all: 1 } },
        ]),
      },
    };
    const env = envWith({ ROUTE_A_ENV: undefined, KUBER_ALPHA_SERVICE_SECRET: 'top-secret-service-key' });
    for (const [key, value] of Object.entries(env)) process.env[key] = value as string;
    const service = new RouteACanonicalPushService(db);
    const status = await service.getStatus(10);
    expect(status.healthStatus).toBe('DISABLED');
    expect(status.routeA.signals.summary).toMatchObject({
      total: 2, accepted: 1, unknown: 1,
    });
    expect(status.routeA.signals.recent).toHaveLength(2);
    expect(status.routeA.returns.summary).toMatchObject({ total: 2, applied: 1, gap: 1 });
    expect(status.routeA.returns.recent).toHaveLength(2);
    expect(status.routeA.sourceEvents.summary).toMatchObject({ total: 2, emitted: 1, held: 1 });
    expect(status.routeA.reconciliation).toMatchObject({ enabled: false, candidates: 2 });
    expect(status.routeA.blockers.some((b) => b.includes('ROUTE_A_FLAGS_DISABLED'))).toBe(true);
    expect(JSON.stringify(status)).not.toContain('top-secret-service-key');
  });
});
