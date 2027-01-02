import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { createIntegrationHarness, type IntegrationHarness } from './helpers/integration-harness';

const TEST_DB = process.env.TEST_DATABASE_URL;
const suite = TEST_DB ? describe : describe.skip;

const DUMMY_ID = '00000000-0000-4000-8000-000000000000';

type Case = { method: string; path: string; note?: string };

/**
 * Every controller route that accepts an `@Body()` DTO. Unknown properties must be rejected
 * by the global ValidationPipe (`whitelist: true`, `forbidNonWhitelisted: true`) with HTTP 400.
 */
const DTO_UNKNOWN_FIELD_CASES: Case[] = [
  { method: 'POST', path: '/api/auth/register' },
  { method: 'POST', path: '/api/auth/login' },
  { method: 'POST', path: '/api/auth/refresh' },
  { method: 'POST', path: '/api/auth/logout' },
  { method: 'POST', path: '/api/users' },
  { method: 'PUT', path: `/api/users/${DUMMY_ID}` },
  { method: 'POST', path: '/api/roles' },
  { method: 'PUT', path: `/api/roles/${DUMMY_ID}` },
  { method: 'POST', path: '/api/adjustments' },
  { method: 'PUT', path: `/api/adjustments/${DUMMY_ID}` },
  { method: 'POST', path: '/api/adjustments/reorder' },
  { method: 'POST', path: '/api/strategies' },
  { method: 'PUT', path: `/api/strategies/${DUMMY_ID}` },
  { method: 'PATCH', path: `/api/strategies/${DUMMY_ID}/status` },
  { method: 'POST', path: `/api/strategies/${DUMMY_ID}/legs` },
  { method: 'PUT', path: `/api/strategies/${DUMMY_ID}/legs/${DUMMY_ID}` },
  { method: 'PUT', path: `/api/strategies/${DUMMY_ID}/legs` },
  { method: 'POST', path: `/api/strategies/${DUMMY_ID}/adjustment-plan/validate` },
  { method: 'POST', path: `/api/versions/${DUMMY_ID}` },
  { method: 'POST', path: '/api/compiler/sessions' },
  { method: 'PUT', path: `/api/compiler/sessions/${DUMMY_ID}` },
  { method: 'POST', path: `/api/compiler/sessions/${DUMMY_ID}/messages` },
  { method: 'PATCH', path: `/api/compiler/requirements/${DUMMY_ID}` },
  { method: 'POST', path: '/api/compiler/knowledge' },
  { method: 'POST', path: '/api/compiler/executions' },
  { method: 'POST', path: '/api/external-sources' },
  { method: 'PATCH', path: `/api/external-sources/${DUMMY_ID}` },
  { method: 'POST', path: `/api/external-sources/${DUMMY_ID}/credentials` },
  { method: 'POST', path: `/api/external-sources/${DUMMY_ID}/enabled` },
  { method: 'PUT', path: `/api/external-sources/${DUMMY_ID}/route-a` },
  { method: 'POST', path: `/api/external-sources/${DUMMY_ID}/mappings` },
  { method: 'PUT', path: `/api/route-a/strategies/${DUMMY_ID}/mapping` },
  { method: 'POST', path: `/api/route-a/canonical-push/strategies/${DUMMY_ID}/enqueue` },
  { method: 'POST', path: '/api/rule-templates' },
  { method: 'PATCH', path: `/api/rule-templates/${DUMMY_ID}` },
  { method: 'POST', path: '/api/ai-strategy/sessions' },
  { method: 'POST', path: `/api/ai-strategy/sessions/${DUMMY_ID}/requirement` },
  { method: 'POST', path: `/api/ai-strategy/sessions/${DUMMY_ID}/clarification` },
  { method: 'POST', path: `/api/ai-strategy/sessions/${DUMMY_ID}/approval` },
  { method: 'POST', path: `/api/ai-strategy/sessions/${DUMMY_ID}/save` },
  { method: 'POST', path: `/api/rule-evaluator/strategies/${DUMMY_ID}/evaluate` },
  { method: 'POST', path: `/api/rule-evaluator/strategies/${DUMMY_ID}/evaluate-live` },
  { method: 'POST', path: '/api/strategy-testing/test-all' },
  { method: 'POST', path: '/api/strategy-testing/master-control/test-all' },
  { method: 'POST', path: '/api/strategy-testing/morning-checks' },
  { method: 'POST', path: '/api/strategy-testing/master-control/morning-checks' },
  { method: 'POST', path: '/api/strategy-testing/master-control/emergency-stop' },
  { method: 'POST', path: '/api/strategy-sync/remediate/version-conflicts' },
  { method: 'PUT', path: `/api/strategy-testing/strategies/${DUMMY_ID}/safety-config` },
  { method: 'POST', path: `/api/strategy-testing/strategies/${DUMMY_ID}/test` },
  { method: 'POST', path: `/api/strategy-testing/strategies/${DUMMY_ID}/bugs` },
  { method: 'PATCH', path: `/api/strategy-testing/bugs/${DUMMY_ID}/resolve` },
  { method: 'POST', path: `/api/strategy-testing/strategies/${DUMMY_ID}/approval` },
  { method: 'POST', path: `/api/strategy-testing/strategies/${DUMMY_ID}/emergency-stop` },
  { method: 'POST', path: `/api/backtest/${DUMMY_ID}` },
  { method: 'POST', path: '/api/validation' },
  { method: 'PUT', path: '/api/integration-settings/kuber-alpha' },
  { method: 'POST', path: '/api/execution/service/handshake' },
  { method: 'POST', path: '/api/llm/generate' },
  { method: 'POST', path: '/api/llm/strategy' },
  { method: 'POST', path: '/api/llm/adjust' },
  { method: 'POST', path: '/api/llm/entry-rules' },
  { method: 'POST', path: '/api/llm/risk-rules' },
  { method: 'POST', path: '/api/llm/legs' },
  { method: 'POST', path: '/api/llm/chat' },
  { method: 'POST', path: '/api/llm/chat/stream' },
];

