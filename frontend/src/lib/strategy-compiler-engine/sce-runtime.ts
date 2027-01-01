import type { ExecutionObject, CompilationResult } from "@/lib/strategy-compiler/types";
import type { OptionLeg } from "@/types";

export type RuntimeStatus = "LOADED" | "ACTIVE" | "MONITORING" | "ALERT" | "STOPPED" | "EXITED" | "ERROR";

export interface RuntimeState {
  executionObject: ExecutionObject | null;
  status: RuntimeStatus;
  startedAt: string | null;
  updatedAt: string | null;
  events: RuntimeEvent[];
  currentLegValues: LegValue[];
  alerts: RuntimeAlert[];
}

export interface RuntimeEvent {
  id: string;
  type: "START" | "UPDATE" | "ALERT" | "STOP" | "EXIT" | "ERROR";
  message: string;
  timestamp: string;
  data?: Record<string, unknown>;
}

export interface LegValue {
  legNumber: number;
  action: string;
  side: string;
  entryPrice: number;
  currentPrice: number;
  pnl: number;
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
}

export interface RuntimeAlert {
  id: string;
  severity: "INFO" | "WARNING" | "CRITICAL";
  message: string;
  timestamp: string;
  acknowledged: boolean;
  rule?: string;
}

export interface RuntimeConfig {
  refreshIntervalMs?: number;
  autoAcknowledgeInfo?: boolean;
  maxEvents?: number;
}

const DEFAULT_CONFIG: Required<RuntimeConfig> = {
  refreshIntervalMs: 5000,
  autoAcknowledgeInfo: true,
  maxEvents: 100,
};

export class SceRuntime {
  private state: RuntimeState = {
    executionObject: null,
    status: "LOADED",
    startedAt: null,
    updatedAt: null,
    events: [],
    currentLegValues: [],
    alerts: [],
  };

  private config: Required<RuntimeConfig>;
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private listeners: Array<(state: RuntimeState) => void> = [];

  constructor(config?: RuntimeConfig) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  getState(): RuntimeState {
    return { ...this.state, currentLegValues: [...this.state.currentLegValues] };
  }

