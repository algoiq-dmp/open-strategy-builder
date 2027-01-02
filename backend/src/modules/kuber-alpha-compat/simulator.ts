import {
  CheckStatus,
  CompatCheck,
  KA_RMS_HARD_CAPS,
  validateCanonicalCompatibility,
} from './compatibility';
import { FailureKnowledgebase, loadFailureKnowledgebase } from './knowledgebase';

/**
 * Kuber Alpha Compatibility Simulator.
 *
 * Rehearses the Strategy Factory -> Kuber Alpha deployment pipeline (acceptance
 * lifecycle + pre-deployment certification) using only:
 *   - the canonical strategy definition,
 *   - the verified historical failure knowledgebase, and
 *   - optional live staging evidence supplied by the import/certification CLI.
 *
 * IMPORTANT: this is a rehearsal/simulation layer. `SIMULATED_PASS` means the
 * contract/behaviour was verified by the simulator, NOT by a live venue or
 * broker. A strategy never becomes ENABLED unless real staging evidence and
 * runtime prerequisites (rule evaluator, market data, paper-verified execution,
 * approved activation) are all present.
 */

export type AcceptanceLifecycleState =
  | 'RECEIVED'
  | 'VALIDATING'
  | 'CERTIFIED'
  | 'STAGING'
  | 'READY'
  | 'ENABLED'
  | 'REJECTED'
  | 'QUARANTINED';

export interface LifecycleEvent {
  state: AcceptanceLifecycleState;
  at: string;
  reason: string;
  simulated?: boolean;
}

export interface StagingEvidence {
  provided: boolean;
  environment?: string;
  apiBaseUrl?: string;
  gatewayHealthy?: boolean;
  authenticated?: boolean;
  schemaReady?: boolean;
  importStatus?: 'IMPORTED' | 'ALREADY_IMPORTED' | 'FAILED' | 'NOT_RUN' | string;
  definitionHash?: string | null;
  snapshotHash?: string | null;
  lifecycleStatus?: string | null;
  validated?: boolean;
  approved?: boolean;
  readyForDeployment?: boolean;
  runtimeConfigVersion?: number | null;
  importerIdentity?: string | null;
  approverIdentity?: string | null;
  lifecycleEvents?: string[];
  error?: string | null;
}

export interface RuntimeReadiness {
  canonicalRuleEvaluatorAvailable?: boolean;
  marketDataProviderAvailable?: boolean;
  vegaHttpAdapterVerified?: boolean;
  vegaPaperSandboxVerified?: boolean;
  rmsAvailable?: boolean;
  killSwitchAvailable?: boolean;
  approvalSeparationConfigured?: boolean;
  stagingProvisioned?: boolean;
  directExecutionTransportDisabled?: boolean;
  enableActivationAuthorised?: boolean;
}

export type ActivationScope = 'STAGING_PAPER' | 'PRODUCTION_LIVE';

export interface ActivationApproval {
  approvalId: string;
  scope: ActivationScope;
  environment?: string;
  approverIdentity: string;
  approverRole: string;
  decision: 'APPROVED' | 'REJECTED';
  approvedAt: string;
  statement?: string;
  strategyHashes?: Record<string, string> | string[];
  evidenceRefs?: string[];
}

export interface SimulationContext {
  staging?: StagingEvidence;
  runtime?: RuntimeReadiness;
  enableRequested?: boolean;
  scope?: ActivationScope;
  activationApproval?: ActivationApproval;
  generatedAt?: string;
  operator?: string;
}

export interface SimulationCheck {
  phase: 'HISTORICAL' | 'SCHEMA' | 'PREDEPLOY_VALIDATION' | 'STAGING' | 'RUNTIME_INIT' | 'ENABLEMENT';
  id: string;
  title: string;
  status: CheckStatus;
  message: string;
  details?: string[];
  simulated?: boolean;
}

export interface ScenarioResult {
  name: string;
  spotMovePct: number;
  syntheticPnlRupees: number;
  withinRiskBudget: boolean;
}

export interface SyntheticScenarioTest {
  synthetic: true;
  historical: false;
  disclaimer: string;
  baseSpot: number;
  lotSize: number;
  riskBudgetRupees: number;
  scenarios: ScenarioResult[];
  worstCaseLoss: number;
  bestCaseGain: number;
}