/**
 * Routes whose `@Body()` is intentionally raw/flexible (signed inbound protocol, free-form
 * risk-governance contracts or service-validated payloads). They still must return client
 * errors (never 5xx) for malformed input, covered by the raw-payload tests below.
 */
const RAW_BODY_ROUTES = [
  'POST /api/connectivity/identities',
  'POST /api/connectivity/keys',
  'POST /api/connectivity/keys/:keyId/rotate',
  'POST /api/connectivity/keys/:keyId/revoke',
  'POST /api/connectivity/screeners',
  'POST /api/connectivity/screeners/:screenerId/keys',
  'POST /api/connectivity/screeners/:screenerId/keys/:keyId/rotate',
  'POST /api/connectivity/screeners/:screenerId/keys/:keyId/revoke',
  'POST /api/connectivity/screeners/:screenerId/strategies',
  'POST /api/connectivity/connections',
  'PUT /api/connectivity/connections/:id',
  'POST /api/connectivity/connections/:id/credential',
  'POST /api/connectivity/connections/:id/read-credential',
  'POST /api/connectivity/connections/:id/provision-credential',
  'POST /api/connectivity/alerts/:alertId/ack',
  'POST /api/connectivity/alerts/:alertId/resolve',
  'POST /api/connectivity/inbound/handshake',
  'POST /api/connectivity/inbound/heartbeat',
  'POST /api/connectivity/inbound/engine/event',
  'POST /api/connectivity/inbound/screener/alert',
  'POST /api/connectivity/inbound/screener/strategy',
  'POST /api/market-data/live/subscribe',
  'POST /api/market-data/live/options/atm-subscribe',
  'PUT /api/risk-governance/master-policy',
  'POST /api/risk-governance/user-policies',
  'PUT /api/risk-governance/strategies/:id',
  'POST /api/risk-governance/strategies/:id/approve',
  'POST /api/risk-governance/strategies/:id/reject',
  'POST /api/risk-governance/strategies/:id/exception/request',
  'POST /api/risk-governance/strategies/:id/exception/decide',
  'POST /api/strategy-sync/outbox/enqueue/:strategyId',
  'POST /api/route-a/signals/enqueue',
  'POST /api/route-a/test-source/events',
];

function walkControllers(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkControllers(full));
    else if (entry.name.endsWith('.controller.ts')) out.push(full);
  }
  return out;
}