  subscribe(listener: (state: RuntimeState) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify(): void {
    const snapshot = this.getState();
    for (const listener of this.listeners) {
      try { listener(snapshot); } catch { }
    }
  }

  private addEvent(type: RuntimeEvent["type"], message: string, data?: Record<string, unknown>): void {
    const event: RuntimeEvent = {
      id: crypto.randomUUID?.() || `evt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      type,
      message,
      timestamp: new Date().toISOString(),
      data,
    };
    this.state.events = [event, ...this.state.events].slice(0, this.config.maxEvents);
    this.state.updatedAt = event.timestamp;
  }

  private addAlert(severity: RuntimeAlert["severity"], message: string, rule?: string): void {
    const alert: RuntimeAlert = {
      id: crypto.randomUUID?.() || `alert-${Date.now()}`,
      severity,
      message,
      timestamp: new Date().toISOString(),
      acknowledged: severity === "INFO" && this.config.autoAcknowledgeInfo,
      rule,
    };
    this.state.alerts.push(alert);
    this.state.status = "ALERT";
    this.addEvent("ALERT", message);
    this.notify();
  }

  load(compilationResult: CompilationResult): void {
    if (!compilationResult.success || !compilationResult.executionObject) {
      this.state.status = "ERROR";
      this.addEvent("ERROR", "Cannot load: compilation failed");
      for (const err of compilationResult.errors) {
        this.addEvent("ERROR", err.message);
      }
      this.notify();
      return;
    }

    this.state.executionObject = compilationResult.executionObject;
    this.state.status = "LOADED";
    this.state.currentLegValues = this.initializeLegValues(compilationResult.executionObject);
    this.addEvent("START", `Strategy "${compilationResult.executionObject.metadata.name}" loaded`);
    this.notify();
  }

  start(): void {
    if (!this.state.executionObject) {
      this.addEvent("ERROR", "Cannot start: no execution object loaded");
      this.notify();
      return;
    }

    this.state.status = "ACTIVE";
    this.state.startedAt = new Date().toISOString();
    this.addEvent("START", "Strategy execution started");

    this.intervalId = setInterval(() => this.tick(), this.config.refreshIntervalMs);
    this.notify();
  }

  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.state.status = "STOPPED";
    this.addEvent("STOP", "Strategy execution stopped");
    this.notify();
  }

  exit(): void {
    this.stop();
    this.state.status = "EXITED";
    this.addEvent("EXIT", "Strategy position exited");
    this.notify();
  }

  acknowledgeAlert(alertId: string): void {
    const alert = this.state.alerts.find((a) => a.id === alertId);
    if (alert) {
      alert.acknowledged = true;
      const unacknowledged = this.state.alerts.filter((a) => !a.acknowledged);
      if (unacknowledged.length === 0) {
        this.state.status = "MONITORING";
      }
      this.notify();
    }
  }

  updateLegValue(legNumber: number, updates: Partial<LegValue>): void {
    const leg = this.state.currentLegValues.find((l) => l.legNumber === legNumber);
    if (leg) {
      Object.assign(leg, updates);
      this.state.updatedAt = new Date().toISOString();
      this.addEvent("UPDATE", `Leg ${legNumber} updated`);
      this.evaluateTriggers();
      this.notify();
    }
  }

  updateAllLegValues(updates: LegValue[]): void {
    for (const update of updates) {
      const existing = this.state.currentLegValues.find((l) => l.legNumber === update.legNumber);
      if (existing) {
        Object.assign(existing, update);
      }
    }
    this.state.updatedAt = new Date().toISOString();
    this.evaluateTriggers();
    this.notify();
  }

  private initializeLegValues(execObj: ExecutionObject): LegValue[] {
    return execObj.legs.map((leg: OptionLeg) => ({
      legNumber: leg.legNumber,
      action: leg.action,
      side: leg.side,
      entryPrice: 0,
      currentPrice: 0,
      pnl: 0,
      delta: 0,
      gamma: 0,
      theta: 0,
      vega: 0,
    }));
  }

  private tick(): void {
    if (!this.state.executionObject) return;
    this.state.updatedAt = new Date().toISOString();
  }

  private riskMetrics(legs: LegValue[]): Record<string, number | null> {
    const sum = (pick: (leg: LegValue) => number) => legs.reduce((total, leg) => total + pick(leg), 0);
    const avgPrice = legs.length > 0 ? sum((leg) => leg.currentPrice) / legs.length : null;
    return {
      delta: sum((leg) => leg.delta),
      gamma: sum((leg) => leg.gamma),
      theta: sum((leg) => leg.theta),
      vega: sum((leg) => leg.vega),
      option_premium: sum((leg) => leg.currentPrice),
      price: avgPrice,
      open: avgPrice,
      high: avgPrice,
      low: avgPrice,
      close: avgPrice,
      pnl: sum((leg) => leg.pnl),
    };
  }

  private evaluateConditionGroup(group: any, metrics: Record<string, number | null>): boolean | null {
    if (!group || typeof group !== "object" || !Array.isArray(group.rules) || group.rules.length === 0) {
      return null;
    }
    if (group.enabled === false) return null;
    const results = group.rules.map((rule: any) => {
      if (rule && Array.isArray(rule.rules)) return this.evaluateConditionGroup(rule, metrics);
      if (!rule || typeof rule !== "object") return null;
      const field = String(rule.field ?? "");
      const category = String(rule.category ?? "");
      const metricsKey =
        category === "PREMIUM" && field === "option_premium" ? "option_premium" : field;
      const left = metrics[metricsKey];
      if (left === undefined || left === null || !Number.isFinite(left)) return null;
      const op = String(rule.operator ?? "");
      if (op === "BETWEEN") {
        const parts = String(rule.value ?? "").split("|").map((p) => Number(p.trim()));
        if (parts.length !== 2 || parts.some((n) => !Number.isFinite(n))) return null;
        return left >= parts[0] && left <= parts[1];
      }
      const raw = rule.value;
      const right = typeof raw === "string" && metrics[raw.trim()] !== undefined
        ? metrics[raw.trim()]
        : Number(raw);
      if (right === null || right === undefined || !Number.isFinite(right)) return null;
      switch (op) {
        case ">": return left > right;
        case "<": return left < right;
        case ">=": return left >= right;
        case "<=": return left <= right;
        case "==": return left === right;
        case "!=": return left !== right;
        default: return null;
      }
    });
    const operator = String(group.operator ?? "AND").toUpperCase();
    if (operator === "NOT") {
      const first = results[0];
      return first === null ? null : !first;
    }
    if (operator === "OR") {
      if (results.some((r: boolean | null) => r === true)) return true;
      return results.some((r: boolean | null) => r === null) ? null : false;
    }
    if (results.some((r: boolean | null) => r === false)) return false;
    return results.some((r: boolean | null) => r === null) ? null : true;
  }

  private evaluateRiskPolicyStopLoss(
    policy: any,
    totalPnl: number,
    legs: LegValue[],
  ): boolean {
    const stop = policy?.stopLoss;
    if (!stop || stop.enabled !== true) return false;
    const thresholds: number[] = [];
    if (Number.isFinite(stop.maxLossAmount) && stop.maxLossAmount > 0) {
      thresholds.push(stop.maxLossAmount);
    }
    if (Number.isFinite(stop.pnlThreshold) && stop.pnlThreshold !== 0) {
      thresholds.push(Math.abs(stop.pnlThreshold));
    }
    if (Number.isFinite(stop.maxLossPercent) && stop.maxLossPercent > 0) {
      const portfolio = (this.state.executionObject?.rules.risk as any)?.portfolio;
      const riskCapital = Number(portfolio?.maxCapital || 0);
      const premiumBase = legs.reduce((sum, leg) => sum + Math.abs(leg.entryPrice || 0), 0);
      const base = riskCapital > 0 ? riskCapital : premiumBase;
      if (base > 0) thresholds.push((base * stop.maxLossPercent) / 100);
    }
    if (thresholds.length > 0 && totalPnl <= -Math.min(...thresholds)) return true;
    if (stop.triggerConditions) {
      const metrics = this.riskMetrics(legs);
      return this.evaluateConditionGroup(stop.triggerConditions, metrics) === true;
    }
    return false;
  }

  private evaluateTriggers(): void {
    if (!this.state.executionObject) return;

    const rules = this.state.executionObject.rules;
    const legs = this.state.currentLegValues;

    const totalPnl = legs.reduce((sum, l) => sum + l.pnl, 0);
    const totalDelta = legs.reduce((sum, l) => sum + l.delta, 0);

    // D-U11: the strategy-specific final stop loss is evaluated first and has
    // absolute priority over legacy stop/portfolio checks.
    const riskPolicy =
      (this.state.executionObject.config as any)?.riskPolicy ??
      (rules.risk as any)?.riskPolicy;
    if (riskPolicy?.stopLoss?.enabled === true) {
      if (this.evaluateRiskPolicyStopLoss(riskPolicy, totalPnl, legs)) {
        this.addAlert(
          "CRITICAL",
          `Final strategy stop loss triggered: PnL ${totalPnl} breached strategy risk policy`,
          "riskPolicy",
        );
        return;
      }
    }

    const stopLossConfig = (rules.risk as any)?.stopLoss;
    if (stopLossConfig) {
      const stopValue = typeof stopLossConfig.value === "number" ? stopLossConfig.value : 100;
      if (totalPnl <= -stopValue) {
        this.addAlert("CRITICAL", `Stop loss triggered: PnL ${totalPnl} <= -${stopValue}`, "stopLoss");
      }

      if (totalPnl <= -stopValue * 0.7) {
        this.addAlert("WARNING", `Approaching stop loss: PnL ${totalPnl}`, "stopLoss");
      }
    }

    const portfolioRules = (rules.risk as any)?.portfolio;
    if (portfolioRules) {
      // PortfolioRules stores the limit as `maxDelta`; keep a legacy fallback for
      // older fixtures that used `maxDeltaExposure`.
      const configuredDeltaLimit =
        typeof portfolioRules.maxDelta === "number"
          ? portfolioRules.maxDelta
          : typeof portfolioRules.maxDeltaExposure === "number"
            ? portfolioRules.maxDeltaExposure
            : 1000;
      const maxDelta = Math.abs(configuredDeltaLimit);
      if (maxDelta > 0 && Math.abs(totalDelta) > maxDelta) {
        this.addAlert("WARNING", `Delta exposure ${totalDelta} exceeds limit ${maxDelta}`, "portfolio");
      }
    }

    if (this.state.status === "ACTIVE") {
      this.state.status = "MONITORING";
    }
  }
}

export const sceRuntime = new SceRuntime();
