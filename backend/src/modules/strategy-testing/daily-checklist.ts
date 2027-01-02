import { validateSafetyConfig } from './safety-config';
import type { DailyCheckProbes, DailyChecklistItem, DailyChecklistOutcome, SafetyConfigData } from './strategy-testing.types';

interface CheckDef {
  key: string;
  label: string;
  critical: boolean;
  responsibleRole: string;
  evaluate: (ctx: {
    strategy: Record<string, any>;
    safety: SafetyConfigData;
    probes: DailyCheckProbes;
    nowMs: number;
    dataAgeSeconds: number | null;
  }) => { passed: boolean; detail: string; errorLog?: string; correctiveAction?: string };
}

export function strategyCheckDateIst(nowMs = Date.now()): string {
  const d = new Date(nowMs + 330 * 60_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function parseHmToMinutes(raw: unknown, fallback: string): number {
  const text = typeof raw === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.trim()) ? raw.trim() : fallback;
  const [h, m] = text.split(':').map(Number);
  return h * 60 + m;
}

export interface MorningCheckWindowState {
  allowed: boolean;
  reason: 'ALLOWED' | 'WEEKEND' | 'OUTSIDE_WINDOW';
  timeIst: string;
  startIst: string;
  endIst: string;
}

/**
 * Automatic morning checks must run after the market opens with fresh data,
 * not at the first timer tick after midnight when the previous session's tick
 * is stale and would permanently record a FAILED checklist for the day.
 */
export function morningCheckWindowState(
  nowMs = Date.now(),
  startRaw?: string,
  endRaw?: string,
  weekdaysOnly = true,
): MorningCheckWindowState {
  const d = new Date(nowMs + 330 * 60_000);
  const day = d.getUTCDay();
  const minutes = d.getUTCHours() * 60 + d.getUTCMinutes();
  const timeIst = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  const start = parseHmToMinutes(startRaw, '09:20');
  const end = parseHmToMinutes(endRaw, '15:30');
  const startIst = startRaw && /^([01]\d|2[0-3]):[0-5]\d$/.test(String(startRaw).trim()) ? String(startRaw).trim() : '09:20';
  const endIst = endRaw && /^([01]\d|2[0-3]):[0-5]\d$/.test(String(endRaw).trim()) ? String(endRaw).trim() : '15:30';
  if (weekdaysOnly && (day === 0 || day === 6)) {
    return { allowed: false, reason: 'WEEKEND', timeIst, startIst, endIst };
  }
  if (start >= end || minutes < start || minutes > end) {
    return { allowed: false, reason: 'OUTSIDE_WINDOW', timeIst, startIst, endIst };
  }
  return { allowed: true, reason: 'ALLOWED', timeIst, startIst, endIst };
}

/**
 * The daily approval probe is self-referential during onboarding: a strategy
 * cannot be PAPER/LIVE approved until the daily checklist passes, while the
 * checklist cannot pass until the strategy is approved. A checklist whose only
 * failed item is `approval_status_verified` is therefore not a blocking daily
 * failure for release-eligibility; all other daily failures remain fail-closed.
 * LIVE approval still requires `dailyCheckPassed` and re-running the checklist
 * after PAPER approval.
 */
export function isDailyCheckBlockingApproval(dailyCheck: any): boolean {
  if (!dailyCheck) return false;
  if (String(dailyCheck.status || '').toUpperCase() !== 'FAILED') return false;
  const items = Array.isArray(dailyCheck.items) ? dailyCheck.items : [];
  if (items.length === 0) return true; // fail closed when item evidence is unavailable
  const failed = items.filter((item: any) => item && item.passed === false);
  if (failed.length === 0) return true;
  return failed.some((item: any) => item.key !== 'approval_status_verified');
}

/**
 * After PAPER/LIVE approval, an earlier same-day checklist that failed only on
 * the self-referential approval item may be retried by the automatic scheduler
 * (once fresh market data is available) to clear the health override.
 */
export function shouldRetryFailedDailyCheck(dailyCheck: any, approvalReleaseStatus?: string | null): boolean {
  if (!dailyCheck || String(dailyCheck.status || '').toUpperCase() !== 'FAILED') return false;
  const items = Array.isArray(dailyCheck.items) ? dailyCheck.items : [];
  if (items.length === 0) return false;
  const failed = items.filter((item: any) => item && item.passed === false);
  if (failed.length === 0) return false;
  if (failed.some((item: any) => item.key !== 'approval_status_verified')) return false;
  return ['PAPER_APPROVED', 'LIVE_APPROVED'].includes(String(approvalReleaseStatus || '').toUpperCase());
}

const CHECKS: CheckDef[] = [
  {
    key: 'strategy_config_loaded', label: 'Strategy configuration loaded correctly', critical: true, responsibleRole: 'Developer',
    evaluate: ({ probes }) => ({
      passed: probes.strategyConfigLoaded,
      detail: probes.strategyConfigLoaded ? 'Strategy configuration loaded from database' : 'Strategy configuration could not be loaded',
      errorLog: probes.strategyConfigLoaded ? undefined : 'STRATEGY_CONFIG_NOT_LOADED',
      correctiveAction: 'Reload the strategy and verify all configuration JSON blobs/legs persist correctly.',
    }),
  },
  {
    key: 'strategy_id_version', label: 'Strategy ID and version verified', critical: true, responsibleRole: 'Developer',
    evaluate: ({ strategy, probes }) => {
      const passed = probes.strategyIdVersionVerified && Boolean(strategy?.id) && Boolean(strategy?.version);
      return {
        passed,
        detail: passed ? `Strategy ${strategy?.id} version ${strategy?.version}` : 'Strategy ID/version missing or mismatched',
        errorLog: passed ? undefined : 'STRATEGY_ID_VERSION_UNVERIFIED',
        correctiveAction: 'Verify strategy ID and version in registry before activation.',
      };
    },
  },
  {
    key: 'market_data_connected', label: 'Market data connection active', critical: true, responsibleRole: 'Market Data Ops',
    evaluate: ({ probes }) => ({
      passed: probes.marketDataConnected,
      detail: probes.marketDataDetail ?? (probes.marketDataConnected ? 'Market data source connected' : 'Market data source disconnected'),
      errorLog: probes.marketDataConnected ? undefined : 'MARKET_DATA_DISCONNECTED',
      correctiveAction: 'Restore the Lakshmi Algo WebSocket connector (read-only market data) and re-run the morning check.',
    }),
  },
  {
    key: 'market_data_timestamp', label: 'Live market data timestamp validated', critical: true, responsibleRole: 'Market Data Ops',
    evaluate: ({ probes, safety, dataAgeSeconds }) => {
      const ageOk = dataAgeSeconds !== null && dataAgeSeconds <= safety.maxDataAgeSeconds;
      const passed = probes.marketDataConnected && probes.marketDataTimestampMs !== null && ageOk;
      return {
        passed,
        detail: passed
          ? `Latest data age ${dataAgeSeconds?.toFixed(2)}s (<= ${safety.maxDataAgeSeconds}s)`
          : `Data timestamp invalid/stale (age=${dataAgeSeconds === null ? 'missing' : dataAgeSeconds.toFixed(2) + 's'}, max=${safety.maxDataAgeSeconds}s)`,
        errorLog: passed ? undefined : 'MARKET_DATA_STALE_OR_MISSING_TIMESTAMP',
        correctiveAction: 'Check connector heartbeat/ticks and wait for a fresh market timestamp within maxDataAgeSeconds.',
      };
    },
  },
  {
    key: 'broker_api_connected', label: 'Direct broker/execution transport disabled (Kuber Alpha owns execution)', critical: true, responsibleRole: 'Platform Ops',
    evaluate: ({ probes }) => ({
      passed: probes.brokerApiConnected,
      detail: probes.brokerDetail ?? (probes.brokerApiConnected ? 'Direct broker/execution transport disabled (Stage 2 boundary)' : 'Direct execution transport is enabled (retired/legacy configuration present)'),
      errorLog: probes.brokerApiConnected ? undefined : 'DIRECT_EXECUTION_TRANSPORT_ENABLED',
      correctiveAction: 'Remove EXECUTION_TRANSPORT / direct broker or execution transport configuration from Strategy Factory; Kuber Alpha owns all execution and order connectivity.',
    }),
  },
  {
    key: 'kuber_alpha_connected', label: 'Kuber Alpha connection active', critical: true, responsibleRole: 'Platform Ops',
    evaluate: ({ probes }) => ({
      passed: probes.kuberAlphaConnected,
      detail: probes.kuberAlphaDetail ?? (probes.kuberAlphaConnected ? 'Kuber Alpha reachable' : 'Kuber Alpha unreachable/not configured'),
      errorLog: probes.kuberAlphaConnected ? undefined : 'KUBER_ALPHA_UNREACHABLE',
      correctiveAction: 'Start/configure Kuber Alpha Gateway and service credentials, then re-run the check.',
    }),
  },
  {
    key: 'vega_connected', label: 'Execution engine connectivity delegated via Kuber Alpha', critical: true, responsibleRole: 'Platform Ops',
    evaluate: ({ probes }) => ({
      passed: probes.vegaProcessorConnected,
      detail: probes.vegaDetail ?? (probes.vegaProcessorConnected ? 'Kuber Alpha execution boundary healthy (Vega execution owned by Kuber Alpha)' : 'Kuber Alpha execution boundary unavailable'),
      errorLog: probes.vegaProcessorConnected
        ? undefined
        : probes.vegaProbeErrorCode || 'KUBER_ALPHA_EXECUTION_BOUNDARY_UNAVAILABLE',
      correctiveAction: 'Restore Kuber Alpha Gateway connectivity and verify its Vega execution connection inside Kuber Alpha; Strategy Factory does not connect to Vega directly.',
    }),
  },
  {
    key: 'positions_reconciled', label: 'No Strategy Factory execution positions pending (owned by Kuber Alpha)', critical: true, responsibleRole: 'Risk Ops',
    evaluate: ({ probes }) => ({
      passed: probes.openPositionsReconciled,
      detail: probes.openPositionsDetail ?? (probes.openPositionsReconciled ? 'No Strategy Factory execution-ledger positions (positions are owned by Kuber Alpha)' : 'Legacy Strategy Factory execution position records exist or the ledger probe failed'),
      errorLog: probes.openPositionsReconciled ? undefined : 'POSITION_RECONCILIATION_REQUIRED',
      correctiveAction: 'Strategy Factory must hold no execution positions/orders. Manage positions in Kuber Alpha; if legacy Strategy Factory execution records exist, retire them and re-run the check (fail-closed).',
    }),
  },
  {
    key: 'orders_reconciled', label: 'No Strategy Factory pending order legs (owned by Kuber Alpha)', critical: true, responsibleRole: 'Risk Ops',
    evaluate: ({ probes }) => ({
      passed: probes.pendingOrdersReconciled,
      detail: probes.pendingOrdersDetail ?? (probes.pendingOrdersReconciled ? 'No Strategy Factory pending order legs (orders are owned by Kuber Alpha)' : 'Legacy Strategy Factory pending order legs exist or the ledger probe failed'),
      errorLog: probes.pendingOrdersReconciled ? undefined : 'PENDING_ORDERS_UNRECONCILED',
      correctiveAction: 'Strategy Factory must hold no pending orders. Manage/reconcile orders in Kuber Alpha; if legacy Strategy Factory order legs exist, retire them and re-run the check (fail-closed).',
    }),
  },
  {
    key: 'previous_day_checked', label: 'Previous-day Strategy Factory execution ledger checked (must be empty)', critical: false, responsibleRole: 'Risk Ops',
    evaluate: ({ probes }) => ({
      passed: probes.previousDayChecked,
      detail: probes.previousDayDetail ?? (probes.previousDayChecked ? 'No unresolved previous-day Strategy Factory execution records' : 'Previous-day Strategy Factory execution records require review'),
      errorLog: probes.previousDayChecked ? undefined : 'PREVIOUS_DAY_UNRESOLVED',
      correctiveAction: 'Review/reconcile previous-day execution records in Kuber Alpha; confirm no legacy Strategy Factory positions/orders remain (probe failures fail closed).',
    }),
  },
  {
    key: 'quantity_lot_validated', label: 'Quantity and lot-size validated', critical: true, responsibleRole: 'Developer',
    evaluate: ({ probes, safety, strategy }) => {
      const pos = strategy?.positionSizing ?? {};
      const qtyOk = safety.maxQuantity > 0 && (pos.value === undefined || Number(pos.value) > 0);
      const passed = probes.quantityLotValidated && qtyOk;
      return {
        passed,
        detail: passed ? `Quantity limits valid (maxQuantity=${safety.maxQuantity})` : 'Quantity/lot-size validation failed',
        errorLog: passed ? undefined : 'QUANTITY_LOT_VALIDATION_FAILED',
        correctiveAction: 'Correct leg quantities, position sizing and maxQuantity in the strategy safety configuration.',
      };
    },
  },
  {
    key: 'risk_limits_loaded', label: 'Risk limits loaded correctly', critical: true, responsibleRole: 'Risk Ops',
    evaluate: ({ probes, safety }) => {
      const safetyErrors = validateSafetyConfig(safety);
      const passed = probes.riskLimitsLoaded && safetyErrors.length === 0;
      return {
        passed,
        detail: passed ? 'Risk limits and individual safety configuration loaded' : safetyErrors.join('; ') || 'Risk limits not loaded',
        errorLog: passed ? undefined : 'RISK_LIMITS_INVALID',
        correctiveAction: 'Fix individual safety configuration and strategy risk limits, then re-run tests.',
      };
    },
  },
  {
    key: 'entry_exit_validated', label: 'Entry and exit conditions validated', critical: true, responsibleRole: 'Developer',
    evaluate: ({ probes }) => ({
      passed: probes.entryExitConditionsValidated,
      detail: probes.entryExitConditionsValidated ? 'Entry and exit/stop conditions validated by test suite' : 'Entry/exit condition validation failed or missing',
      errorLog: probes.entryExitConditionsValidated ? undefined : 'ENTRY_EXIT_VALIDATION_FAILED',
      correctiveAction: 'Run One-Click Test All and resolve configuration/functional test failures.',
    }),
  },
  {
    key: 'duplicate_protection_active', label: 'Duplicate protection active', critical: true, responsibleRole: 'Developer',
    evaluate: ({ probes, safety }) => ({
      passed: probes.duplicateProtectionActive && safety.duplicateProtection === true,
      detail: probes.duplicateProtectionActive && safety.duplicateProtection ? 'Signal deduplication and idempotency protection active' : 'Duplicate protection disabled',
      errorLog: probes.duplicateProtectionActive && safety.duplicateProtection ? undefined : 'DUPLICATE_PROTECTION_DISABLED',
      correctiveAction: 'Enable duplicateProtection in the strategy safety configuration and rerun safety tests.',
    }),
  },
  {
    key: 'loop_prevention_active', label: 'Loop prevention engine active', critical: true, responsibleRole: 'Developer',
    evaluate: ({ probes }) => ({
      passed: probes.loopPreventionSelfTestPassed,
      detail: probes.loopPreventionSelfTestPassed ? 'Loop prevention state machine self-test passed' : 'Loop prevention self-test failed/not run',
      errorLog: probes.loopPreventionSelfTestPassed ? undefined : 'LOOP_PREVENTION_SELF_TEST_FAILED',
      correctiveAction: 'Run the Loop Prevention safety suite and fix failed tests before activation.',
    }),
  },
  {
    key: 'trading_time_validated', label: 'Trading time restrictions validated', critical: true, responsibleRole: 'Risk Ops',
    evaluate: ({ probes, safety }) => {
      const windowOk = safety.entryWindowStart < safety.entryWindowEnd && safety.exitDeadline >= safety.entryWindowEnd;
      const passed = probes.tradingTimeRestrictionsValidated && windowOk;
      return {
        passed,
        detail: passed ? `Entry window ${safety.entryWindowStart}-${safety.entryWindowEnd}; exit deadline ${safety.exitDeadline}` : 'Trading time restrictions invalid',
        errorLog: passed ? undefined : 'TRADING_TIME_RESTRICTIONS_INVALID',
        correctiveAction: 'Correct entryWindowStart/entryWindowEnd/exitDeadline in the safety configuration.',
      };
    },
  },
  {
    key: 'emergency_stop_operational', label: 'Emergency stop mechanism operational', critical: true, responsibleRole: 'Platform Ops',
    evaluate: ({ probes }) => ({
      passed: probes.emergencyStopOperational,
      detail: probes.emergencyStopOperational ? 'Emergency stop self-test blocked orders successfully' : 'Emergency stop self-test failed',
      errorLog: probes.emergencyStopOperational ? undefined : 'EMERGENCY_STOP_SELF_TEST_FAILED',
      correctiveAction: 'Verify emergency stop endpoint/control and rerun the self-test.',
    }),
  },
  {
    key: 'logs_alerts_operational', label: 'Audit logging operational', critical: false, responsibleRole: 'Platform Ops',
    evaluate: ({ probes }) => ({
      passed: probes.logsAndAlertsOperational,
      detail: probes.logsAndAlertsOperational ? 'Database and audit logging operational (operational alerting belongs to Kuber Alpha)' : 'Audit logging subsystem unavailable',
      errorLog: probes.logsAndAlertsOperational ? undefined : 'LOGS_ALERTS_UNAVAILABLE',
      correctiveAction: 'Check API/database availability and audit log writes; operational alerting is owned by Kuber Alpha.',
    }),
  },
  {
    key: 'no_unresolved_critical_bugs', label: 'No unresolved critical bugs', critical: true, responsibleRole: 'Developer',
    evaluate: ({ probes }) => ({
      passed: probes.unresolvedCriticalBugs === 0,
      detail: probes.unresolvedCriticalBugs === 0 ? 'No open critical/high safety bugs' : `${probes.unresolvedCriticalBugs} unresolved critical/high bug(s)`,
      errorLog: probes.unresolvedCriticalBugs === 0 ? undefined : 'UNRESOLVED_CRITICAL_BUGS',
      correctiveAction: 'Fix and regression-test all open critical/high bugs via the Bug Register before activation.',
    }),
  },
  {
    key: 'approval_status_verified', label: 'Strategy approval status verified', critical: true, responsibleRole: 'Release Manager',
    evaluate: ({ probes }) => ({
      passed: probes.approvalStatusVerified,
      detail: probes.approvalDetail ?? (probes.approvalStatusVerified ? 'Release approval status verified' : 'Release approval missing or not PAPER/LIVE approved'),
      errorLog: probes.approvalStatusVerified ? undefined : 'STRATEGY_NOT_APPROVED',
      correctiveAction: 'Complete testing reports, developer sign-off, independent QA approval and authorised release approval.',
    }),
  },
];

/** Evaluates the mandatory 20-item pre-market daily health checklist. */
export function evaluateDailyChecklist(
  strategy: Record<string, any>,
  safety: SafetyConfigData,
  probes: DailyCheckProbes,
): DailyChecklistOutcome {
  const nowMs = probes.nowMs ?? Date.now();
  const dataAgeSeconds =
    probes.marketDataTimestampMs !== null && Number.isFinite(probes.marketDataTimestampMs)
      ? Math.max(0, (nowMs - probes.marketDataTimestampMs) / 1000)
      : null;
  const items: DailyChecklistItem[] = CHECKS.map((def) => {
    let result: { passed: boolean; detail: string; errorLog?: string; correctiveAction?: string };
    try {
      result = def.evaluate({ strategy, safety, probes, nowMs, dataAgeSeconds });
    } catch (err: any) {
      result = {
        passed: false,
        detail: `Check error: ${err?.message ?? String(err)}`,
        errorLog: err?.stack ? String(err.stack).slice(0, 1000) : String(err),
        correctiveAction: 'Inspect the probe/check implementation and re-run the morning check.',
      };
    }
    return {
      key: def.key,
      label: def.label,
      critical: def.critical,
      passed: Boolean(result.passed),
      detail: result.detail,
      errorLog: result.passed ? null : result.errorLog ?? 'CHECK_FAILED',
      correctiveAction: result.passed ? null : result.correctiveAction ?? 'Investigate and re-run the morning check.',
      responsibleRole: def.responsibleRole,
    };
  });
  const passedCount = items.filter((i) => i.passed).length;
  const criticalFailedCount = items.filter((i) => i.critical && !i.passed).length;
  const allPassed = passedCount === items.length && criticalFailedCount === 0;
  return {
    strategyId: String(strategy?.id ?? ''),
    checkDate: strategyCheckDateIst(nowMs),
    status: allPassed ? 'PASSED' : 'FAILED',
    passedCount,
    totalCount: items.length,
    criticalFailedCount,
    activationAllowed: allPassed,
    score: Math.round((passedCount / items.length) * 10000) / 100,
    items,
  };
}