/** Extracts `METHOD /api/prefix/route` for every @Body handler in the controllers. */
function collectBodyHandlers(): Array<{ route: string; bodyType: string; file: string }> {
  const modulesDir = path.resolve(__dirname, '..', 'modules');
  const results: Array<{ route: string; bodyType: string; file: string }> = [];
  for (const file of walkControllers(modulesDir)) {
    const source = fs.readFileSync(file, 'utf8');
    const prefix = (source.match(/@Controller\(['"]([^'"]*)['"]\)/) || [])[1] || '';
    const lines = source.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const bodyIdx = lines[i].indexOf('@Body(');
      if (bodyIdx < 0) continue;
      // Find the nearest preceding HTTP route decorator.
      let method = '';
      let routePath = '';
      for (let j = i; j >= 0; j -= 1) {
        const rm = lines[j].match(/@(Post|Put|Patch|Delete)\((?:['"]([^'"]*)['"])?\)/);
        if (rm) {
          method = rm[1].toUpperCase();
          routePath = rm[2] || '';
          break;
        }
      }
      // Join the handler signature (up to 8 lines) and extract the parameter type after `@Body(...) name:`.
      const chunk = lines.slice(i, i + 8).join(' ').replace(/\s+/g, ' ');
      const m = chunk.match(/@Body\([^)]*\)\s*(?:@\w+\([^)]*\)\s*)*\w+\s*:\s*/);
      let bodyType = '';
      if (m) {
        const rest = chunk.slice(m.index! + m[0].length);
        if (rest.startsWith('Record<')) {
          // Capture balanced generic, e.g. Record<string, any>.
          let depth = 0;
          let end = 0;
          for (let k = 0; k < rest.length; k += 1) {
            if (rest[k] === '<') depth += 1;
            else if (rest[k] === '>') {
              depth -= 1;
              if (depth === 0) {
                end = k + 1;
                break;
              }
            }
          }
          bodyType = rest.slice(0, end || rest.indexOf(','));
        } else {
          bodyType = rest.split(/[,)]/)[0].trim();
        }
      }
      // ParseArrayPipe counts as DTO-array validation (strategies legs replace-all).
      if (/ParseArrayPipe/.test(chunk.slice(0, m?.index ?? 200))) {
        bodyType = 'ParseArrayPipe<Dto>';
      }
      const route = `${method} /api/${prefix}/${routePath}`.replace(/\/+/g, '/').replace(/\/$/, '');
      results.push({ route, bodyType, file: path.relative(modulesDir, file) });
    }
  }
  return results;
}

