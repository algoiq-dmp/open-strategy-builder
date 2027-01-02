import type { SafetyConfigData } from './strategy-testing.types';

export type SafetyActionType = 'ENTRY' | 'EXIT' | 'PARTIAL_EXIT' | 'STOP_LOSS' | 'ADJUSTMENT' | 'EMERGENCY_EXIT';

export type SafetyOrderStatus =
  | 'INTENT'
  | 'PENDING'
  | 'ACKNOWLEDGED'
  | 'PARTIALLY_FILLED'
  | 'FILLED'
  | 'REJECTED'
  | 'NOT_SENT'
  | 'UNKNOWN'
  | 'CANCELLED';

export interface SafetySignal {
  /** Deterministic key for the market condition/signal (used for deduplication). */
  key?: string;
  type: SafetyActionType;
  quantity?: number;
  priority?: number;
  sequence?: number;
  /** Arbitrary metadata for logs. */
  meta?: Record<string, unknown>;
}

export interface SafetyOrderRecord {
  idempotencyKey: string;
  type: SafetyActionType;
  quantity: number;
  status: SafetyOrderStatus;
  signalKey: string;
  retries: number;
  createdAtMs: number;
  submittedAtMs: number | null;
  ackedAtMs: number | null;
  terminalAtMs: number | null;
  filledQty: number;
  fillApplied: boolean;
  lastReason?: string;
}

export interface SafetyDecision {
  allowed: boolean;
  reason: string;
  order: SafetyOrderRecord | null;
  priority: number;
  signalKey: string;
  type: SafetyActionType;
  timestampMs: number;
}

export interface StrategySafetyState {
  enabled: boolean;
  emergencyStopped: boolean;
  stopped: boolean;
  stopReason: string | null;
  circuitBreakerFrozen: boolean;
  freezeReason: string | null;
  consecutiveFailures: number;
  dataConnected: boolean;
  dataTimestampMs: number | null;
  openPositions: number;
  positionUnits: number;
  realizedPnl: number;
  unrealizedPnl: number;
  expectedPosition: number;
  actualBrokerPosition: number | null;
  positionMismatch: boolean;
  entryLock: boolean;
  exitLock: boolean;
  entryCount: number;
  exitCount: number;
  ordersSubmittedToday: number;
  lastActionAtMs: number | null;
  orderTimestampsMs: number[];
  orders: SafetyOrderRecord[];
  signals: Array<{ key: string; orderKey: string; acceptedAtMs: number }>;
}

export interface SafetyEngineSnapshot extends StrategySafetyState {
  snapshotVersion: 1;
  clockMs: number;
}

const ACTION_PRIORITY: Record<SafetyActionType, number> = {
  STOP_LOSS: 100,
  EMERGENCY_EXIT: 95,
  EXIT: 80,
  PARTIAL_EXIT: 70,
  ADJUSTMENT: 60,
  ENTRY: 10,
};

export function signalPriority(signal: Pick<SafetySignal, 'type' | 'priority'>): number {
  if (typeof signal.priority === 'number' && Number.isFinite(signal.priority)) return signal.priority;
  return ACTION_PRIORITY[signal.type] ?? 0;
}

/**
 * Risk-reducing actions must not be blocked by gates intended to prevent new risk
 * (stale/disconnected data, disabled/stopped/emergency-stop, circuit breaker,
 * max-quantity cap). Position mismatch still blocks all actions until reconciled.
 */
export function isRiskReducingSafetyAction(actionType: SafetyActionType): boolean {
  return actionType === 'STOP_LOSS' || actionType === 'EMERGENCY_EXIT' || actionType === 'EXIT' || actionType === 'PARTIAL_EXIT';
}

export function computeOrderIdempotencyKey(
  strategyId: string,
  signalKey: string,
  type: SafetyActionType,
  sequence: number,
): string {
  return `${strategyId}:${type}:${signalKey}:${sequence}`;
}

function parseHhMm(value: string): number {
  const [h, m] = value.split(':').map((x) => Number(x));
  return h * 60 + m;
}

