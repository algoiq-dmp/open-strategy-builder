import { describe, it, expect, vi } from 'vitest';
import { createHmac } from 'crypto';
import { CredentialVaultService } from '../modules/external-source/credential-vault.service';
import { assertSafeProviderUrl, assertSafeProviderUrlSync } from '../modules/external-source/url-safety';
import { validateProviderSettings } from '../modules/external-source/provider-settings';
import {
  evaluateEntryRules,
  evaluateDisableRule,
  evaluateExit,
  evaluateStopLoss,
} from '../modules/rule-evaluator';
import { resolveObservationMetrics } from '../modules/rule-evaluator/observation';
import {
  buildAiStrategyConfig,
  toStrategyBuilderPayload,
} from '../modules/ai-strategy/ai-config-builder';
import { sanitizeDraftPatch } from '../modules/ai-strategy/ai-sanitize';
import { validateAiConfiguration } from '../modules/ai-strategy/ai-validation';
import { StrategySyncService } from '../modules/strategy-sync/strategy-sync.service';
import { LlmController } from '../modules/llm/llm.controller';

describe('audit fixes 23-47', () => {
  it('HMAC webhook verification requires a timestamp and enforces freshness', () => {
    process.env.CREDENTIAL_ENCRYPTION_KEY =
      process.env.CREDENTIAL_ENCRYPTION_KEY ?? Buffer.alloc(32, 7).toString('base64');
    const vault = new CredentialVaultService();
    const secret = 'whsec_test';
    const body = JSON.stringify({ hello: 'world' });
    const now = 1_766_000_000_000;
    const timestamp = String(Math.floor(now / 1000));

    expect(
      vault.verifyWebhookSignature({ secret, signature: 'not-hex', rawBody: body, now }).code,
    ).toBe('EXTERNAL-SRC-SIGNATURE-INVALID');
    const signature = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
    expect(
      vault.verifyWebhookSignature({ secret, signature, rawBody: body, now }).ok,
    ).toBe(false);
    expect(
      vault.verifyWebhookSignature({ secret, signature, timestamp, rawBody: body, now }).ok,
    ).toBe(true);
  });

  it('rejects private/loopback/link-local provider URLs and unsafe endpoint paths', async () => {
    for (const url of [
      'http://127.0.0.1:8080',
      'http://localhost:8080',
      'http://10.0.0.5',
      'http://169.254.169.254/latest',
      'http://192.168.1.10',
      'http://[::1]/',
      'http://user:pass@provider.example',
    ]) {
      expect(() => assertSafeProviderUrlSync(url, 'apiBaseUrl')).toThrow();
    }
    await expect(assertSafeProviderUrl('https://provider.example', 'apiBaseUrl')).resolves.toBeTruthy();
    const errors = validateProviderSettings({
      endpoints: { test: { path: 'https://evil.example/steal' } },
    });
    expect(errors.join(' ')).toMatch(/relative path/);
    const other = validateProviderSettings({
      endpoints: { test: { path: '/../admin' } },
    });
    expect(other.join(' ')).toMatch(/relative path/);
  });

  it('treats empty rule groups as not configured, falls back from initialStop 0 and evaluates AI exit conditions', () => {
    const metrics = resolveObservationMetrics(
      { price: 100, time: '10:00', rsi: 25, ivPercentile: 80 },
      new Date('2026-12-17T04:30:00Z'),
    );
    expect(
      evaluateDisableRule(
        { strategyDisableRules: { operator: 'AND', enabled: true, rules: [] } },
        metrics,
      ).triggered,
    ).toBe(false);
    expect(
      evaluateStopLoss(
        {
          enabled: true,
          initialStop: 0,
          value: 500,
          conditionalStop: { operator: 'AND', enabled: true, rules: [] },
        },
        metrics,
        { positionPnl: -600 },
      ).triggered,
    ).toBe(true);
    expect(
      evaluateEntryRules(
        {
          groups: [
            { operator: 'AND', enabled: true, rules: [] },
            {
              operator: 'AND',
              enabled: true,
              rules: [{ field: 'price', operator: '>', value: 200 }],
            },
          ],
        },
        metrics,
      ).matched,
    ).toBe(false);
    const exit = evaluateExit(
      {
        enabled: true,
        value: 0,
        percentage: 0,
        parameters: {
          conditions: [{ field: 'rsi', operator: '<', value: 30, label: 'RSI exit' }],
        },
      },
      metrics,
      {},
    );
    expect(exit.triggered).toBe(true);
    expect(exit.checks.some((check) => check.label.includes('RSI exit'))).toBe(true);
  });

  it('AI config emits no phantom 100% target and canonical-only conditions', () => {
    const draft = {
      name: 'NIFTY Condor',
      strategyType: 'IRON_CONDOR',
      underlying: 'NIFTY',
      exchange: 'NSE',
      segment: 'FNO',
      expiry: 'WEEKLY',
      entryConditions: [{ field: 'iv_percentile', operator: '>=', value: 70 }],
      exitConditions: [{ field: 'rsi', operator: '<', value: 30 }],
      legs: [
        { action: 'SELL', side: 'CE', strikeMethod: 'DELTA', delta: 20 },
        { action: 'SELL', side: 'PE', strikeMethod: 'DELTA', delta: 20 },
        { action: 'BUY', side: 'CE', strikeMethod: 'DELTA', delta: 10 },
        { action: 'BUY', side: 'PE', strikeMethod: 'DELTA', delta: 10 },
      ],
      risk: { overallStopLoss: 25000, overallTarget: 40000, maxLots: 2 },
    } as any;
    const config = buildAiStrategyConfig(draft, {});
    const payload = toStrategyBuilderPayload(config);
    expect(payload.exitConfig).toMatchObject({ enabled: true, value: 40000, percentage: 0 });
    expect(payload.stopLossConfig).toMatchObject({ enabled: true, initialStop: 25000, value: 25000 });
    expect(payload.stopLossConfig.conditionalStop).toMatchObject({ enabled: false });
    expect(payload.portfolioRules.strategyDisableRules).toMatchObject({ enabled: false });

    const sanitized = sanitizeDraftPatch({
      entryConditions: [
        { field: 'vwap', operator: '>', value: 100 },
        { field: 'rsi', operator: '<', value: 40 },
      ],
    });
    expect(sanitized.entryConditions).toHaveLength(1);
    expect(sanitized.entryConditions?.[0].field).toBe('rsi');

    const invalid = validateAiConfiguration({
      ...config,
      entryConditions: [{ field: 'vwap', operator: '>', value: 100 }],
    });
    expect(invalid.ok).toBe(false);
    expect(invalid.errors.some((issue) => issue.code === 'ENTRY_FIELD_UNSUPPORTED')).toBe(true);
  });

  it('manual retryOutbox resets attempts so the operator retry is not dead-lettered immediately', async () => {
    const updates: any[] = [];
    const prisma: any = {
      strategySyncOutbox: {
        findUnique: vi.fn(async () => ({ id: 'o1', strategyId: 's1', attempts: 5, status: 'DEAD_LETTER' })),
        update: vi.fn(async (args: any) => {
          updates.push(args.data);
          return { id: 'o1', strategyId: 's1', ...args.data };
        }),
      },
      strategyImportLink: { update: vi.fn(async () => ({})) },
    };
    const service = new StrategySyncService(prisma);
    await service.retryOutbox('o1');
    expect(updates[0]).toMatchObject({ status: 'PENDING', attempts: 0 });
  });

  it('LLM stream controller terminates SSE with an error frame on failure', async () => {
    const llm = {
      chatStream: vi.fn(async () => {
        throw new Error('LLM_API_KEY not configured');
      }),
    };
    const controller = new LlmController(llm as any);
    const chunks: string[] = [];
    const res: any = {
      writableEnded: false,
      setHeader: vi.fn(),
      write: vi.fn((chunk: string) => chunks.push(chunk)),
      end: vi.fn(() => {
        res.writableEnded = true;
      }),
    };
    await controller.chatStream(
      { messages: [{ role: 'user', content: 'hi' }] } as any,
      {},
      res,
    );
    expect(res.end).toHaveBeenCalledTimes(1);
    expect(chunks.join('')).toContain('LLM_API_KEY not configured');
    expect(chunks.join('')).toContain('"done":true');
  });

});
