/**
 * Paging/alert hooks for Strategy Quality & Safety test outcomes and failed
 * daily morning checks (R-02).
 *
 * Alerts are persisted to `AlertEvent` (existing schema) and, when configured,
 * POSTed to an operator pager/webhook. Delivery failures are reported in the
 * result/audit and never fail the testing pipeline.
 */

export type TestingAlertKind = 'TEST_RUN_FAILED' | 'DAILY_CHECK_FAILED' | 'EMERGENCY_STOP';

export interface TestingAlertInput {
  kind: TestingAlertKind;
  severity: 'CRITICAL' | 'HIGH';
  strategyId: string;
  strategyName?: string | null;
  message: string;
  metric?: number | null;
  details?: Record<string, unknown> | null;
  emittedAt?: string;
}

export interface TestingAlertPayload {
  source: 'algo-strategy-factory';
  type: 'STRATEGY_TESTING_ALERT';
  kind: TestingAlertKind;
  severity: 'CRITICAL' | 'HIGH';
  strategyId: string;
  strategyName?: string | null;
  title: string;
  message: string;
  metric?: number | null;
  details?: Record<string, unknown> | null;
  emittedAt: string;
}

export function buildTestingAlertPayload(input: TestingAlertInput): TestingAlertPayload {
  const emittedAt = input.emittedAt ?? new Date().toISOString();
  return {
    source: 'algo-strategy-factory',
    type: 'STRATEGY_TESTING_ALERT',
    kind: input.kind,
    severity: input.severity,
    strategyId: input.strategyId,
    strategyName: input.strategyName ?? null,
    title: `[${input.severity}] ${input.kind} — ${input.strategyName || input.strategyId}`,
    message: input.message,
    metric: typeof input.metric === 'number' && Number.isFinite(input.metric) ? input.metric : null,
    details: input.details ?? null,
    emittedAt,
  };
}

export function testingAlertWebhookUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw =
    env.STRATEGY_TESTING_ALERT_WEBHOOK_URL ||
    env.OPS_ALERT_WEBHOOK_URL ||
    env.ALERT_WEBHOOK_URL ||
    '';
  const trimmed = raw.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return null;
  return trimmed;
}

export interface TestingAlertDelivery {
  attempted: boolean;
  delivered: boolean;
  status?: number;
  error?: string;
}

export async function sendTestingAlertWebhook(
  url: string | null,
  payload: TestingAlertPayload,
  fetchImpl: typeof fetch | undefined = globalThis.fetch,
  timeoutMs = 2500,
): Promise<TestingAlertDelivery> {
  if (!url) return { attempted: false, delivered: false };
  if (typeof fetchImpl !== 'function') {
    return { attempted: false, delivered: false, error: 'fetch unavailable' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(250, timeoutMs));
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-AlgoIQ-Alert-Type': payload.kind },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) {
      return { attempted: true, delivered: false, status: res.status, error: `HTTP ${res.status}` };
    }
    return { attempted: true, delivered: true, status: res.status };
  } catch (error: any) {
    return {
      attempted: true,
      delivered: false,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timer);
  }
}