suite('Controller/DTO contract tests (global ValidationPipe whitelist enforcement)', () => {
  let harness: IntegrationHarness;
  let adminCookie = '';

  beforeAll(async () => {
    harness = await createIntegrationHarness(TEST_DB!);
    const login = await harness.loginAs('admin');
    expect(login.status).toBe(201);
    adminCookie = login.cookie;
  }, 180000);

  afterAll(async () => {
    if (harness) await harness.close();
  });

  it('static contract: every @Body handler is either a typed DTO or in the reviewed raw allowlist (no untyped any)', () => {
    const handlers = collectBodyHandlers();
    expect(handlers.length).toBeGreaterThanOrEqual(90);

    // `unknown` is allowed only for market-data live/subscribe, whose custom validator
    // parses arbitrary request shapes and returns coded 400s (covered at runtime).
    const untypedAny = handlers.filter(
      (h) =>
        h.bodyType === 'any' ||
        (h.bodyType === 'unknown' && h.route !== 'POST /api/market-data/live/subscribe'),
    );
    expect(untypedAny, JSON.stringify(untypedAny)).toHaveLength(0);

    const rawHandlers = handlers.filter(
      (h) =>
        h.bodyType.startsWith('Record<') ||
        h.bodyType.startsWith('{') ||
        h.bodyType === 'unknown' ||
        h.bodyType === '',
    );
    const rawRoutes = rawHandlers.map((h) => h.route).sort();
    expect(rawRoutes).toEqual([...RAW_BODY_ROUTES].sort());

    // Every DTO route is covered by the runtime unknown-field matrix.
    const matrixRoutes = new Set(DTO_UNKNOWN_FIELD_CASES.map((c) => `${c.method} ${c.path}`.replace(/:id/g, DUMMY_ID)));
    const dtoRoutes = handlers.filter((h) => !rawHandlers.includes(h));
    // Normalise route params (:keyId, :alertId, :strategyId, :bugId, :screenerId, :legId, :versionId) to DUMMY_ID.
    const normalized = new Set(
      [...matrixRoutes].map((r) => r.replace(/\/(?!api)[a-zA-Z][\w-]*/g, (segment) => segment)),
    );
    const missing: string[] = [];
    for (const handler of dtoRoutes) {
      const parts = handler.route.split('/');
      const concrete = parts
        .map((part) => (part.startsWith(':') ? DUMMY_ID : part))
        .join('/');
      if (!normalized.has(concrete)) missing.push(handler.route);
    }
    expect(missing, `DTO routes missing from runtime contract matrix: ${missing.join(', ')}`).toEqual([]);
  });

  it('rejects unknown properties with 400 on every DTO @Body() route (whitelist + forbidNonWhitelisted)', async () => {
    const failures: Array<{ case: Case; status: number; body: string }> = [];
    for (const testCase of DTO_UNKNOWN_FIELD_CASES) {
      const res = await harness.call(
        testCase.path,
        {
          method: testCase.method,
          body: JSON.stringify({ __unexpected_contract_field__: 'should-be-rejected' }),
        },
        adminCookie,
      );
      if (res.status !== 400) {
        failures.push({ case: testCase, status: res.status, body: (await res.text()).slice(0, 300) });
      }
    }
    expect(failures, JSON.stringify(failures, null, 2)).toEqual([]);
  }, 60000);

  it('rejects missing/invalid DTO values with 400 (required fields, enums, nested validation)', async () => {
    const cases: Array<{ method: string; path: string; body: Record<string, any> }> = [
      { method: 'POST', path: '/api/auth/login', body: { loginId: 'admin' } },
      { method: 'POST', path: '/api/users', body: { email: 'not-an-email', name: '', password: 'weak' } },
      { method: 'POST', path: '/api/roles', body: { name: '', displayName: '' } },
      { method: 'POST', path: '/api/strategies', body: { name: 123 } },
      {
        method: 'POST',
        path: '/api/strategies',
        body: { name: 'HARNESS INVALID LEG', legs: [{ action: 'HOLD', side: 'CE', strikeMethod: 'ATM' }] },
      },
      { method: 'PATCH', path: `/api/strategies/${DUMMY_ID}/status`, body: { status: 'INVALID_STATUS' } },
      { method: 'POST', path: '/api/ai-strategy/sessions', body: { language: 'fr' } },
      { method: 'POST', path: `/api/strategies/${DUMMY_ID}/adjustment-plan/validate`, body: {} },
      {
        method: 'POST',
        path: `/api/rule-evaluator/strategies/${DUMMY_ID}/evaluate`,
        body: { observation: [] },
      },
      { method: 'POST', path: '/api/llm/strategy', body: { family: 'CUSTOM' } }, // legs required
      { method: 'PUT', path: '/api/integration-settings/kuber-alpha', body: { baseUrl: 123 } },
      {
        method: 'POST',
        path: `/api/strategy-testing/strategies/${DUMMY_ID}/approval`,
        body: { action: 123 }, // ApprovalActionDto.action must be a string
      },
      {
        method: 'POST',
        path: `/api/strategy-testing/strategies/${DUMMY_ID}/test`,
        body: { scope: 'NOT_A_REAL_SCOPE' },
      },
    ];
    const failures: Array<{ method: string; path: string; status: number; body: string }> = [];
    for (const c of cases) {
      const res = await harness.call(
        c.path,
        { method: c.method, body: JSON.stringify(c.body) },
        adminCookie,
      );
      if (res.status !== 400) {
        failures.push({ ...c, status: res.status, body: (await res.text()).slice(0, 300) });
      }
    }
    expect(failures, JSON.stringify(failures, null, 2)).toEqual([]);
  }, 30000);

  it('raw flexible/signed handlers reject malformed input with explicit 4xx codes (never 5xx)', async () => {
    const cases: Array<{ method: string; path: string; body: any; status: number; code?: string; cookie?: boolean }> = [
      { method: 'POST', path: '/api/connectivity/keys', body: {}, status: 400, code: 'IDENTITY_ID_REQUIRED' },
      {
        method: 'POST',
        path: '/api/connectivity/connections',
        body: {},
        status: 400,
        code: 'CONNECTION_ENDPOINTS_REQUIRED',
      },
      {
        method: 'PUT',
        path: '/api/connectivity/connections/does-not-exist',
        body: {},
        status: 404,
        code: 'CONNECTION_NOT_FOUND',
      },
      {
        method: 'POST',
        path: '/api/connectivity/connections/does-not-exist/credential',
        body: { keyId: 'x', secret: 'y' },
        status: 404,
        code: 'CONNECTION_NOT_FOUND',
      },
      { method: 'POST', path: '/api/connectivity/alerts/does-not-exist/ack', body: {}, status: 404 },
      {
        method: 'POST',
        path: '/api/connectivity/inbound/heartbeat',
        body: {},
        status: 401,
        code: 'ENGINE_ID_REQUIRED',
        cookie: false,
      },
      {
        method: 'POST',
        path: '/api/connectivity/inbound/handshake',
        body: {},
        status: 401,
        code: 'ENGINE_ID_REQUIRED',
        cookie: false,
      },
      {
        method: 'POST',
        path: '/api/connectivity/inbound/screener/alert',
        body: {},
        status: 401,
        cookie: false,
      },
      {
        method: 'PUT',
        path: '/api/risk-governance/master-policy',
        body: { maxRiskPercentPerStrategy: 999 },
        status: 400,
      },
      {
        method: 'POST',
        path: '/api/risk-governance/user-policies',
        body: { maxRiskPercentPerStrategy: 999, ownerUserId: 'tenant-invalid', clientId: 'CLIENT-INVALID' },
        status: 400,
      },
      {
        method: 'POST',
        path: `/api/risk-governance/strategies/${DUMMY_ID}/approve`,
        body: {},
        status: 404,
      },
      {
        method: 'POST',
        path: `/api/risk-governance/strategies/${DUMMY_ID}/reject`,
        body: {},
        status: 404,
      },
      {
        method: 'POST',
        path: `/api/risk-governance/strategies/${DUMMY_ID}/exception/request`,
        body: {},
        status: 404,
      },
      {
        method: 'POST',
        path: `/api/risk-governance/strategies/${DUMMY_ID}/exception/decide`,
        body: {},
        status: 404,
      },
      { method: 'POST', path: '/api/market-data/live/subscribe', body: {}, status: 400 },
      {
        method: 'POST',
        path: `/api/strategy-sync/outbox/enqueue/${DUMMY_ID}`,
        body: {},
        status: 404,
      },
      {
        method: 'POST',
        path: '/api/connectivity/inbound/engine/event',
        body: {},
        status: 401,
        code: 'ENGINE_ID_REQUIRED',
        cookie: false,
      },
    ];
    const failures: Array<{ path: string; status: number; body: string }> = [];
    for (const c of cases) {
      const res = await harness.call(
        c.path,
        { method: c.method, body: JSON.stringify(c.body) },
        c.cookie === false ? undefined : adminCookie,
      );
      const text = await res.text();
      let code: string | undefined;
      let status = res.status;
      try {
        const json = JSON.parse(text);
        code = json.code || json.error;
        status = res.status;
      } catch {
        code = undefined;
      }
      const codeOk = !c.code || code === c.code || text.includes(c.code);
      if (status !== c.status || !codeOk) {
        failures.push({ path: c.path, status, body: `${text.slice(0, 250)} (expected ${c.status}/${c.code || '*'})` });
      }
    }
    expect(failures, JSON.stringify(failures, null, 2)).toEqual([]);
  }, 60000);

  it('protected @Body() routes reject unauthenticated requests with 401 before validation', async () => {
    const protectedRoutes: Case[] = [
      { method: 'POST', path: '/api/users' },
      { method: 'POST', path: '/api/roles' },
      { method: 'POST', path: '/api/strategies' },
      { method: 'POST', path: '/api/adjustments' },
      { method: 'POST', path: '/api/ai-strategy/sessions' },
      { method: 'POST', path: '/api/compiler/sessions' },
      { method: 'POST', path: '/api/external-sources' },
      { method: 'POST', path: '/api/rule-templates' },
      { method: 'POST', path: `/api/rule-evaluator/strategies/${DUMMY_ID}/evaluate` },
      { method: 'POST', path: '/api/strategy-testing/test-all' },
      { method: 'POST', path: `/api/backtest/${DUMMY_ID}` },
      { method: 'POST', path: '/api/validation' },
      { method: 'PUT', path: '/api/integration-settings/kuber-alpha' },
      { method: 'POST', path: '/api/llm/generate' },
      { method: 'POST', path: '/api/connectivity/connections' },
      { method: 'PUT', path: '/api/risk-governance/master-policy' },
    ];
    const failures: Array<{ path: string; status: number }> = [];
    for (const c of protectedRoutes) {
      const res = await harness.call(c.path, { method: c.method, body: JSON.stringify({}) });
      if (res.status !== 401) failures.push({ path: c.path, status: res.status });
    }
    expect(failures, JSON.stringify(failures)).toEqual([]);
  }, 30000);

  it('role guards reject a viewer before DTO validation on admin-only routes', async () => {
    const viewer = await harness.loginAs('viewer');
    for (const c of [
      { method: 'POST', path: '/api/users' },
      { method: 'POST', path: '/api/roles' },
      { method: 'PUT', path: '/api/integration-settings/kuber-alpha' },
      { method: 'POST', path: '/api/connectivity/keys' },
      { method: 'PUT', path: '/api/risk-governance/master-policy' },
    ]) {
      const res = await harness.call(
        c.path,
        { method: c.method, body: JSON.stringify({ __unexpected_contract_field__: true }) },
        viewer.cookie,
      );
      expect(res.status, `${c.method} ${c.path}`).toBe(403);
    }
  }, 30000);
});