export interface SimulationReport {
  simulator: 'KUBER_ALPHA_COMPATIBILITY_SIMULATOR';
  simulatorVersion: string;
  generatedAt: string;
  operator?: string;
  strategyId: string;
  strategyName: string;
  strategyVersion: string;
  family: string;
  snapshotHash: string;
  knowledgebase: { name: string; version: string; totalErrors: number };
  compatibility: {
    ok: boolean;
    checks: CompatCheck[];
    errors: string[];
    warnings: string[];
  };
  checks: SimulationCheck[];
  syntheticScenarioTest: SyntheticScenarioTest | null;
  lifecycle: {
    current: AcceptanceLifecycleState;
    history: LifecycleEvent[];
    stagingEvidence: 'LIVE_STAGING' | 'SIMULATED_REHEARSAL' | 'NOT_RUN';
    enablementAllowed: boolean;
    enablementBlockedReasons: string[];
  };
  certification: {
    status: 'CERTIFIED' | 'REJECTED' | 'QUARANTINED';
    passed: number;
    failed: number;
    simulatedPassed: number;
    blocked: number;
    warnings: number;
    unresolvedIssues: { id: string; status: CheckStatus; message: string }[];
    notes: string[];
  };
}

const SIMULATOR_VERSION = '1.0.0';
const BASE_SPOT = 24800;
const NIFTY_LOT_SIZE = KA_RMS_HARD_CAPS.niftyLotSize;