/** IST (UTC+05:30) minutes since midnight, independent of host timezone. */
export function istMinutes(nowMs: number): number {
  const d = new Date(nowMs + 330 * 60_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

export function istClock(nowMs: number): string {
  const m = istMinutes(nowMs);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/**
 * Deterministic order execution safety state machine for one strategy.
 *
 * It is the executable safety layer required by Stage 4: signal deduplication,
 * idempotency keys, entry/exit locks, retry-after-safe-rejection only, broker
 * timeout/reconciliation handling, cooldown, daily order limits, frequency
 * limits, circuit breaker, quantity validation, position mismatch detection,
 * stale/disconnected data gates, stopped/disabled gates, deterministic signal
 * prioritisation and restart snapshots. Cooldown is one rule among many — the
 * state machine, idempotency and reconciliation are authoritative.
 */
export class StrategySafetyEngine {
  private readonly config: SafetyConfigData;
  private readonly strategyId: string;
  private clockMs: number;
  private state: StrategySafetyState;

  constructor(config: SafetyConfigData, options?: { strategyId?: string; nowMs?: number; snapshot?: SafetyEngineSnapshot }) {
    this.config = config;
    this.strategyId = options?.strategyId ?? config.strategyId ?? 'STRATEGY';
    this.clockMs = options?.nowMs ?? Date.now();
    if (options?.snapshot) {
      this.restore(options.snapshot);
    } else {
      this.state = {
        enabled: true,
        emergencyStopped: Boolean(config.emergencyStopped),
        stopped: false,
        stopReason: null,
        circuitBreakerFrozen: false,
        freezeReason: null,
        consecutiveFailures: 0,
        dataConnected: true,
        dataTimestampMs: this.clockMs,
        openPositions: 0,
        positionUnits: 0,
        realizedPnl: 0,
        unrealizedPnl: 0,
        expectedPosition: 0,
        actualBrokerPosition: null,
        positionMismatch: false,
        entryLock: false,
        exitLock: false,
        entryCount: 0,
        exitCount: 0,
        ordersSubmittedToday: 0,
        lastActionAtMs: null,
        orderTimestampsMs: [],
        orders: [],
        signals: [],
      };
    }
  }

  getConfig(): SafetyConfigData {
    return { ...this.config };
  }

  getStatus(nowMs = this.clockMs): StrategySafetyState & { dataFresh: boolean; dataAgeSeconds: number | null } {
    const age = this.dataAgeSeconds(nowMs);
    return {
      ...this.state,
      orders: this.state.orders.map((o) => ({ ...o })),
      signals: this.state.signals.map((s) => ({ ...s })),
      orderTimestampsMs: [...this.state.orderTimestampsMs],
      dataFresh: this.state.dataConnected && age !== null && age <= this.config.maxDataAgeSeconds,
      dataAgeSeconds: age,
    };
  }

  snapshot(nowMs = this.clockMs): SafetyEngineSnapshot {
    this.clockMs = nowMs;
    return {
      snapshotVersion: 1,
      clockMs: this.clockMs,
      ...this.state,
      orders: this.state.orders.map((o) => ({ ...o })),
      signals: this.state.signals.map((s) => ({ ...s })),
      orderTimestampsMs: [...this.state.orderTimestampsMs],
    };
  }

  restore(snapshot: SafetyEngineSnapshot): void {
    this.state = {
      enabled: snapshot.enabled,
      emergencyStopped: snapshot.emergencyStopped,
      stopped: snapshot.stopped,
      stopReason: snapshot.stopReason ?? null,
      circuitBreakerFrozen: snapshot.circuitBreakerFrozen,
      freezeReason: snapshot.freezeReason ?? null,
      consecutiveFailures: snapshot.consecutiveFailures,
      dataConnected: snapshot.dataConnected,
      dataTimestampMs: snapshot.dataTimestampMs,
      openPositions: snapshot.openPositions,
      positionUnits: snapshot.positionUnits,
      realizedPnl: Number(snapshot.realizedPnl ?? 0),
      unrealizedPnl: Number(snapshot.unrealizedPnl ?? 0),
      expectedPosition: snapshot.expectedPosition,
      actualBrokerPosition: snapshot.actualBrokerPosition,
      positionMismatch: snapshot.positionMismatch,
      entryLock: snapshot.entryLock,
      exitLock: snapshot.exitLock,
      entryCount: snapshot.entryCount,
      exitCount: snapshot.exitCount,
      ordersSubmittedToday: snapshot.ordersSubmittedToday,
      lastActionAtMs: snapshot.lastActionAtMs,
      orderTimestampsMs: [...(snapshot.orderTimestampsMs ?? [])],
      orders: (snapshot.orders ?? []).map((o) => ({ ...o })),
      signals: (snapshot.signals ?? []).map((s) => ({ ...s })),
    };
    this.clockMs = snapshot.clockMs;
  }

  setMarketData(connected: boolean, timestampMs: number | null, nowMs = this.clockMs): void {
    this.clockMs = nowMs;
    this.state.dataConnected = connected;
    this.state.dataTimestampMs = timestampMs;
  }

  /** Updates strategy-level P&L (currency) used by the individual max-loss limit. */
  updatePnl(input: { realizedPnl?: number; unrealizedPnl?: number }): { totalPnl: number; maxLossBreached: boolean } {
    if (typeof input.realizedPnl === 'number' && Number.isFinite(input.realizedPnl)) this.state.realizedPnl = input.realizedPnl;
    if (typeof input.unrealizedPnl === 'number' && Number.isFinite(input.unrealizedPnl)) this.state.unrealizedPnl = input.unrealizedPnl;
    return { totalPnl: this.state.realizedPnl + this.state.unrealizedPnl, maxLossBreached: this.isMaxLossBreached() };
  }

  getTotalPnl(): number {
    return this.state.realizedPnl + this.state.unrealizedPnl;
  }

  isMaxLossBreached(): boolean {
    if (!(this.config.maxLossAmount > 0)) return false;
    return this.getTotalPnl() <= -Math.abs(this.config.maxLossAmount);
  }

  isPastExitDeadline(nowMs = this.clockMs): boolean {
    return istMinutes(nowMs) >= parseHhMm(this.config.exitDeadline);
  }

  setStrategyEnabled(enabled: boolean): void {
    this.state.enabled = enabled;
  }

  stopStrategy(reason = 'STRATEGY_STOPPED'): void {
    this.state.stopped = true;
    this.state.stopReason = reason;
  }

  emergencyStop(reason = 'EMERGENCY_STOP'): void {
    this.state.emergencyStopped = true;
    this.state.stopReason = reason;
  }

  resetEmergencyStop(): void {
    this.state.emergencyStopped = false;
    this.state.stopReason = null;
    this.state.stopped = false;
  }

  triggerCircuitBreaker(reason = 'CIRCUIT_BREAKER'): void {
    this.state.circuitBreakerFrozen = true;
    this.state.freezeReason = reason;
  }

  resetCircuitBreaker(): void {
    this.state.circuitBreakerFrozen = false;
    this.state.freezeReason = null;
    this.state.consecutiveFailures = 0;
  }

  reconcilePositions(expected: number, actual: number): { mismatch: boolean } {
    this.state.expectedPosition = expected;
    this.state.actualBrokerPosition = actual;
    this.state.positionMismatch = expected !== actual;
    if (this.state.positionMismatch) {
      // Actual broker position is the source of truth for blocking; do not silently rewrite.
      this.state.expectedPosition = expected;
    }
    return { mismatch: this.state.positionMismatch };
  }

  resolvePositionMismatch(actualBrokerPosition: number): void {
    this.state.actualBrokerPosition = actualBrokerPosition;
    this.state.expectedPosition = actualBrokerPosition;
    this.state.positionUnits = Math.max(0, Math.abs(actualBrokerPosition));
    this.state.openPositions = this.state.positionUnits > 0 ? Math.max(1, this.state.openPositions) : 0;
    this.state.positionMismatch = false;
  }

  private dataAgeSeconds(nowMs: number): number | null {
    if (this.state.dataTimestampMs === null || !Number.isFinite(this.state.dataTimestampMs)) return null;
    return Math.max(0, (nowMs - this.state.dataTimestampMs) / 1000);
  }

  private preConditions(actionType: SafetyActionType, nowMs: number): string | null {
    // A position mismatch means our expected position differs from the broker; until it is
    // reconciled no action (including exits) is allowed (existing safety policy).
    if (this.state.positionMismatch) return 'POSITION_MISMATCH';
    // Exits/stop-loss/emergency exits reduce risk and must remain possible even when the
    // strategy is stopped/disabled/emergency-stopped, the circuit breaker is frozen, or
    // market data is stale/disconnected. Only new risk-increasing actions are gated.
    if (isRiskReducingSafetyAction(actionType)) return null;
    if (!this.state.enabled) return 'STRATEGY_DISABLED';
    if (this.state.emergencyStopped) return 'EMERGENCY_STOPPED';
    if (this.state.stopped) return 'STRATEGY_STOPPED';
    if (this.state.circuitBreakerFrozen) return 'CIRCUIT_BREAKER_FROZEN';
    if (!this.state.dataConnected) return 'DATA_DISCONNECTED';
    const age = this.dataAgeSeconds(nowMs);
    if (age === null) return 'DATA_TIMESTAMP_MISSING';
    if (age > this.config.maxDataAgeSeconds) return 'STALE_DATA';
    // Individual strategy-level max loss: block new risk-increasing actions, allow risk-reducing exits.
    if ((actionType === 'ENTRY' || actionType === 'ADJUSTMENT') && this.isMaxLossBreached()) return 'MAX_LOSS_EXCEEDED';
    return null;
  }

  private validateQuantity(quantity: unknown, options?: { allowAboveMax?: boolean }): { ok: boolean; quantity: number; reason: string } {
    const q = Number(quantity);
    if (!Number.isFinite(q) || !Number.isInteger(q) || q <= 0) {
      return { ok: false, quantity: q, reason: 'QUANTITY_INVALID' };
    }
    if (!options?.allowAboveMax && q > this.config.maxQuantity) {
      return { ok: false, quantity: q, reason: 'MAX_QUANTITY_EXCEEDED' };
    }
    return { ok: true, quantity: q, reason: '' };
  }

  private countRecentOrders(nowMs: number): number {
    const cutoff = nowMs - 60_000;
    this.state.orderTimestampsMs = this.state.orderTimestampsMs.filter((t) => t > cutoff);
    return this.state.orderTimestampsMs.length;
  }

  private inEntryWindow(nowMs: number): boolean {
    const minute = istMinutes(nowMs);
    return minute >= parseHhMm(this.config.entryWindowStart) && minute <= parseHhMm(this.config.entryWindowEnd);
  }

  private cooldownCheck(actionType: SafetyActionType, nowMs: number): string | null {
    // All risk-reducing exits (STOP_LOSS, EMERGENCY_EXIT, EXIT, PARTIAL_EXIT) bypass
    // cooldown so a position can always be reduced/reconciled promptly; cooldown gates
    // only new risk-increasing actions (ENTRY, ADJUSTMENT).
    if (isRiskReducingSafetyAction(actionType)) return null;
    if (this.config.cooldownSeconds <= 0) return null;
    if (this.state.lastActionAtMs === null) return null;
    if (nowMs - this.state.lastActionAtMs < this.config.cooldownSeconds * 1000) return 'COOLDOWN_ACTIVE';
    return null;
  }

  private findOrder(key: string): SafetyOrderRecord | undefined {
    return this.state.orders.find((o) => o.idempotencyKey === key);
  }

  private nextOrderIdempotencyKey(signalKey: string, type: SafetyActionType): string {
    return computeOrderIdempotencyKey(this.strategyId, signalKey, type, this.state.orders.length + 1);
  }

  private blocked(signal: SafetySignal, signalKey: string, reason: string, nowMs: number, order: SafetyOrderRecord | null = null): SafetyDecision {
    return {
      allowed: false,
      reason,
      order,
      priority: signalPriority(signal),
      signalKey,
      type: signal.type,
      timestampMs: nowMs,
    };
  }

  acceptSignal(signal: SafetySignal, nowMs = this.clockMs): SafetyDecision {
    this.clockMs = nowMs;
    const signalKey = signal.key ?? `${signal.type}:${signal.sequence ?? 0}:${Math.floor(nowMs / 1000)}`;
    const priority = signalPriority(signal);

    const precondition = this.preConditions(signal.type, nowMs);
    if (precondition) return this.blocked(signal, signalKey, precondition, nowMs);

    if (this.config.duplicateProtection && this.state.signals.some((s) => s.key === signalKey)) {
      return this.blocked(signal, signalKey, 'DUPLICATE_SIGNAL', nowMs);
    }

    const isEntry = signal.type === 'ENTRY';
    const isExitLike = signal.type === 'EXIT' || signal.type === 'PARTIAL_EXIT' || signal.type === 'STOP_LOSS' || signal.type === 'EMERGENCY_EXIT';
    const isRiskExit = signal.type === 'STOP_LOSS' || signal.type === 'EMERGENCY_EXIT';

    if (isEntry) {
      if (!this.inEntryWindow(nowMs)) return this.blocked(signal, signalKey, 'OUTSIDE_ENTRY_WINDOW', nowMs);
      // Mandatory exit deadline: no new entries after the deadline; exits remain allowed.
      if (this.isPastExitDeadline(nowMs)) return this.blocked(signal, signalKey, 'EXIT_DEADLINE_PASSED', nowMs);
      // Re-entry rules apply to entering again after a prior exit (not to additional
      // concurrent entries, which are governed by maxEntries/maxOpenPositions/locks).
      if (this.state.exitCount >= 1) {
        const rr = (this.config.reentryRule ?? null) as Record<string, any> | null;
        if (rr && rr.enabled === false) {
          return this.blocked(signal, signalKey, 'REENTRY_NOT_ALLOWED', nowMs);
        }
        if (rr && typeof rr.maxReentries === 'number' && Number.isFinite(rr.maxReentries) && this.state.entryCount >= 1 + Math.max(0, Math.floor(rr.maxReentries))) {
          return this.blocked(signal, signalKey, 'REENTRY_LIMIT_REACHED', nowMs);
        }
      }
      if (this.state.entryLock) return this.blocked(signal, signalKey, 'ENTRY_LOCK_ACTIVE', nowMs);
      if (this.state.openPositions >= this.config.maxOpenPositions) {
        return this.blocked(signal, signalKey, 'MAX_OPEN_POSITIONS', nowMs);
      }
      if (this.state.entryCount >= this.config.maxEntries) {
        return this.blocked(signal, signalKey, 'MAX_ENTRIES_REACHED', nowMs);
      }
    }

    if (isExitLike) {
      if (this.state.exitLock) return this.blocked(signal, signalKey, 'EXIT_LOCK_ACTIVE', nowMs);
      if (this.state.positionUnits <= 0 || this.state.openPositions <= 0) {
        return this.blocked(signal, signalKey, 'NO_OPEN_POSITION', nowMs);
      }
    }

    if (signal.type === 'ADJUSTMENT') {
      if (this.isPastExitDeadline(nowMs)) return this.blocked(signal, signalKey, 'EXIT_DEADLINE_PASSED', nowMs);
      if (this.state.entryLock || this.state.exitLock) return this.blocked(signal, signalKey, 'ACTION_LOCK_ACTIVE', nowMs);
      if (this.state.positionUnits <= 0) return this.blocked(signal, signalKey, 'NO_OPEN_POSITION', nowMs);
    }

    // Risk-reducing exits (including a full stop-loss/exit of a position larger than
    // maxQuantity after restore/limit changes) are never blocked by the max-quantity cap.
    const quantityCheck = this.validateQuantity(
      signal.quantity ?? (isExitLike ? Math.max(1, this.state.positionUnits) : 1),
      { allowAboveMax: isExitLike },
    );
    if (!quantityCheck.ok) return this.blocked(signal, signalKey, quantityCheck.reason, nowMs);
    let quantity = quantityCheck.quantity;
    if (signal.type === 'EXIT' || signal.type === 'STOP_LOSS' || signal.type === 'EMERGENCY_EXIT') {
      quantity = Math.max(1, this.state.positionUnits);
    } else if (signal.type === 'PARTIAL_EXIT') {
      if (quantity >= this.state.positionUnits) quantity = Math.max(1, this.state.positionUnits - 1);
      if (quantity <= 0) return this.blocked(signal, signalKey, 'PARTIAL_EXIT_SIZE_INVALID', nowMs);
    }

    if (!isRiskExit) {
      const cd = this.cooldownCheck(signal.type, nowMs);
      if (cd) return this.blocked(signal, signalKey, cd, nowMs);
    }
    if (this.state.ordersSubmittedToday >= this.config.maxOrdersPerDay) {
      return this.blocked(signal, signalKey, 'MAX_ORDERS_PER_DAY', nowMs);
    }
    if (this.countRecentOrders(nowMs) >= this.config.maxOrderFrequencyPerMinute) {
      return this.blocked(signal, signalKey, 'MAX_ORDER_FREQUENCY', nowMs);
    }

    const idempotencyKey = this.nextOrderIdempotencyKey(signalKey, signal.type);
    const order: SafetyOrderRecord = {
      idempotencyKey,
      type: signal.type,
      quantity,
      status: 'INTENT',
      signalKey,
      retries: 0,
      createdAtMs: nowMs,
      submittedAtMs: null,
      ackedAtMs: null,
      terminalAtMs: null,
      filledQty: 0,
      fillApplied: false,
    };
    this.state.orders.push(order);
    if (this.config.duplicateProtection) {
      this.state.signals.push({ key: signalKey, orderKey: idempotencyKey, acceptedAtMs: nowMs });
    }
    if (isEntry) {
      this.state.entryCount += 1;
      this.state.entryLock = true;
    } else if (isExitLike) {
      this.state.exitLock = true;
      this.state.exitCount += 1;
    }
    return {
      allowed: true,
      reason: 'ACCEPTED',
      order: { ...order },
      priority,
      signalKey,
      type: signal.type,
      timestampMs: nowMs,
    };
  }

  /** Applies an incremental fill (delta) exactly once; cumulative fill is tracked on the order. */
  private applyFill(order: SafetyOrderRecord, additionalQty: number, nowMs: number): void {
    const remaining = Math.max(0, order.quantity - order.filledQty);
    if (remaining <= 0) return;
    const firstFillForOrder = order.filledQty === 0;
    const qty = Math.max(1, Math.min(remaining, Math.floor(additionalQty)));
    order.filledQty += qty;
    order.fillApplied = order.filledQty > 0;
    if (order.type === 'ENTRY') {
      this.state.positionUnits += qty;
      // A partially filled entry still opens exactly one position, not one per fill event.
      if (firstFillForOrder) {
        this.state.openPositions = Math.max(1, Math.min(this.config.maxOpenPositions, this.state.openPositions + 1));
      }
    } else if (order.type === 'EXIT' || order.type === 'STOP_LOSS' || order.type === 'EMERGENCY_EXIT' || order.type === 'PARTIAL_EXIT') {
      this.state.positionUnits = Math.max(0, this.state.positionUnits - qty);
      if (this.state.positionUnits === 0) this.state.openPositions = 0;
    } else if (order.type === 'ADJUSTMENT') {
      // Adjustments are not expected to change net position here.
    }
    this.state.expectedPosition = this.state.positionUnits;
    void nowMs;
  }

  private releaseLocksFor(order: SafetyOrderRecord): void {
    if (order.type === 'ENTRY') this.state.entryLock = false;
    else if (order.type === 'EXIT' || order.type === 'PARTIAL_EXIT' || order.type === 'STOP_LOSS' || order.type === 'EMERGENCY_EXIT') {
      this.state.exitLock = false;
    }
  }

  private recordFailureAndMaybeFreeze(): void {
    this.state.consecutiveFailures += 1;
    if (this.state.consecutiveFailures >= this.config.circuitBreakerThreshold) {
      this.state.circuitBreakerFrozen = true;
      this.state.freezeReason = 'CIRCUIT_BREAKER_CONSECUTIVE_FAILURES';
    }
  }

  private applyOutcome(order: SafetyOrderRecord, outcome: string, nowMs: number, filledQty?: number): SafetyOrderRecord {
    switch (outcome) {
      case 'FILLED':
        order.status = 'FILLED';
        order.terminalAtMs = nowMs;
        order.lastReason = 'FILLED';
        this.applyFill(order, filledQty ?? order.quantity, nowMs);
        this.releaseLocksFor(order);
        this.state.consecutiveFailures = 0;
        break;
      case 'PARTIAL_FILL':
      case 'PARTIALLY_FILLED': {
        const qty = Math.max(1, Math.min(order.quantity - 1, filledQty ?? Math.max(1, Math.floor(order.quantity / 2))));
        order.status = 'PARTIALLY_FILLED';
        order.ackedAtMs = nowMs;
        order.lastReason = 'PARTIALLY_FILLED';
        this.applyFill(order, qty, nowMs);
        // Keep the lock until the remainder is reconciled/completed.
        break;
      }
      case 'ACKNOWLEDGED':
      case 'PENDING':
        order.status = outcome === 'ACKNOWLEDGED' ? 'ACKNOWLEDGED' : 'PENDING';
        order.ackedAtMs = outcome === 'ACKNOWLEDGED' ? nowMs : null;
        order.lastReason = outcome;
        break;
      case 'TIMEOUT':
      case 'UNKNOWN':
        order.status = 'UNKNOWN';
        order.lastReason = 'ACK_TIMEOUT_UNKNOWN';
        this.recordFailureAndMaybeFreeze();
        break;
      case 'REJECTED':
        order.status = 'REJECTED';
        order.lastReason = 'BROKER_REJECTED';
        this.releaseLocksFor(order);
        this.recordFailureAndMaybeFreeze();
        break;
      case 'NOT_SENT':
        order.status = 'NOT_SENT';
        order.lastReason = 'NOT_SENT';
        this.releaseLocksFor(order);
        break;
      default:
        order.lastReason = `UNKNOWN_OUTCOME_${outcome}`;
    }
    return { ...order };
  }

  submitOrder(
    idempotencyKey: string,
    outcome: 'FILLED' | 'PARTIAL_FILL' | 'PARTIALLY_FILLED' | 'ACKNOWLEDGED' | 'PENDING' | 'TIMEOUT' | 'REJECTED' | 'NOT_SENT',
    nowMs = this.clockMs,
    options?: { filledQty?: number },
  ): { ok: boolean; reason: string; order: SafetyOrderRecord | null; state: ReturnType<StrategySafetyEngine['getStatus']> } {
    this.clockMs = nowMs;
    const order = this.findOrder(idempotencyKey);
    if (!order) return { ok: false, reason: 'ORDER_NOT_FOUND', order: null, state: this.getStatus(nowMs) };
    if (order.status !== 'INTENT') {
      return { ok: false, reason: 'ORDER_ALREADY_SUBMITTED_OR_TERMINAL', order: { ...order }, state: this.getStatus(nowMs) };
    }
    const riskReducing = isRiskReducingSafetyAction(order.type);
    if (!riskReducing && this.state.circuitBreakerFrozen) {
      return { ok: false, reason: 'CIRCUIT_BREAKER_FROZEN', order: { ...order }, state: this.getStatus(nowMs) };
    }
    if (!riskReducing && this.state.ordersSubmittedToday >= this.config.maxOrdersPerDay) {
      return { ok: false, reason: 'MAX_ORDERS_PER_DAY', order: { ...order }, state: this.getStatus(nowMs) };
    }
    this.state.ordersSubmittedToday += 1;
    this.state.orderTimestampsMs.push(nowMs);
    this.state.lastActionAtMs = nowMs;
    order.submittedAtMs = nowMs;
    const updated = this.applyOutcome(order, outcome, nowMs, options?.filledQty);
    return { ok: true, reason: updated.status, order: updated, state: this.getStatus(nowMs) };
  }

  /**
   * Explicit broker acknowledgement timeout transition (same as submit TIMEOUT
   * but useful when an order was PENDING/ACKNOWLEDGED and the ack never arrives).
   */
  acknowledgeTimeout(idempotencyKey: string, nowMs = this.clockMs): SafetyOrderRecord | null {
    const order = this.findOrder(idempotencyKey);
    if (!order || ['FILLED', 'REJECTED', 'CANCELLED', 'NOT_SENT'].includes(order.status)) return order ? { ...order } : null;
    order.status = 'UNKNOWN';
    order.lastReason = 'ACK_TIMEOUT_UNKNOWN';
    this.recordFailureAndMaybeFreeze();
    return { ...order };
  }

  retryOrder(
    idempotencyKey: string,
    outcome: 'FILLED' | 'ACKNOWLEDGED' | 'PENDING' | 'TIMEOUT' | 'REJECTED' | 'NOT_SENT' = 'PENDING',
    nowMs = this.clockMs,
  ): { ok: boolean; reason: string; order: SafetyOrderRecord | null; state: ReturnType<StrategySafetyEngine['getStatus']> } {
    this.clockMs = nowMs;
    const order = this.findOrder(idempotencyKey);
    if (!order) return { ok: false, reason: 'ORDER_NOT_FOUND', order: null, state: this.getStatus(nowMs) };
    if (order.status === 'UNKNOWN' || order.status === 'PENDING' || order.status === 'ACKNOWLEDGED' || order.status === 'PARTIALLY_FILLED') {
      return { ok: false, reason: 'ORDER_STATUS_NOT_SAFE_TO_RETRY', order: { ...order }, state: this.getStatus(nowMs) };
    }
    if (order.status !== 'REJECTED' && order.status !== 'NOT_SENT') {
      return { ok: false, reason: 'ORDER_NOT_RETRYABLE', order: { ...order }, state: this.getStatus(nowMs) };
    }
    if (order.retries >= this.config.maxRetries) {
      return { ok: false, reason: 'MAX_RETRIES_REACHED', order: { ...order }, state: this.getStatus(nowMs) };
    }
    const riskReducing = isRiskReducingSafetyAction(order.type);
    if (!riskReducing && this.state.circuitBreakerFrozen) {
      return { ok: false, reason: 'CIRCUIT_BREAKER_FROZEN', order: { ...order }, state: this.getStatus(nowMs) };
    }
    const pre = this.preConditions(order.type, nowMs);
    if (pre) return { ok: false, reason: pre, order: { ...order }, state: this.getStatus(nowMs) };
    if (!riskReducing && this.state.ordersSubmittedToday >= this.config.maxOrdersPerDay) {
      return { ok: false, reason: 'MAX_ORDERS_PER_DAY', order: { ...order }, state: this.getStatus(nowMs) };
    }
    if (this.countRecentOrders(nowMs) >= this.config.maxOrderFrequencyPerMinute) {
      return { ok: false, reason: 'MAX_ORDER_FREQUENCY', order: { ...order }, state: this.getStatus(nowMs) };
    }
    order.retries += 1;
    order.submittedAtMs = nowMs;
    order.lastReason = `RETRY_${order.retries}`;
    this.state.ordersSubmittedToday += 1;
    this.state.orderTimestampsMs.push(nowMs);
    this.state.lastActionAtMs = nowMs;
    if (order.type === 'ENTRY') this.state.entryLock = true;
    else if (order.type !== 'ADJUSTMENT') this.state.exitLock = true;
    const updated = this.applyOutcome(order, outcome, nowMs);
    return { ok: true, reason: updated.status, order: updated, state: this.getStatus(nowMs) };
  }

  reconcileOrder(
    idempotencyKey: string,
    resolution: 'FILLED' | 'ACKNOWLEDGED' | 'REJECTED' | 'NOT_ACCEPTED' | 'CANCELLED' | 'PARTIAL_FILL',
    nowMs = this.clockMs,
    options?: { filledQty?: number },
  ): { ok: boolean; reason: string; order: SafetyOrderRecord | null; state: ReturnType<StrategySafetyEngine['getStatus']> } {
    this.clockMs = nowMs;
    const order = this.findOrder(idempotencyKey);
    if (!order) return { ok: false, reason: 'ORDER_NOT_FOUND', order: null, state: this.getStatus(nowMs) };
    if (order.status === 'FILLED' && resolution === 'FILLED') {
      return { ok: true, reason: 'ALREADY_FILLED_IDEMPOTENT', order: { ...order }, state: this.getStatus(nowMs) };
    }
    if (order.status === 'FILLED' || order.status === 'CANCELLED') {
      return { ok: false, reason: 'ORDER_ALREADY_TERMINAL', order: { ...order }, state: this.getStatus(nowMs) };
    }
    let outcome: string = resolution;
    if (resolution === 'NOT_ACCEPTED') outcome = 'NOT_SENT';
    if (resolution === 'CANCELLED') {
      order.status = 'CANCELLED';
      order.terminalAtMs = nowMs;
      order.lastReason = 'RECONCILED_CANCELLED';
      this.releaseLocksFor(order);
      return { ok: true, reason: 'CANCELLED', order: { ...order }, state: this.getStatus(nowMs) };
    }
    const updated = this.applyOutcome(order, outcome, nowMs, options?.filledQty);
    return { ok: true, reason: updated.status, order: updated, state: this.getStatus(nowMs) };
  }

  reconcileBrokerFill(idempotencyKey: string, filledQty: number, nowMs = this.clockMs): ReturnType<StrategySafetyEngine['reconcileOrder']> {
    const order = this.findOrder(idempotencyKey);
    if (!order) return { ok: false, reason: 'ORDER_NOT_FOUND', order: null, state: this.getStatus(nowMs) };
    if (order.fillApplied && order.status === 'FILLED') {
      return { ok: true, reason: 'ALREADY_FILLED_IDEMPOTENT', order: { ...order }, state: this.getStatus(nowMs) };
    }
    const remaining = Math.max(0, order.quantity - order.filledQty);
    if (remaining <= 0) {
      order.status = 'FILLED';
      order.terminalAtMs = nowMs;
      this.releaseLocksFor(order);
      return { ok: true, reason: 'ALREADY_FULLY_FILLED', order: { ...order }, state: this.getStatus(nowMs) };
    }
    if (filledQty >= remaining) {
      order.status = 'FILLED';
      order.terminalAtMs = nowMs;
      order.lastReason = 'RECONCILED_FILL';
      this.applyFill(order, remaining, nowMs);
      this.releaseLocksFor(order);
      this.state.consecutiveFailures = 0;
    } else {
      order.status = 'PARTIALLY_FILLED';
      order.lastReason = 'RECONCILED_PARTIAL_FILL';
      this.applyFill(order, Math.max(1, filledQty), nowMs);
    }
    return { ok: true, reason: order.status, order: { ...order }, state: this.getStatus(nowMs) };
  }

  /**
   * Deterministic simultaneous-signal handling: highest priority actionable
   * signal runs; all other signals in the same tick are reported blocked so
   * conflicting orders cannot be created.
   */
  processSimultaneousSignals(signals: SafetySignal[], nowMs = this.clockMs): SafetyDecision[] {
    const ordered = [...signals].sort((a, b) => {
      const pa = signalPriority(a);
      const pb = signalPriority(b);
      if (pa !== pb) return pb - pa;
      return (a.sequence ?? 0) - (b.sequence ?? 0);
    });
    const decisions: SafetyDecision[] = [];
    let handled = false;
    for (const signal of ordered) {
      const key = signal.key ?? `${signal.type}:${signal.sequence ?? 0}:${Math.floor(nowMs / 1000)}`;
      if (handled) {
        decisions.push(this.blocked(signal, key, 'LOWER_PRIORITY_OR_CONFLICTING_SIGNAL', nowMs));
        continue;
      }
      const decision = this.acceptSignal(signal, nowMs);
      decisions.push(decision);
      if (decision.allowed) handled = true;
    }
    return decisions;
  }
}

export function prioritizeSignals(signals: SafetySignal[]): SafetySignal[] {
  return [...signals].sort((a, b) => {
    const pa = signalPriority(a);
    const pb = signalPriority(b);
    if (pa !== pb) return pb - pa;
    return (a.sequence ?? 0) - (b.sequence ?? 0);
  });
}