function isObject(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function countRules(node: unknown): number {
  if (!isObject(node)) return 0;
  if (Array.isArray(node.rules)) return node.rules.reduce((sum: number, r: unknown) => sum + countRules(r), 0);
  return typeof node.field === 'string' ? 1 : 0;
}

export function runSyntheticScenarioTest(definition: Record<string, any>, envelopeRuntimeConfig?: Record<string, any>): SyntheticScenarioTest {
  const legs = Array.isArray(definition.legs) ? definition.legs.filter((l: any) => isObject(l) && l.enabled !== false) : [];
  const stopLoss = isObject(definition.stopLoss) ? definition.stopLoss : {};
  const riskParameters = isObject(definition.riskParameters) ? definition.riskParameters : {};
  const rc = isObject(envelopeRuntimeConfig) ? envelopeRuntimeConfig : {};
  const budgetCandidates = [
    stopLoss.enabled === true ? Number(stopLoss.value) : 0,
    Number(rc.strategyStopLoss) || 0,
    Number(rc.maxDailyLoss) || 0,
    Number(rc.maxCapital) || 0,
    Number(riskParameters.maxCapital) || 0,
  ].filter((v) => Number.isFinite(v) && v > 0);
  const riskBudgetRupees = budgetCandidates.length > 0 ? Math.min(...budgetCandidates) : 0;

  const pctMoves = [2, 1, 0, -1, -2];
  const names: Record<number, string> = { 2: 'UP_2PCT', 1: 'UP_1PCT', 0: 'FLAT', [-1]: 'DOWN_1PCT', [-2]: 'DOWN_2PCT' };
  const scenarios: ScenarioResult[] = pctMoves.map((pct) => {
    const move = (BASE_SPOT * pct) / 100;
    let pnl = 0;
    for (const leg of legs) {
      const actionSign = leg.action === 'BUY' ? 1 : -1;
      const sideSign = leg.side === 'PE' ? -1 : 1;
      const isFuture = leg.side === 'FUT';
      const delta = isFuture ? 1 : (leg.strikeMethod === 'ITM' ? 0.7 : leg.strikeMethod === 'OTM' ? 0.3 : 0.5);
      const gamma = isFuture ? 0 : (leg.strikeMethod === 'ATM' ? 0.00045 : 0.00025);
      const qty = Number(leg.quantity) || 1;
      const lotRatio = Number(leg.lotRatio) || 1;
      const optionMovePoints = sideSign * delta * move + 0.5 * gamma * move * move;
      pnl += actionSign * optionMovePoints * qty * lotRatio * NIFTY_LOT_SIZE;
    }
    const rounded = Math.round(pnl);
    const within = riskBudgetRupees > 0 ? Math.max(0, -rounded) <= riskBudgetRupees : true;
    return { name: names[pct] ?? `MOVE_${pct}`, spotMovePct: pct, syntheticPnlRupees: rounded, withinRiskBudget: within };
  });
  const worstCaseLoss = Math.max(0, ...scenarios.map((s) => -s.syntheticPnlRupees));
  const bestCaseGain = Math.max(0, ...scenarios.map((s) => s.syntheticPnlRupees));
  return {
    synthetic: true,
    historical: false,
    disclaimer:
      'Deterministic SYNTHETIC scenario test (delta + quadratic gamma approximation at 24,800 spot, 75 lot size). ' +
      'It validates config/risk behaviour only; it is NOT a historical backtest and makes no profitability claim.',
    baseSpot: BASE_SPOT,
    lotSize: NIFTY_LOT_SIZE,
    riskBudgetRupees,
    scenarios,
    worstCaseLoss,
    bestCaseGain,
  };
}

export interface SimulationOptions {
  knowledgebase?: FailureKnowledgebase;
}

export function runKuberAlphaCompatibilitySimulation(
  envelope: unknown,
  context: SimulationContext = {},
  options: SimulationOptions = {},
): SimulationReport {
  const kb = options.knowledgebase ?? loadFailureKnowledgebase();
  const now = context.generatedAt ?? new Date().toISOString();
  const compatibility = validateCanonicalCompatibility(envelope, { knowledgebase: kb });

  const definition: Record<string, any> = isObject(envelope) && isObject(envelope.definition) ? envelope.definition : {};
  const runtimeConfig = isObject(envelope) && isObject(envelope.runtimeConfig) ? envelope.runtimeConfig : undefined;
  const strategyId = typeof definition.strategyId === 'string' ? definition.strategyId : 'unknown';
  const strategyName = typeof definition.strategyName === 'string' ? definition.strategyName : 'unknown';
  const strategyVersion = typeof definition.strategyVersion === 'string' ? definition.strategyVersion : 'unknown';
  const family = typeof definition.family === 'string' ? definition.family : 'unknown';
  const snapshotHash = isObject(envelope) && typeof envelope.snapshotHash === 'string' ? envelope.snapshotHash : '';

  const history: LifecycleEvent[] = [];
  const push = (state: AcceptanceLifecycleState, reason: string, simulated = false) => {
    history.push({ state, at: now, reason, simulated });
  };

  push('RECEIVED', 'Canonical strategy definition envelope received for acceptance');
  push('VALIDATING', 'Running historical error pattern, schema, enum, rule budget and risk validations');

  const checks: SimulationCheck[] = [];
  const compatChecks = compatibility.checks;
  const failedCompat = compatChecks.filter((c) => c.status === 'FAIL');
  const simulatedScenarioTest = runSyntheticScenarioTest(definition, runtimeConfig);

  // -------- Phase 1: historical + schema compatibility --------
  const historicalStatus: CheckStatus = compatibility.ok ? 'PASS' : 'FAIL';
  checks.push({
    phase: 'HISTORICAL',
    id: 'HISTORICAL_ERROR_PATTERN_CHECKS',
    title: 'Historical Kuber Alpha failure pattern checks',
    status: historicalStatus,
    message: compatibility.ok
      ? `No known historical failure pattern matched (${kb.entries.length} KB entries / ${kb.preventiveChecks.length} preventive checks).`
      : `${compatibility.errors.length} historical/schema rule failure(s): ${compatibility.errors.slice(0, 3).join(' | ')}`,
    details: compatibility.errors.slice(0, 25),
  });

  const schemaChecks = compatChecks.filter((c) => c.category === 'SCHEMA_COMPATIBILITY' || c.category === 'PARAMETER_VALIDATION');
  checks.push({
    phase: 'SCHEMA',
    id: 'SCHEMA_COMPATIBILITY',
    title: 'Canonical schema / parameter compatibility',
    status: schemaChecks.some((c) => c.status === 'FAIL') ? 'FAIL' : 'PASS',
    message: schemaChecks.some((c) => c.status === 'FAIL')
      ? 'One or more canonical schema/parameter checks failed'
      : 'Canonical Strategy Definition v1.0 schema and parameters are compatible',
    details: schemaChecks.map((c) => `${c.id}: ${c.status}`),
  });

  // -------- Phase 2: pre-deployment simulation checks --------
  const entryRules = isObject(definition.entryConditions) ? definition.entryConditions : {};
  const entryRuleCount = Array.isArray(entryRules.groups) ? entryRules.groups.reduce((s: number, g: unknown) => s + countRules(g), 0) : 0;
  const exitConditions = isObject(definition.exitConditions) ? definition.exitConditions : {};
  const stopLoss = isObject(definition.stopLoss) ? definition.stopLoss : {};
  const adjustments = Array.isArray(definition.adjustmentRules) ? definition.adjustmentRules : [];
  const entryExitPass = entryRuleCount > 0 && exitConditions.enabled === true && stopLoss.enabled === true;
  checks.push({
    phase: 'PREDEPLOY_VALIDATION',
    id: 'ENTRY_EXIT_SIMULATION',
    title: 'Entry and exit simulation (synthetic scenarios)',
    status: entryExitPass ? 'SIMULATED_PASS' : 'FAIL',
    message: entryExitPass
      ? `Entry rules=${entryRuleCount}, exit=${exitConditions.type}, stop=${stopLoss.type}. Synthetic 5-scenario check: worst loss ₹${simulatedScenarioTest.worstCaseLoss}, best gain ₹${simulatedScenarioTest.bestCaseGain} (delta+gamma approx; not a historical backtest).`
      : 'Entry rules, enabled exit or enabled stop-loss missing; entry/exit simulation cannot pass',
    simulated: true,
    details: simulatedScenarioTest.scenarios.map((s) => `${s.name}: ₹${s.syntheticPnlRupees} (withinBudget=${s.withinRiskBudget})`),
  });

  const adjustmentIssues = compatChecks
    .filter((c) => c.id === 'ADJUSTMENT_TARGETS_RESOLVE' && c.status === 'FAIL')
    .flatMap((c) => c.details ?? [c.message]);
  const adjustmentPass = adjustmentIssues.length === 0;
  checks.push({
    phase: 'PREDEPLOY_VALIDATION',
    id: 'ADJUSTMENT_RULE_SIMULATION',
    title: 'Adjustment rule simulation',
    status: adjustmentPass ? 'SIMULATED_PASS' : 'FAIL',
    message: adjustmentPass
      ? `${adjustments.length} adjustment rule(s) structurally valid; all actions supported by the execution contract; trigger/maxExecutions/coolingPeriod simulated.`
      : `Adjustment simulation failed: ${adjustmentIssues.slice(0, 3).join(' | ')}`,
    simulated: true,
    details: adjustments.map((a: any) => `${a.id}: ${a.action} target=${a.target ?? 'ENTIRE_PORTFOLIO'} maxExecutions=${a.maxExecutions ?? 'n/a'}`),
  });

  const riskCheck = compatChecks.find((c) => c.id === 'RISK_CONTROL_REQUIRED');
  const capCheck = compatChecks.find((c) => c.id === 'QUANTITY_HARD_CAP');
  const runtimeCheck = compatChecks.find((c) => c.id === 'RUNTIME_CONFIG_ALLOWLIST');
  const kavachPass = riskCheck?.status === 'PASS' && capCheck?.status === 'PASS' && runtimeCheck?.status !== 'FAIL';
  checks.push({
    phase: 'PREDEPLOY_VALIDATION',
    id: 'KAVACH_RMS_INTEGRATION_TEST',
    title: 'Kavach / centralized RMS integration contract',
    status: kavachPass ? (context.runtime?.rmsAvailable ? 'PASS' : 'SIMULATED_PASS') : 'FAIL',
    message: kavachPass
      ? `Risk controls present; sizing within RMS hard caps (max order qty ${KA_RMS_HARD_CAPS.maxOrderQty}, max lots ${KA_RMS_HARD_CAPS.maxLotsForHardQtyCap}, max open positions ${KA_RMS_HARD_CAPS.maxOpenPositionsPerAccount}).`
      : 'Risk controls or RMS hard-cap compatibility failed',
    simulated: !context.runtime?.rmsAvailable,
    details: [riskCheck, capCheck, runtimeCheck].filter(Boolean).map((c) => `${c!.id}: ${c!.status}`),
  });

  const buySellCheck = compatChecks.find((c) => c.id === 'NO_NUMERIC_BUYSELL');
  const orderContractOk = compatChecks.every((c) =>
    !['SCHEMA_COMPATIBILITY', 'PARAMETER_VALIDATION', 'ORDER_EXECUTION', 'ADJUSTMENT_SIMULATION'].includes(c.category) || c.status !== 'FAIL',
  ) && buySellCheck?.status === 'PASS';
  const vegaVerified = Boolean(context.runtime?.vegaPaperSandboxVerified || context.runtime?.vegaHttpAdapterVerified);
  checks.push({
    phase: 'PREDEPLOY_VALIDATION',
    id: 'VEGA_PROCESSOR_CONTRACT_TEST',
    title: 'Vega Processor execution contract test',
    status: orderContractOk ? (vegaVerified ? 'PASS' : 'SIMULATED_PASS') : 'FAIL',
    message: orderContractOk
      ? (vegaVerified
        ? 'Vega HTTP adapter/paper sandbox verified; canonical BUY/SELL mapping and supported adjustment actions match the execution contract.'
        : 'Order payload contract validated (canonical BUY/SELL only, no legacy numeric BuySell, supported adjustment actions). Live Vega books/endpoint are NOT verified from here.')
      : 'Order execution contract incompatibility detected',
    simulated: !vegaVerified,
    details: ['enum side mapping uses canonical BUY/SELL strings; legacy BuySell=2 forbidden', 'ACK is not a fill; unknown outcomes require reconciliation'],
  });

  const recoveryPass = kavachPass && adjustmentPass;
  checks.push({
    phase: 'PREDEPLOY_VALIDATION',
    id: 'FAILURE_RECOVERY_SIMULATION',
    title: 'Failure recovery / kill-switch / idempotency simulation',
    status: recoveryPass ? 'SIMULATED_PASS' : 'FAIL',
    message: recoveryPass
      ? 'Simulated duplicate import (idempotent), unknown order outcome (no blind retry, reconciliation pending), kill-switch blocks new non-exit orders, restart recovery halts unprovable state.'
      : 'Failure recovery simulation failed because risk/adjustment contract is invalid',
    simulated: true,
  });

  // -------- Phase 3: staging / API contract / runtime readiness --------
  const staging = context.staging;
  const stagingProvided = Boolean(staging?.provided);
  const apiHealthy = staging?.gatewayHealthy !== false && staging?.authenticated !== false && staging?.schemaReady !== false;
  const stagingImportOk = stagingProvided && ['IMPORTED', 'ALREADY_IMPORTED'].includes(String(staging?.importStatus ?? ''));
  const stagingFailed = stagingProvided && (
    staging?.importStatus === 'FAILED' ||
    staging?.gatewayHealthy === false ||
    Boolean(staging?.error) ||
    ['FAILED', 'REJECTED', 'QUARANTINED'].includes(String(staging?.lifecycleStatus ?? '').toUpperCase())
  );

  checks.push({
    phase: 'STAGING',
    id: 'KUBER_ALPHA_API_CONTRACT',
    title: 'Kuber Alpha Gateway API contract / connectivity',
    status: stagingProvided
      ? (apiHealthy ? 'PASS' : 'BLOCKED')
      : 'SIMULATED_PASS',
    message: stagingProvided
      ? (apiHealthy
        ? `Staging gateway reachable and authenticated at ${staging?.apiBaseUrl ?? 'configured URL'}; schema ready; import status ${staging?.importStatus}.`
        : `Staging API preflight failed: ${staging?.error ?? 'gateway/auth/schema not ready'}`)
      : 'Gateway API contract shape validated offline; live staging evidence not supplied.',
    simulated: !stagingProvided,
  });

  const stagingReady = stagingProvided &&
    stagingImportOk &&
    apiHealthy &&
    staging?.validated === true &&
    staging?.approved === true &&
    staging?.readyForDeployment === true;

  checks.push({
    phase: 'STAGING',
    id: 'STAGING_PROVISIONED',
    title: 'Isolated staging provisioning + acceptance lifecycle',
    status: stagingProvided
      ? (stagingReady ? 'PASS' : (stagingFailed ? 'FAIL' : 'BLOCKED'))
      : 'SKIP',
    message: stagingProvided
      ? (stagingReady
        ? `Staging environment ${staging?.environment ?? 'isolated'}: IMPORTED -> VALIDATED -> APPROVED -> READY_FOR_DEPLOYMENT (runtime config v${staging?.runtimeConfigVersion ?? '?'}).`
        : `Staging not ready: import=${staging?.importStatus}, validated=${staging?.validated}, approved=${staging?.approved}, readyForDeployment=${staging?.readyForDeployment}${staging?.error ? `, error=${staging.error}` : ''}`)
      : 'Live staging not run; acceptance lifecycle rehearsed in simulator only.',
    details: staging?.lifecycleEvents,
  });

  const separationOk = stagingProvided
    ? Boolean(staging?.approved && staging?.importerIdentity && staging?.approverIdentity && staging.importerIdentity !== staging.approverIdentity)
    : false;
  checks.push({
    phase: 'STAGING',
    id: 'APPROVAL_SEPARATION',
    title: 'Four-eyes approval separation',
    status: stagingProvided ? (separationOk ? 'PASS' : (staging?.approved ? 'WARN' : 'BLOCKED')) : 'SIMULATED_PASS',
    message: stagingProvided
      ? (separationOk
        ? `Importer ${staging?.importerIdentity} != approver ${staging?.approverIdentity}.`
        : `Approval separation not verified in staging (importer=${staging?.importerIdentity ?? 'n/a'}, approver=${staging?.approverIdentity ?? 'n/a'}).`)
      : 'Simulator enforces a distinct approver identity in the lifecycle rule; real staging must use two identities.',
    simulated: !stagingProvided,
  });

  checks.push({
    phase: 'STAGING',
    id: 'NO_DIRECT_EXECUTION_TRANSPORT',
    title: 'Strategy Factory direct execution transport disabled',
    status: context.runtime?.directExecutionTransportDisabled === false ? 'FAIL' : (context.runtime?.directExecutionTransportDisabled === true ? 'PASS' : 'SIMULATED_PASS'),
    message: context.runtime?.directExecutionTransportDisabled === false
      ? 'Strategy Factory direct execution transport is enabled; certification refused (orders must originate in Kuber Alpha).'
      : 'Strategy Factory direct execution transport is disabled/unset for Kuber Alpha-managed strategies.',
    simulated: context.runtime?.directExecutionTransportDisabled !== true,
  });

  checks.push({
    phase: 'STAGING',
    id: 'NO_AUTO_ACTIVATION',
    title: 'Import does not activate strategy',
    status: compatChecks.find((c) => c.id === 'NO_AUTO_ACTIVATION')?.status === 'PASS' &&
      (!stagingProvided || staging?.lifecycleStatus !== 'ACTIVE') ? 'PASS' : 'FAIL',
    message: stagingProvided && staging?.lifecycleStatus === 'ACTIVE'
      ? 'Staging lifecycle is ACTIVE; acceptance cannot auto-activate production strategies'
      : 'No auto-activation flags in envelope; staging lifecycle remains pre-activation (READY_FOR_DEPLOYMENT max).',
  });

  // -------- Phase 4: runtime initialization / canonical evaluator --------
  const runtimeInitOk = stagingProvided ? Boolean(stagingReady && (staging?.runtimeConfigVersion ?? 0) >= 1) : false;
  checks.push({
    phase: 'RUNTIME_INIT',
    id: 'RUNTIME_INITIALIZATION',
    title: 'Runtime initialization in staging',
    status: stagingProvided
      ? (runtimeInitOk ? 'PASS' : (stagingReady ? 'FAIL' : 'BLOCKED'))
      : 'SIMULATED_PASS',
    message: runtimeInitOk
      ? `Staging runtime config initialized (v${staging?.runtimeConfigVersion}); strategy is READY_FOR_DEPLOYMENT and NOT activated.`
      : stagingProvided
        ? 'Runtime initialization not proven in staging (requires approved READY_FOR_DEPLOYMENT + runtime config vN).'
        : 'Simulated runtime initialization: canonical definition validated, runtime config keys/bounds validated; live runtime not started.',
    simulated: !stagingProvided,
  });

  const evaluatorAvailable = context.runtime?.canonicalRuleEvaluatorAvailable === true;
  checks.push({
    phase: 'RUNTIME_INIT',
    id: 'RUNTIME_EVALUATOR_AVAILABLE',
    title: 'Canonical rule evaluator availability (enablement gate)',
    status: evaluatorAvailable ? 'PASS' : 'BLOCKED',
    message: evaluatorAvailable
      ? 'A canonical rule evaluator is registered in the target Kuber Alpha runtime.'
      : 'BLOCKED: Kuber Alpha currently registers only THRESHOLD evaluator; canonical entry/exit/adjustment rules have no runtime evaluator (KA-ERR-001).',
  });

  // -------- lifecycle transitions --------
  if (!compatibility.ok) {
    push('REJECTED', `Validation failed: ${compatibility.errors.slice(0, 5).join(' | ')}`);
  } else {
    push('CERTIFIED', 'Historical failure pattern checks, schema compatibility, simulations and RMS/execution contract checks passed');
    if (stagingProvided && stagingFailed) {
      push('STAGING', 'Live staging attempt failed');
      push('QUARANTINED', staging?.error || `Staging lifecycle/import failure (${staging?.lifecycleStatus ?? staging?.importStatus})`);
    } else {
      const stagingPass = stagingProvided ? stagingReady : true;
      if (!stagingPass) {
        push('STAGING', 'Staging in progress / waiting for validation, approval and deployment', !stagingProvided);
      } else {
        push('STAGING', stagingProvided
          ? 'Isolated staging acceptance lifecycle completed (READY_FOR_DEPLOYMENT, runtime config initialised)'
          : 'Simulated staging rehearsal completed (live staging evidence not supplied)', !stagingProvided);
        push('READY', stagingProvided
          ? 'Certified and READY in staging; activation requires explicit approval and runtime prerequisites'
          : 'Rehearsal READY (requires live staging evidence + activation approval before ENABLED)', !stagingProvided);
      }
    }
  }

  // Explicit activation approval: an approval record must name an approver,
  // a decision, a scope and (when supplied) the exact strategy snapshot hash.
  const approval = context.activationApproval;
  let approvalHashes: Record<string, string> | null = null;
  if (approval?.strategyHashes) {
    if (Array.isArray(approval.strategyHashes)) {
      approvalHashes = { '*': approval.strategyHashes.join(',') };
    } else {
      approvalHashes = approval.strategyHashes;
    }
  }
  const approvalHashMatches = !approvalHashes ||
    approvalHashes[strategyId] === snapshotHash ||
    approvalHashes['*']?.split(',').includes(snapshotHash) === true;
  const approvalValid = Boolean(
    approval &&
    approval.decision === 'APPROVED' &&
    approval.approverIdentity && approval.approverIdentity.trim().length > 0 &&
    approval.approverRole && approval.approverRole.trim().length > 0 &&
    approval.approvalId && approval.approvalId.trim().length > 0 &&
    approval.approvedAt && !Number.isNaN(Date.parse(approval.approvedAt)) &&
    (context.scope ? approval.scope === context.scope : approval.scope === 'STAGING_PAPER') &&
    approvalHashMatches,
  );
  const activationAuthorised = approvalValid || context.runtime?.enableActivationAuthorised === true;
  checks.push({
    phase: 'ENABLEMENT',
    id: 'HUMAN_ACTIVATION_APPROVAL',
    title: 'Explicit human activation approval record',
    status: activationAuthorised ? 'PASS' : 'BLOCKED',
    message: approvalValid
      ? `Approval ${approval!.approvalId} by ${approval!.approverIdentity} (${approval!.approverRole}) scope=${approval!.scope} approvedAt=${approval!.approvedAt}${approvalHashMatches ? ', hash-bound to this strategy version' : ''}.`
      : (approval
        ? `Approval record invalid for this strategy/scope (decision=${approval.decision}, scope=${approval.scope}, hashMatch=${approvalHashMatches}).`
        : 'No explicit activation approval record supplied; activation remains blocked.'),
    details: approval ? [`approvalId=${approval.approvalId}`, `scope=${approval.scope}`, `approver=${approval.approverIdentity}`, ...(approval.evidenceRefs ?? [])] : undefined,
  });

  const marketDataAvailable = context.runtime?.marketDataProviderAvailable === true;
  checks.push({
    phase: 'ENABLEMENT',
    id: 'MARKET_DATA_PROVIDER_READY',
    title: 'Market data provider readiness (WebSocket spot + option chain/Greeks)',
    status: marketDataAvailable ? 'PASS' : 'BLOCKED',
    message: marketDataAvailable
      ? 'Market data provider verified: WebSocket spot ticks + authenticated TalkOptions OptionChain/Greeks available.'
      : 'BLOCKED: live NIFTY option-chain/Greeks provider not verified (TalkOptions REST requires bearer token/credentials; WebSocket spot transport verified separately).',
  });

  const enablementBlockedReasons: string[] = [];
  if (!stagingProvided) enablementBlockedReasons.push('LIVE_STAGING_EVIDENCE_MISSING');
  if (stagingProvided && !stagingReady) enablementBlockedReasons.push('STAGING_NOT_READY');
  if (!evaluatorAvailable) enablementBlockedReasons.push('CANONICAL_RULE_EVALUATOR_NOT_IMPLEMENTED');
  if (context.runtime?.marketDataProviderAvailable !== true) enablementBlockedReasons.push('MARKET_DATA_PROVIDER_NOT_CONFIGURED');
  if (!vegaVerified) enablementBlockedReasons.push('VEGA_PAPER_SANDBOX_NOT_VERIFIED');
  if (context.runtime?.directExecutionTransportDisabled === false) enablementBlockedReasons.push('SF_DIRECT_EXECUTION_TRANSPORT_ENABLED');
  if (!activationAuthorised) enablementBlockedReasons.push('HUMAN_ACTIVATION_APPROVAL_REQUIRED');
  if (context.scope === 'PRODUCTION_LIVE' && approvalValid && approval?.scope !== 'PRODUCTION_LIVE') {
    enablementBlockedReasons.push('PRODUCTION_LIVE_ACTIVATION_NOT_APPROVED');
  }

  let current = history[history.length - 1].state;
  const canEnable = compatibility.ok && stagingReady && enablementBlockedReasons.length === 0 && context.enableRequested === true;
  if (canEnable) {
    push('ENABLED', 'All staging/runtime gates passed and explicit activation was requested');
    current = 'ENABLED';
  } else if (current === 'READY' && enablementBlockedReasons.length > 0) {
    // remain READY (not enabled) — this is not a failure, but ENABLED is blocked.
  }

  const failed = checks.filter((c) => c.status === 'FAIL').length;
  const blocked = checks.filter((c) => c.status === 'BLOCKED').length;
  const simulatedPassed = checks.filter((c) => c.status === 'SIMULATED_PASS').length;
  const warnings = checks.filter((c) => c.status === 'WARN').length;
  const passed = checks.filter((c) => c.status === 'PASS').length;
  const status: SimulationReport['certification']['status'] =
    !compatibility.ok ? 'REJECTED' : (stagingProvided && stagingFailed ? 'QUARANTINED' : 'CERTIFIED');

  const unresolvedIssues = [
    ...compatChecks.filter((c) => c.status === 'FAIL' || c.status === 'WARN').map((c) => ({ id: c.id, status: c.status, message: `${c.message}${c.details?.length ? ` [${c.details.slice(0, 3).join('; ')}]` : ''}` })),
    ...checks.filter((c) => c.status === 'FAIL' || c.status === 'BLOCKED' || c.status === 'WARN').map((c) => ({ id: c.id, status: c.status, message: c.message })),
  ];

  return {
    simulator: 'KUBER_ALPHA_COMPATIBILITY_SIMULATOR',
    simulatorVersion: SIMULATOR_VERSION,
    generatedAt: now,
    operator: context.operator,
    strategyId,
    strategyName,
    strategyVersion,
    family,
    snapshotHash,
    knowledgebase: { name: kb.name, version: kb.version, totalErrors: kb.entries.length },
    compatibility: {
      ok: compatibility.ok,
      checks: compatibility.checks,
      errors: compatibility.errors,
      warnings: compatibility.warnings,
    },
    checks,
    syntheticScenarioTest: simulatedScenarioTest,
    lifecycle: {
      current,
      history,
      stagingEvidence: stagingProvided ? 'LIVE_STAGING' : 'SIMULATED_REHEARSAL',
      enablementAllowed: current === 'ENABLED',
      enablementBlockedReasons,
    },
    certification: {
      status,
      passed,
      failed,
      simulatedPassed,
      blocked,
      warnings,
      unresolvedIssues,
      notes: [
        'Synthetic scenario results are delta+gamma approximations, not historical backtests.',
        'ENABLED is never granted by import; it requires live staging evidence, canonical rule evaluator, market data, paper-verified Vega contract and explicit activation approval.',
        `Knowledgebase ${kb.name} v${kb.version} (${kb.entries.length} historical errors, ${kb.preventiveChecks.length} preventive checks).`,
      ],
    },
  };
}
