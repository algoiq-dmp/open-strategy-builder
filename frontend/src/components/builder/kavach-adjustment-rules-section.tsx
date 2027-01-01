"use client";

import React from "react";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Label, Badge } from "@/components/ui";
import { RuleGroupEditor } from "@/components/builder/rule-group-editor";
import {
  getKavachMonitoringHealth,
  type KavachMonitoringConfigRow,
  type KavachMonitoringHealthResponse,
  type KavachMonitoringStatusPayload,
  type KavachTalkDeltaInfo,
} from "@/api/strategies";
import {
  KAVACH_COMPLETION_CRITERIA,
  KAVACH_EXPIRY_MODES,
  KAVACH_EXPIRY_TYPES,
  KAVACH_ORDER_PRIORITIES,
  KAVACH_ORDER_TYPES,
  KAVACH_STRIKE_METHODS,
  KAVACH_TEMPLATE_LABELS,
  KAVACH_TEMPLATE_TYPES,
  KAVACH_TRIGGER_COMBINES,
  KAVACH_TRIGGER_DIRECTIONS,
  createDefaultAdjustmentPlan,
  createDefaultKavachRatioLeg,
  createDefaultKavachStage,
  createDefaultKavachTemplate,
  deriveAdjustmentPlanIdentity,
  describeKavachFlow,
  describeKavachTemplate,
  describeKavachTrigger,
  isIsoDateString,
  syncAdjustmentPlanIdentity,
  validateAdjustmentPlan,
} from "@/lib/kavach-adjustment";
import type {
  KavachAdjustmentPlan,
  KavachAdjustmentStage,
  KavachAdjustmentTemplate,
  KavachExpirySelection,
  KavachOrderConstraints,
  KavachRatioSpreadParams,
  KavachRecoveryAfterCompletion,
  KavachRestrictedRange,
  KavachSpreadParams,
  KavachStageDependencies,
  KavachStageRecovery,
  KavachStrikeSelection,
  KavachSyntheticStrangleParams,
  KavachTemplateType,
  RuleGroup,
} from "@/types";

const INPUT_CLASS = "w-full rounded border border-input bg-background px-2 py-1.5 text-xs";
const LABEL_CLASS = "text-xs font-medium text-muted-foreground";
const SMALL_BUTTON_CLASS = "rounded-md border border-input bg-background px-2 py-1 text-xs hover:bg-muted disabled:opacity-40";

function parseNullableNumber(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "" || trimmed === "null") return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

function toInputValue(value: number | null | undefined): string {
  return value === null || value === undefined ? "" : String(value);
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EPHEMERAL_ID_PATTERN = /^(?:new|temp|tmp|draft|unsaved)(?:[-_:].*)?$/i;

/**
 * Resolve the strategy id used to fetch Kavach monitoring health.
 *
 * The persisted id (`savedStrategyId`, or an explicit non-UUID slug such as
 * `mst-04-...`) is used when present. Unsaved drafts / imported packages carry
 * a fresh random UUID with no saved id, and temp ids are rejected so the UI
 * shows an honest "save first" state instead of querying a non-existent row.
 */
export function resolveKavachHealthStrategyId(
  savedStrategyId?: string | null,
  strategyId?: string | null,
  storeStrategyId?: string | null,
): string | null {
  const clean = (value: string | null | undefined) => (typeof value === "string" ? value.trim() : "");
  const saved = clean(savedStrategyId);
  if (saved && !EPHEMERAL_ID_PATTERN.test(saved)) return saved;
  for (const candidate of [clean(strategyId), clean(storeStrategyId)]) {
    if (!candidate) continue;
    if (EPHEMERAL_ID_PATTERN.test(candidate)) return null;
    if (UUID_PATTERN.test(candidate)) return null;
    return candidate;
  }
  return null;
}

/** Strip query/hash/userinfo so URL-embedded credentials or tokens are never rendered. */
function sanitizeApiUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    const hadQuery = Boolean(parsed.search);
    parsed.search = "";
    parsed.hash = "";
    parsed.username = "";
    parsed.password = "";
    return `${parsed.toString().replace(/\/+$/, "")}${hadQuery ? "?…" : ""}`;
  } catch {
    return trimmed.split(/[?#]/)[0] || null;
  }
}

function formatHealthValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "—";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function readNumericField(source: Record<string, unknown> | null | undefined, keys: string[]): number | null {
  if (!source || typeof source !== "object") return null;
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  }
  const nested = source.values;
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    return readNumericField(nested as Record<string, unknown>, keys);
  }
  return null;
}

function shortIdentifier(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "—";
  const trimmed = value.trim();
  return trimmed.length > 18 ? `${trimmed.slice(0, 18)}…` : trimmed;
}

function NumberField({
  label,
  value,
  onChange,
  nullable = false,
  disabled = false,
}: {
  label: string;
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  nullable?: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-1">
      <Label className={LABEL_CLASS}>{label}</Label>
      <input
        type="number"
        aria-label={label}
        disabled={disabled}
        value={toInputValue(value)}
        placeholder={nullable ? "null" : "0"}
        onChange={(e) => {
          if (nullable) {
            onChange(parseNullableNumber(e.target.value));
          } else {
            const t = e.target.value.trim();
            onChange(t === "" ? 0 : Number(t));
          }
        }}
        className={INPUT_CLASS}
      />
    </div>
  );
}

function CheckboxField({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-1.5 cursor-pointer">
      <input type="checkbox" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="text-xs">{label}</span>
    </label>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-1">
      <Label className={LABEL_CLASS}>{label}</Label>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={INPUT_CLASS}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function StrikeSelectionEditor({
  prefix,
  value,
  onChange,
}: {
  prefix: string;
  value: KavachStrikeSelection;
  onChange: (value: KavachStrikeSelection) => void;
}) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-md border border-border/50 bg-muted/10 p-2">
      <SelectField
        label={`${prefix} Method`}
        value={value.method}
        options={KAVACH_STRIKE_METHODS.map((m) => ({ value: m, label: m }))}
        onChange={(method) => onChange({ ...value, method: method as KavachStrikeSelection["method"] })}
      />
      <NumberField label={`${prefix} Value`} value={value.value} nullable onChange={(v) => onChange({ ...value, value: v })} />
      <NumberField label={`${prefix} Delta`} value={value.delta} nullable onChange={(v) => onChange({ ...value, delta: v })} />
      <NumberField label={`${prefix} Distance`} value={value.distance} nullable onChange={(v) => onChange({ ...value, distance: v })} />
    </div>
  );
}

function ExpirySelectionEditor({
  prefix,
  value,
  onChange,
}: {
  prefix: string;
  value: KavachExpirySelection;
  onChange: (value: KavachExpirySelection) => void;
}) {
  const invalidExplicit = value.mode === "EXPLICIT" && !isIsoDateString(value.expiry);
  return (
    <div className="grid grid-cols-2 gap-3 rounded-md border border-border/50 bg-muted/10 p-2">
      <SelectField
        label={`${prefix} Expiry Mode`}
        value={value.mode}
        options={KAVACH_EXPIRY_MODES.map((m) => ({ value: m, label: m }))}
        onChange={(mode) => onChange({ ...value, mode: mode as KavachExpirySelection["mode"] })}
      />
      <div className="space-y-1">
        <Label className={LABEL_CLASS}>{`${prefix} Expiry Date`}</Label>
        <input
          type="date"
          aria-label={`${prefix} Expiry Date`}
          value={value.expiry ?? ""}
          onChange={(e) => onChange({ ...value, expiry: e.target.value ? e.target.value : null })}
          className={INPUT_CLASS}
        />
        {invalidExplicit && <p className="text-xs text-destructive">EXPLICIT expiry requires a YYYY-MM-DD date</p>}
      </div>
    </div>
  );
}

function RestrictedRangeEditor({
  labelPrefix,
  value,
  onChange,
}: {
  labelPrefix: string;
  value: KavachRestrictedRange | null;
  onChange: (value: KavachRestrictedRange | null) => void;
}) {
  const enabled = value !== null;
  return (
    <div className="space-y-2 rounded-md border border-border/40 p-2">
      <CheckboxField
        label={`${labelPrefix} Restricted Range Enabled`}
        checked={enabled}
        onChange={(checked) => onChange(checked ? { lower: null, upper: null } : null)}
      />
      {enabled && (
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label={`${labelPrefix} Restricted Lower`}
            value={value?.lower}
            nullable
            onChange={(lower) => onChange({ lower, upper: value?.upper ?? null })}
          />
          <NumberField
            label={`${labelPrefix} Restricted Upper`}
            value={value?.upper}
            nullable
            onChange={(upper) => onChange({ lower: value?.lower ?? null, upper })}
          />
        </div>
      )}
    </div>
  );
}

function RuleGroupJsonField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: RuleGroup | null;
  onChange: (value: RuleGroup | null) => void;
}) {
  const [text, setText] = React.useState(value ? JSON.stringify(value, null, 2) : "");
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    const next = value ? JSON.stringify(value, null, 2) : "";
    setText((current) => (current === next ? current : next));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(value)]);

  const commit = (nextText: string) => {
    setText(nextText);
    const trimmed = nextText.trim();
    if (!trimmed) {
      setError("");
      onChange(null);
      return;
    }
    try {
      const parsed = JSON.parse(trimmed);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || !Array.isArray(parsed.rules)) {
        setError("Must be a rule group object with an operator and a rules array");
        return;
      }
      setError("");
      onChange(parsed as RuleGroup);
    } catch {
      setError("Invalid JSON");
    }
  };

  return (
    <div className="space-y-2">
      <Label className={LABEL_CLASS}>{label}</Label>
      <textarea
        aria-label={label}
        rows={3}
        value={text}
        onChange={(e) => commit(e.target.value)}
        placeholder='{"id":"reset","operator":"AND","rules":[{"id":"r1","field":"price","operator":"<","value":25000,"category":"PRICE"}],"enabled":true,"priority":1}'
        className="flex min-h-[68px] w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs"
      />
      <p className="text-xs text-muted-foreground">
        Optional canonical rule group (25 fields / 9 operators). Leave empty for none.
      </p>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function normalizeStagePriorityList(stages: KavachAdjustmentStage[]): KavachAdjustmentStage[] {
  return stages.map((stage, index) => ({ ...stage, priority: index + 1 }));
}

export function KavachAdjustmentRulesSection({ strategyId }: { strategyId?: string }) {
  const store = useStrategyStore();
  const strategy = store.strategy;
  const plan: KavachAdjustmentPlan = strategy?.adjustmentPlan ?? createDefaultAdjustmentPlan();
  const updatePlan = store.updateAdjustmentPlan ?? (() => {});
  const identity = deriveAdjustmentPlanIdentity(strategy);
  const validation = validateAdjustmentPlan(plan, strategy, strategy?.riskPolicy);

  // Keep a stable fallback when the store passed a strategy without a plan.
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strategyId]);

  // ---- TalkDelta mapping & monitoring health (read-only, proxied via Kuber Alpha) ----
  const healthStrategyId = resolveKavachHealthStrategyId(store.savedStrategyId, strategyId, strategy?.id);
  const [health, setHealth] = React.useState<KavachMonitoringHealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = React.useState(false);
  const [healthError, setHealthError] = React.useState<string | null>(null);
  const [healthRefreshNonce, setHealthRefreshNonce] = React.useState(0);

  React.useEffect(() => {
    if (!healthStrategyId) {
      setHealth(null);
      setHealthError(null);
      setHealthLoading(false);
      return;
    }
    let cancelled = false;
    setHealthLoading(true);
    setHealthError(null);
    const request =
      typeof getKavachMonitoringHealth === "function"
        ? getKavachMonitoringHealth(healthStrategyId)
        : Promise.reject(new Error("Health API is unavailable"));
    request
      .then((response) => {
        if (!cancelled) setHealth(response ?? null);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setHealth(null);
        const status = (error as { status?: number } | null)?.status;
        const message = error instanceof Error && error.message ? error.message : String(error ?? "Unknown error");
        setHealthError(status ? `${message} (HTTP ${status})` : message);
      })
      .finally(() => {
        if (!cancelled) setHealthLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [healthStrategyId, healthRefreshNonce]);

  const monitoringStatus: KavachMonitoringStatusPayload | null =
    health?.monitoringStatus && typeof health.monitoringStatus === "object" && !Array.isArray(health.monitoringStatus)
      ? health.monitoringStatus
      : null;
  const talkDelta: KavachTalkDeltaInfo | null =
    monitoringStatus?.talkDelta && typeof monitoringStatus.talkDelta === "object" && !Array.isArray(monitoringStatus.talkDelta)
      ? monitoringStatus.talkDelta
      : null;
  const portfolioRows = Array.isArray(talkDelta?.portfolios)
    ? talkDelta!.portfolios!.filter((row) => row && typeof row === "object")
    : [];
  const portfolioNames = Array.from(
    new Set(
      portfolioRows
        .map((row) => (typeof row.portfolioName === "string" ? row.portfolioName.trim() : ""))
        .filter((name) => name.length > 0),
    ),
  );
  const binding: Record<string, any> | null =
    health?.binding && typeof health.binding === "object" && !Array.isArray(health.binding)
      ? (health.binding as unknown as Record<string, any>)
      : null;
  const rawConfigs = Array.isArray(monitoringStatus?.configs) ? monitoringStatus!.configs! : [];
  const validConfigs = rawConfigs.filter(
    (row): row is KavachMonitoringConfigRow => Boolean(row) && typeof row === "object",
  );
  const idScope = new Set(
    [health?.strategyId, healthStrategyId, strategy?.id].filter(
      (value): value is string => typeof value === "string" && value.trim() !== "",
    ),
  );
  const scopedConfigs = validConfigs.filter((row) => !row.strategyId || idScope.has(String(row.strategyId)));
  const strategyConfig =
    scopedConfigs.find((row) => health?.version && row.strategyVersion === health.version) ?? scopedConfigs[0] ?? null;
  const talkDeltaSimulated =
    talkDelta?.isSimulated === true || String(talkDelta?.mode ?? "").toUpperCase() === "SIMULATED";
  const talkDeltaLive =
    !talkDeltaSimulated &&
    (talkDelta?.isSimulated === false || String(talkDelta?.mode ?? "").toUpperCase() === "LIVE");
  const lastValues: Record<string, unknown> | null =
    strategyConfig?.lastValues && typeof strategyConfig.lastValues === "object" && !Array.isArray(strategyConfig.lastValues)
      ? strategyConfig.lastValues
      : null;
  const lastDelta = readNumericField(lastValues, ["delta", "currentDelta", "totalDelta"]);
  const lastPrice = readNumericField(lastValues, ["price", "currentPrice", "marketRate"]);
  const lastSampleSimulated = strategyConfig?.lastSampleIsSimulated === true;
  const configuredPortfolio = plan.monitoring.portfolioName?.trim() || "";
  const configuredPortfolioMissing =
    configuredPortfolio.length > 0 && portfolioNames.length > 0 && !portfolioNames.includes(configuredPortfolio);
  const alertCounts: Record<string, unknown> | null =
    monitoringStatus?.alertCounts && typeof monitoringStatus.alertCounts === "object" && !Array.isArray(monitoringStatus.alertCounts)
      ? (monitoringStatus.alertCounts as Record<string, unknown>)
      : null;
  const alertCountEntries = alertCounts ? Object.entries(alertCounts) : [];
  const pendingOutbox =
    alertCounts && "pendingOutbox" in alertCounts ? undefined : monitoringStatus?.pendingOutbox;

  const commitPlan = (patch: Partial<KavachAdjustmentPlan>) => {
    const merged: KavachAdjustmentPlan = {
      ...plan,
      ...patch,
      tradingSession: patch.tradingSession ? { ...plan.tradingSession, ...patch.tradingSession } : plan.tradingSession,
      monitoring: patch.monitoring ? { ...plan.monitoring, ...patch.monitoring } : plan.monitoring,
      stages: patch.stages !== undefined ? patch.stages : plan.stages,
    };
    const synced = syncAdjustmentPlanIdentity(merged, strategy);
    updatePlan(synced);
  };

  const updateStage = (index: number, updater: (stage: KavachAdjustmentStage) => KavachAdjustmentStage) => {
    const stages = plan.stages.map((stage, i) => (i === index ? updater(stage) : stage));
    commitPlan({ stages });
  };

  const updateTemplateParams = (index: number, patch: Record<string, unknown>) => {
    updateStage(index, (stage) => ({
      ...stage,
      template: {
        ...stage.template,
        params: { ...(stage.template.params as unknown as Record<string, unknown>), ...patch },
      } as unknown as KavachAdjustmentTemplate,
    }));
  };

  const changeTemplateType = (index: number, type: KavachTemplateType) => {
    updateStage(index, (stage) => {
      if (stage.template.type === type) return stage;
      return { ...stage, template: createDefaultKavachTemplate(type) };
    });
  };

  const addStage = () => {
    const usedIds = new Set(plan.stages.map((s) => s.stageId));
    let ordinal = plan.stages.length + 1;
    while (usedIds.has(`stage-${ordinal}`)) ordinal += 1;
    const maxPriority = plan.stages.reduce((max, s) => Math.max(max, Number.isFinite(s.priority) ? s.priority : 0), 0);
    const next = createDefaultKavachStage(ordinal);
    next.priority = maxPriority + 1;
    commitPlan({ stages: normalizeStagePriorityList([...plan.stages, next]) });
  };

  const deleteStage = (index: number) => {
    const stages = plan.stages.filter((_, i) => i !== index);
    commitPlan({ stages: normalizeStagePriorityList(stages) });
  };

  const moveStage = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= plan.stages.length) return;
    const stages = [...plan.stages];
    const [moved] = stages.splice(index, 1);
    stages.splice(target, 0, moved);
    commitPlan({ stages: normalizeStagePriorityList(stages) });
  };

  const templateTypeOptions = KAVACH_TEMPLATE_TYPES.map((type) => ({
    value: type,
    label: KAVACH_TEMPLATE_LABELS[type],
  }));

  const updateAfterCompletionLimit = (
    stageIndex: number,
    side: "delta" | "price",
    patch: Partial<KavachRecoveryAfterCompletion["delta"]>,
  ) => {
    updateStage(stageIndex, (stage) => {
      const recovery = stage.recovery;
      const afterCompletion: KavachRecoveryAfterCompletion = {
        ...recovery.afterCompletion,
        [side]: { ...recovery.afterCompletion[side], ...patch },
      };
      return { ...stage, recovery: { ...recovery, afterCompletion } };
    });
  };

  return (
    <div className="space-y-4" data-testid="kavach-adjustment-rules-section">
      {/* Identity + plan toggles */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-sm font-medium">Kavach Adjustment Rules</CardTitle>
            <Badge variant="outline" size="sm">v{plan.version}</Badge>
            <Badge variant="info" size="sm">configVersion {plan.configVersion}</Badge>
            {plan.adjustmentRulesEnabled ? (
              <Badge variant="success" size="sm">Rules enabled</Badge>
            ) : (
              <Badge variant="neutral" size="sm">Rules disabled</Badge>
            )}
          </div>
          <CardDescription>
            Strategy-specific adjustment monitoring and staged rules. Disabled by default — no universal adjustment is implied.
            Kavach monitors and raises structured alerts; Kuber Alpha validates, executes via RMS and sends orders to Vega.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid grid-cols-2 sm:grid-cols-5 gap-2 rounded-md border border-border/50 bg-muted/10 p-3 text-xs">
            <div>
              <dt className="text-muted-foreground">Strategy</dt>
              <dd className="font-medium text-foreground">{strategy?.info?.name || "Untitled strategy"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Version</dt>
              <dd className="font-medium text-foreground">{strategy?.info?.version || "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Underlying</dt>
              <dd className="font-medium text-foreground" aria-label="Plan underlying">{identity.underlying}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Expiry type</dt>
              <dd className="font-medium text-foreground" aria-label="Plan expiry type">{identity.expiryType}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Trading session</dt>
              <dd className="font-medium text-foreground" aria-label="Plan trading session">
                {identity.tradingSession.start}–{identity.tradingSession.end}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-4">
            <CheckboxField
              label="Enable Kavach Monitoring"
              checked={plan.kavachMonitoringEnabled}
              onChange={(checked) => commitPlan({ kavachMonitoringEnabled: checked })}
            />
            <CheckboxField
              label="Enable Adjustment Rules"
              checked={plan.adjustmentRulesEnabled}
              onChange={(checked) => commitPlan({ adjustmentRulesEnabled: checked })}
            />
          </div>
          {plan.adjustmentRulesEnabled && !strategy?.riskPolicy?.adjustment?.enabled && (
            <p className="text-xs text-destructive">
              Conflict: adjustment rules are enabled but the Risk Policy adjustment policy is disabled or missing. Enable Adjustments under the Risk Policy tab.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <NumberField
              label="Kavach Monitoring Interval (ms)"
              value={plan.monitoring.intervalMs}
              onChange={(value) => commitPlan({ monitoring: { ...plan.monitoring, intervalMs: value ?? 0 } })}
            />
            <div className="space-y-1">
              <Label className={LABEL_CLASS}>TalkDelta Portfolio Name</Label>
              <input
                type="text"
                aria-label="TalkDelta Portfolio Name"
                list="kavach-talkdelta-portfolio-options"
                value={plan.monitoring.portfolioName ?? ""}
                placeholder="Optional portfolio name (empty = auto-match)"
                onChange={(e) => {
                  const next = e.target.value.trim() === "" ? null : e.target.value;
                  commitPlan({ monitoring: { ...plan.monitoring, portfolioName: next } });
                }}
                className={INPUT_CLASS}
              />
              <datalist id="kavach-talkdelta-portfolio-options">
                {portfolioNames.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              <p className="text-xs text-muted-foreground">
                Leave empty to auto-match by underlying ({identity.underlying}). Live TalkDelta portfolio names appear below when health is available.
              </p>
            </div>
            <div className="space-y-1">
              <Label className={LABEL_CLASS}>Monitoring Data Source</Label>
              <div className="rounded border border-border/50 bg-muted/10 px-2 py-1.5 text-xs">
                {plan.monitoring.dataSource}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* TalkDelta Mapping & Monitoring Health */}
      <Card data-testid="kavach-monitoring-health-card">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-sm font-medium">TalkDelta Mapping &amp; Monitoring Health</CardTitle>
              {!healthStrategyId ? (
                <Badge variant="neutral" size="sm">unsaved draft</Badge>
              ) : healthLoading ? (
                <Badge variant="outline" size="sm">loading</Badge>
              ) : healthError ? (
                <Badge variant="destructive" size="sm">error</Badge>
              ) : health && health.available === false ? (
                <Badge variant="neutral" size="sm">unavailable</Badge>
              ) : health ? (
                <Badge variant="success" size="sm">available</Badge>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => setHealthRefreshNonce((n) => n + 1)}
              disabled={healthLoading || !healthStrategyId}
              className={SMALL_BUTTON_CLASS}
              aria-label="Refresh Kavach monitoring health"
            >
              {healthLoading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
          <CardDescription>
            Read-only health from Kavach via Kuber Alpha for the saved strategy version: TalkDelta feed source/mode, portfolio mapping, active config state and last observed values.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          {!healthStrategyId ? (
            <div role="status" className="space-y-1 rounded border border-border/50 bg-muted/20 p-2">
              <p className="font-medium text-foreground">No live monitoring health for an unsaved strategy</p>
              <p className="text-muted-foreground">
                Save the strategy first. Kavach monitoring health is looked up by the saved strategy id and version; drafts, imported packages and temporary ids have no live health record.
              </p>
            </div>
          ) : healthLoading && !health && !healthError ? (
            <p className="text-muted-foreground">Loading Kavach monitoring health…</p>
          ) : healthError ? (
            <div role="alert" className="rounded border border-destructive/40 bg-destructive/10 p-2 text-destructive">
              Could not load Kavach monitoring health: {healthError}
            </div>
          ) : !health ? (
            <p className="text-muted-foreground">No Kavach monitoring health response.</p>
          ) : health.available === false ? (
            <div role="status" className="space-y-1 rounded border border-border/50 bg-muted/20 p-2">
              <p className="font-medium text-foreground">Kavach monitoring health unavailable</p>
              <p className="text-muted-foreground">
                Reason: <span className="font-mono text-foreground">{health.reason || "UNKNOWN_REASON"}</span>
              </p>
              {typeof health.detail === "string" && health.detail.trim() !== "" && (
                <p className="break-words text-muted-foreground">Detail: {health.detail}</p>
              )}
              {(health.kavachConfigured !== undefined || health.reachable !== undefined) && (
                <p className="text-xs text-muted-foreground">
                  Kavach configured: {formatHealthValue(health.kavachConfigured)} · reachable: {formatHealthValue(health.reachable)}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                No fake health data is shown while Kuber Alpha / Kavach is unavailable.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant={health.kavachConfigured === false ? "neutral" : "outline"} size="sm">
                  Kavach {health.kavachConfigured === true ? "configured" : health.kavachConfigured === false ? "not configured" : "configuration unknown"}
                </Badge>
                <Badge
                  variant={health.reachable === true ? "success" : health.reachable === false ? "destructive" : "outline"}
                  size="sm"
                >
                  Kuber Alpha {health.reachable === true ? "reachable" : health.reachable === false ? "unreachable" : "reachability unknown"}
                </Badge>
                {health.strategyId && (
                  <span className="text-xs text-muted-foreground">
                    strategy <span className="font-mono text-foreground">{health.strategyId}</span>
                  </span>
                )}
                {health.version && (
                  <span className="text-xs text-muted-foreground">
                    version <span className="font-mono text-foreground">{health.version}</span>
                  </span>
                )}
              </div>

              {/* Configured mapping */}
              <section className="space-y-1 rounded-md border border-border/50 p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-xs font-semibold">Portfolio mapping</h4>
                  <Badge variant={configuredPortfolio ? "info" : "outline"} size="sm">
                    {configuredPortfolio ? `configured: ${configuredPortfolio}` : "auto-match by underlying"}
                  </Badge>
                  {configuredPortfolioMissing && (
                    <Badge variant="warning" size="sm">not in reported TalkDelta portfolios</Badge>
                  )}
                </div>
                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Monitoring portfolioName</dt>
                    <dd className="font-medium text-foreground" aria-label="Configured TalkDelta portfolio mapping">
                      {configuredPortfolio || "auto"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Underlying match</dt>
                    <dd className="font-medium text-foreground">{identity.underlying || "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Matched by Kavach</dt>
                    <dd className="font-medium text-foreground">
                      {strategyConfig?.matchedPortfolioName || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Reported portfolios</dt>
                    <dd className="font-medium text-foreground">{portfolioNames.length > 0 ? portfolioNames.join(", ") : "—"}</dd>
                  </div>
                </dl>
                {configuredPortfolioMissing && (
                  <p className="text-xs text-amber-500">
                    Configured portfolio “{configuredPortfolio}” is not present in the TalkDelta portfolio list reported by Kavach. Leave empty to auto-match by underlying or pick a listed portfolio.
                  </p>
                )}
              </section>

              {/* TalkDelta source */}
              <section className="space-y-2 rounded-md border border-border/50 p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-xs font-semibold">TalkDelta feed</h4>
                  {talkDeltaSimulated ? (
                    <Badge variant="warning" size="sm">SIMULATED (not live data)</Badge>
                  ) : talkDeltaLive ? (
                    <Badge variant="success" size="sm">LIVE</Badge>
                  ) : (
                    <Badge variant="neutral" size="sm">source status unknown</Badge>
                  )}
                </div>
                {!talkDelta ? (
                  <p className="text-xs text-muted-foreground">TalkDelta source status was not reported by Kavach.</p>
                ) : (
                  <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div>
                      <dt className="text-muted-foreground">Source</dt>
                      <dd className="font-medium text-foreground">{formatHealthValue(talkDelta.source)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Mode</dt>
                      <dd className="font-medium text-foreground">{formatHealthValue(talkDelta.mode)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Simulated</dt>
                      <dd className="font-medium text-foreground">
                        {talkDelta.isSimulated === true ? "yes (not live data)" : talkDelta.isSimulated === false ? "no (live)" : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Configured</dt>
                      <dd className="font-medium text-foreground">{formatHealthValue(talkDelta.configured)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Last fetch</dt>
                      <dd className="font-medium text-foreground">{formatHealthValue(talkDelta.lastFetchAt)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">API URL</dt>
                      <dd className="break-all font-mono text-xs text-foreground">
                        {sanitizeApiUrl(talkDelta.apiUrl) || "—"}
                      </dd>
                    </div>
                  </dl>
                )}
                {typeof talkDelta?.lastError === "string" && talkDelta.lastError.trim() !== "" && (
                  <p className="text-xs text-destructive">TalkDelta last error: {talkDelta.lastError}</p>
                )}
                {portfolioRows.length > 0 && (
                  <div>
                    <p className="text-xs text-muted-foreground">Available TalkDelta portfolios ({portfolioRows.length})</p>
                    <ul aria-label="Available TalkDelta portfolios" className="mt-1 space-y-1 text-xs">
                      {portfolioRows.map((row, index) => (
                        <li
                          key={`${row.portfolioName ?? "portfolio"}-${index}`}
                          className="flex flex-wrap items-center gap-2 rounded border border-border/40 px-2 py-1"
                        >
                          <span className="font-medium text-foreground">{row.portfolioName || "unnamed portfolio"}</span>
                          {row.scripName && <span className="text-muted-foreground">scrip {row.scripName}</span>}
                          <span className="text-muted-foreground">delta {formatHealthValue(row.totalDelta)}</span>
                          <span className="text-muted-foreground">price {formatHealthValue(row.marketRate)}</span>
                          {row.updatedAt && <span className="text-muted-foreground">updated {row.updatedAt}</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>

              {/* Per-strategy Kavach config */}
              <section className="space-y-2 rounded-md border border-border/50 p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-xs font-semibold">Strategy Kavach config</h4>
                  {strategyConfig ? (
                    <Badge variant="success" size="sm">config found</Badge>
                  ) : (
                    <Badge variant="neutral" size="sm">config not found</Badge>
                  )}
                  {strategyConfig?.effectiveStatus && (
                    <Badge variant={String(strategyConfig.effectiveStatus).toUpperCase() === "ACTIVE" ? "success" : "outline"} size="sm">
                      {strategyConfig.effectiveStatus}
                    </Badge>
                  )}
                  {strategyConfig?.stoppedByStopLoss === true && (
                    <Badge variant="destructive" size="sm">STOPPED BY STOP LOSS</Badge>
                  )}
                </div>
                {binding && (
                  <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div>
                      <dt className="text-muted-foreground">Kuber Alpha binding status</dt>
                      <dd className="font-medium text-foreground">{formatHealthValue(binding.effectiveStatus)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Sync status</dt>
                      <dd className="font-medium text-foreground">{formatHealthValue(binding.syncStatus)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Binding config</dt>
                      <dd className="font-mono text-foreground" title={binding.configId ? String(binding.configId) : undefined}>
                        v{formatHealthValue(binding.configVersion)} · {shortIdentifier(binding.configId)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Binding last error</dt>
                      <dd className="break-words font-medium text-foreground">{formatHealthValue(binding.lastError)}</dd>
                    </div>
                  </dl>
                )}
                {!strategyConfig ? (
                  <p className="text-xs text-muted-foreground">
                    No active Kavach monitoring config for this strategy version was reported by Kavach.
                  </p>
                ) : (
                  <>
                    <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div>
                        <dt className="text-muted-foreground">Effective status</dt>
                        <dd className="font-medium text-foreground">{formatHealthValue(strategyConfig.effectiveStatus)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Config version</dt>
                        <dd className="font-medium text-foreground">v{formatHealthValue(strategyConfig.configVersion)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Config id</dt>
                        <dd className="font-mono text-foreground" title={strategyConfig.adjustmentConfigId ? String(strategyConfig.adjustmentConfigId) : undefined}>
                          {shortIdentifier(strategyConfig.adjustmentConfigId)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Active stage</dt>
                        <dd className="font-medium text-foreground">{strategyConfig.activeStageId || "none"}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Completed stages</dt>
                        <dd className="font-medium text-foreground">
                          {Array.isArray(strategyConfig.completedStageIds) && strategyConfig.completedStageIds.length > 0
                            ? strategyConfig.completedStageIds.join(", ")
                            : "none"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Stopped by stop loss</dt>
                        <dd className="font-medium text-foreground">{strategyConfig.stoppedByStopLoss === true ? "yes" : "no"}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Stages (enabled/total)</dt>
                        <dd className="font-medium text-foreground">
                          {formatHealthValue(strategyConfig.enabledStageCount)}/{formatHealthValue(strategyConfig.stageCount)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Monitoring</dt>
                        <dd className="font-medium text-foreground">
                          {strategyConfig.monitoring
                            ? `${formatHealthValue(strategyConfig.monitoring.intervalMs)}ms · ${formatHealthValue(strategyConfig.monitoring.dataSource)} · portfolio ${strategyConfig.monitoring.portfolioName || "auto"}`
                            : "—"}
                        </dd>
                      </div>
                    </dl>
                    <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div>
                        <dt className="text-muted-foreground">Last delta</dt>
                        <dd className="font-medium text-foreground">{formatHealthValue(lastDelta)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Last price</dt>
                        <dd className="font-medium text-foreground">{formatHealthValue(lastPrice)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Sample source</dt>
                        <dd className="font-medium text-foreground">{formatHealthValue(strategyConfig.lastSampleSource)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Sample data</dt>
                        <dd className="font-medium text-foreground">
                          {strategyConfig.lastSampleIsSimulated === true
                            ? "SIMULATED (not live data)"
                            : strategyConfig.lastSampleIsSimulated === false
                              ? "live"
                              : "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Matched portfolio</dt>
                        <dd className="font-medium text-foreground">{formatHealthValue(strategyConfig.matchedPortfolioName)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Last sample at</dt>
                        <dd className="font-medium text-foreground">{formatHealthValue(strategyConfig.lastSampleAt)}</dd>
                      </div>
                    </dl>
                    {lastSampleSimulated && (
                      <p className="text-xs text-amber-500">
                        Last sample came from simulated TalkDelta data — not live market data.
                      </p>
                    )}
                    {typeof strategyConfig.lastError === "string" && strategyConfig.lastError.trim() !== "" && (
                      <p className="text-xs text-destructive">Kavach last error: {strategyConfig.lastError}</p>
                    )}
                  </>
                )}
              </section>

              {/* Alert counts / outbox */}
              <section className="space-y-2 rounded-md border border-border/50 p-2">
                <h4 className="text-xs font-semibold">Alert counts &amp; outbox</h4>
                {alertCountEntries.length > 0 ? (
                  <dl aria-label="Kavach alert counts" className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    {alertCountEntries.map(([key, value]) => (
                      <div key={key}>
                        <dt className="text-muted-foreground">{key}</dt>
                        <dd className="break-words font-medium text-foreground">{formatHealthValue(value)}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="text-xs text-muted-foreground">No alert counts reported.</p>
                )}
                {pendingOutbox !== undefined && (
                  <p className="text-xs text-muted-foreground">
                    Pending outbox: <span className="font-medium text-foreground">{formatHealthValue(pendingOutbox)}</span>
                  </p>
                )}
                {monitoringStatus?.generatedAt && (
                  <p className="text-xs text-muted-foreground">
                    Generated at <span className="font-mono text-foreground">{monitoringStatus.generatedAt}</span>
                  </p>
                )}
              </section>
            </>
          )}
        </CardContent>
      </Card>

      {/* Stages */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-medium">Adjustment Stages ({plan.stages.length})</CardTitle>
              <CardDescription>Stages execute in ascending priority order. Each stage owns its trigger, template, dependencies, order constraints and recovery.</CardDescription>
            </div>
            <button type="button" onClick={addStage} className={SMALL_BUTTON_CLASS} aria-label="Add Stage">
              + Add Stage
            </button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {plan.stages.length === 0 && (
            <p className="text-xs text-muted-foreground">
              No stages configured. Add a stage to define a strategy-specific adjustment.
            </p>
          )}
          {plan.stages.map((stage, index) => {
            const stageLabel = `Stage ${index + 1}`;
            const template = stage.template;
            return (
              <div
                key={`${stage.stageId}-${index}`}
                className="rounded-lg border border-border/60 p-3 space-y-3"
                data-testid={`kavach-stage-${index}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" size="sm">{stage.stageId}</Badge>
                  <Badge variant={stage.enabled ? "success" : "neutral"} size="sm">
                    {stage.enabled ? "Enabled" : "Disabled"}
                  </Badge>
                  <span className="text-xs text-muted-foreground">Priority {stage.priority}</span>
                  <div className="flex-1" />
                  <button
                    type="button"
                    aria-label={`Move Stage ${index + 1} Up`}
                    disabled={index === 0}
                    onClick={() => moveStage(index, -1)}
                    className={SMALL_BUTTON_CLASS}
                  >
                    ↑ Up
                  </button>
                  <button
                    type="button"
                    aria-label={`Move Stage ${index + 1} Down`}
                    disabled={index === plan.stages.length - 1}
                    onClick={() => moveStage(index, 1)}
                    className={SMALL_BUTTON_CLASS}
                  >
                    ↓ Down
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete Stage ${index + 1}`}
                    onClick={() => deleteStage(index)}
                    className="rounded-md border border-destructive/40 px-2 py-1 text-xs text-destructive hover:bg-destructive/10"
                  >
                    Delete
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                  <div className="sm:col-span-2 space-y-1">
                    <Label className={LABEL_CLASS}>Stage Name</Label>
                    <input
                      type="text"
                      aria-label={`Stage ${index + 1} Name`}
                      value={stage.name}
                      onChange={(e) => updateStage(index, (s) => ({ ...s, name: e.target.value }))}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <NumberField
                    label={`Stage ${index + 1} Priority`}
                    value={stage.priority}
                    onChange={(value) => updateStage(index, (s) => ({ ...s, priority: value ?? 0 }))}
                  />
                  <CheckboxField
                    label={`Stage ${index + 1} Enabled`}
                    checked={stage.enabled}
                    onChange={(checked) => updateStage(index, (s) => ({ ...s, enabled: checked }))}
                  />
                </div>

                {/* Trigger */}
                <section className="space-y-2 rounded-md border border-border/50 p-3">
                  <h4 className="text-xs font-semibold">Trigger</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <SelectField
                      label={`Stage ${index + 1} Trigger Combine`}
                      value={stage.trigger.combine}
                      options={KAVACH_TRIGGER_COMBINES.map((c) => ({ value: c, label: c }))}
                      onChange={(combine) =>
                        updateStage(index, (s) => ({
                          ...s,
                          trigger: { ...s.trigger, combine: combine as "AND" | "OR" },
                        }))
                      }
                    />
                  </div>

                  {/* Delta trigger */}
                  <div className="space-y-2 rounded-md border border-border/40 p-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-xs font-medium">Delta Trigger</span>
                      <CheckboxField
                        label={`Stage ${index + 1} Delta Enabled`}
                        checked={stage.trigger.delta.enabled}
                        onChange={(checked) =>
                          updateStage(index, (s) => ({
                            ...s,
                            trigger: { ...s.trigger, delta: { ...s.trigger.delta, enabled: checked } },
                          }))
                        }
                      />
                      <CheckboxField
                        label={`Stage ${index + 1} Delta Inclusive`}
                        checked={stage.trigger.delta.inclusive}
                        onChange={(checked) =>
                          updateStage(index, (s) => ({
                            ...s,
                            trigger: { ...s.trigger, delta: { ...s.trigger.delta, inclusive: checked } },
                          }))
                        }
                      />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <SelectField
                        label={`Stage ${index + 1} Delta Direction`}
                        value={stage.trigger.delta.direction}
                        options={KAVACH_TRIGGER_DIRECTIONS.map((d) => ({ value: d, label: d }))}
                        onChange={(direction) =>
                          updateStage(index, (s) => ({
                            ...s,
                            trigger: {
                              ...s.trigger,
                              delta: { ...s.trigger.delta, direction: direction as typeof s.trigger.delta.direction },
                            },
                          }))
                        }
                      />
                      <NumberField
                        label={`Stage ${index + 1} Delta Upper Limit`}
                        value={stage.trigger.delta.upperLimit}
                        nullable
                        onChange={(upperLimit) =>
                          updateStage(index, (s) => ({
                            ...s,
                            trigger: { ...s.trigger, delta: { ...s.trigger.delta, upperLimit } },
                          }))
                        }
                      />
                      <NumberField
                        label={`Stage ${index + 1} Delta Lower Limit`}
                        value={stage.trigger.delta.lowerLimit}
                        nullable
                        onChange={(lowerLimit) =>
                          updateStage(index, (s) => ({
                            ...s,
                            trigger: { ...s.trigger, delta: { ...s.trigger.delta, lowerLimit } },
                          }))
                        }
                      />
                    </div>
                    <RestrictedRangeEditor
                      labelPrefix={`Stage ${index + 1} Delta`}
                      value={stage.trigger.delta.restrictedRange}
                      onChange={(restrictedRange) =>
                        updateStage(index, (s) => ({
                          ...s,
                          trigger: { ...s.trigger, delta: { ...s.trigger.delta, restrictedRange } },
                        }))
                      }
                    />
                  </div>

                  {/* Price trigger */}
                  <div className="space-y-2 rounded-md border border-border/40 p-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-xs font-medium">Price Trigger</span>
                      <CheckboxField
                        label={`Stage ${index + 1} Price Enabled`}
                        checked={stage.trigger.price.enabled}
                        onChange={(checked) =>
                          updateStage(index, (s) => ({
                            ...s,
                            trigger: { ...s.trigger, price: { ...s.trigger.price, enabled: checked } },
                          }))
                        }
                      />
                      <CheckboxField
                        label={`Stage ${index + 1} Price Inclusive`}
                        checked={stage.trigger.price.inclusive}
                        onChange={(checked) =>
                          updateStage(index, (s) => ({
                            ...s,
                            trigger: { ...s.trigger, price: { ...s.trigger.price, inclusive: checked } },
                          }))
                        }
                      />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <SelectField
                        label={`Stage ${index + 1} Price Direction`}
                        value={stage.trigger.price.direction}
                        options={KAVACH_TRIGGER_DIRECTIONS.map((d) => ({ value: d, label: d }))}
                        onChange={(direction) =>
                          updateStage(index, (s) => ({
                            ...s,
                            trigger: {
                              ...s.trigger,
                              price: { ...s.trigger.price, direction: direction as typeof s.trigger.price.direction },
                            },
                          }))
                        }
                      />
                      <NumberField
                        label={`Stage ${index + 1} Price Upper Limit`}
                        value={stage.trigger.price.upperLimit}
                        nullable
                        onChange={(upperLimit) =>
                          updateStage(index, (s) => ({
                            ...s,
                            trigger: { ...s.trigger, price: { ...s.trigger.price, upperLimit } },
                          }))
                        }
                      />
                      <NumberField
                        label={`Stage ${index + 1} Price Lower Limit`}
                        value={stage.trigger.price.lowerLimit}
                        nullable
                        onChange={(lowerLimit) =>
                          updateStage(index, (s) => ({
                            ...s,
                            trigger: { ...s.trigger, price: { ...s.trigger.price, lowerLimit } },
                          }))
                        }
                      />
                    </div>
                    <RestrictedRangeEditor
                      labelPrefix={`Stage ${index + 1} Price`}
                      value={stage.trigger.price.restrictedRange}
                      onChange={(restrictedRange) =>
                        updateStage(index, (s) => ({
                          ...s,
                          trigger: { ...s.trigger, price: { ...s.trigger.price, restrictedRange } },
                        }))
                      }
                    />
                  </div>

                  {/* Optional conditions */}
                  <div className="space-y-2 rounded-md border border-border/40 p-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium">Conditions (optional rule group)</span>
                      {stage.trigger.conditions ? (
                        <button
                          type="button"
                          aria-label={`Stage ${index + 1} Remove Trigger Conditions`}
                          onClick={() =>
                            updateStage(index, (s) => ({ ...s, trigger: { ...s.trigger, conditions: null } }))
                          }
                          className={SMALL_BUTTON_CLASS}
                        >
                          Remove Conditions
                        </button>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Stage ${index + 1} Add Trigger Conditions`}
                          onClick={() =>
                            updateStage(index, (s) => ({
                              ...s,
                              trigger: {
                                ...s.trigger,
                                conditions: { id: `kavach-${s.stageId}-conditions`, operator: "AND", rules: [], enabled: true, priority: 1 },
                              },
                            }))
                          }
                          className={SMALL_BUTTON_CLASS}
                        >
                          Add Conditions
                        </button>
                      )}
                    </div>
                    {stage.trigger.conditions && (
                      <RuleGroupEditor
                        group={stage.trigger.conditions}
                        onChange={(group) =>
                          updateStage(index, (s) => ({ ...s, trigger: { ...s.trigger, conditions: group } }))
                        }
                      />
                    )}
                    <p className="text-xs text-muted-foreground">
                      Combine uses {stage.trigger.combine} across enabled delta, price and conditions sources.
                    </p>
                  </div>
                </section>

                {/* Template */}
                <section className="space-y-3 rounded-md border border-border/50 p-3">
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="min-w-[240px] flex-1">
                      <SelectField
                        label={`Stage ${index + 1} Template Type`}
                        value={template.type}
                        options={templateTypeOptions}
                        onChange={(type) => changeTemplateType(index, type as KavachTemplateType)}
                      />
                    </div>
                    <span className="text-xs text-muted-foreground">{describeKavachTemplate(template)}</span>
                  </div>

                  {template.type === "STRADDLE_BUY" && (
                    <div className="space-y-2">
                      <StrikeSelectionEditor
                        prefix={`Stage ${index + 1} Strike`}
                        value={template.params.strikeSelection}
                        onChange={(strikeSelection) => updateTemplateParams(index, { strikeSelection })}
                      />
                      <ExpirySelectionEditor
                        prefix={`Stage ${index + 1}`}
                        value={template.params.expirySelection}
                        onChange={(expirySelection) => updateTemplateParams(index, { expirySelection })}
                      />
                    </div>
                  )}

                  {(template.type === "SYNTHETIC_STRANGLE_BUY" || template.type === "SYNTHETIC_STRANGLE_SELL") && (() => {
                    const params = template.params as KavachSyntheticStrangleParams;
                    return (
                      <div className="space-y-2">
                        <StrikeSelectionEditor
                          prefix={`Stage ${index + 1} Call Strike`}
                          value={params.callStrikeSelection}
                          onChange={(callStrikeSelection) => updateTemplateParams(index, { callStrikeSelection })}
                        />
                        <StrikeSelectionEditor
                          prefix={`Stage ${index + 1} Put Strike`}
                          value={params.putStrikeSelection}
                          onChange={(putStrikeSelection) => updateTemplateParams(index, { putStrikeSelection })}
                        />
                        <ExpirySelectionEditor
                          prefix={`Stage ${index + 1}`}
                          value={params.expirySelection}
                          onChange={(expirySelection) => updateTemplateParams(index, { expirySelection })}
                        />
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                          <NumberField
                            label={`Stage ${index + 1} Call Lots`}
                            value={params.callLots}
                            nullable
                            onChange={(v) => updateTemplateParams(index, { callLots: v === null ? undefined : v })}
                          />
                          <NumberField
                            label={`Stage ${index + 1} Put Lots`}
                            value={params.putLots}
                            nullable
                            onChange={(v) => updateTemplateParams(index, { putLots: v === null ? undefined : v })}
                          />
                        </div>
                      </div>
                    );
                  })()}

                  {(template.type === "BULL_SPREAD" || template.type === "BEAR_SPREAD") && (() => {
                    const params = template.params as KavachSpreadParams;
                    return (
                      <div className="space-y-2">
                        <StrikeSelectionEditor
                          prefix={`Stage ${index + 1} Long Strike`}
                          value={params.longStrikeSelection}
                          onChange={(longStrikeSelection) => updateTemplateParams(index, { longStrikeSelection })}
                        />
                        <StrikeSelectionEditor
                          prefix={`Stage ${index + 1} Short Strike`}
                          value={params.shortStrikeSelection}
                          onChange={(shortStrikeSelection) => updateTemplateParams(index, { shortStrikeSelection })}
                        />
                        <ExpirySelectionEditor
                          prefix={`Stage ${index + 1}`}
                          value={params.expirySelection}
                          onChange={(expirySelection) => updateTemplateParams(index, { expirySelection })}
                        />
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                          <NumberField
                            label={`Stage ${index + 1} Short Lots`}
                            value={params.shortLots}
                            nullable
                            onChange={(v) => updateTemplateParams(index, { shortLots: v === null ? undefined : v })}
                          />
                        </div>
                      </div>
                    );
                  })()}

                  {template.type === "RATIO_SPREAD_1_1" && (() => {
                    const params = template.params as KavachRatioSpreadParams;
                    const updateLeg = (legIndex: number, patch: Partial<KavachRatioSpreadParams["legs"][number]>) => {
                      const legs = params.legs.map((leg, i) => (i === legIndex ? { ...leg, ...patch } : leg));
                      updateTemplateParams(index, { legs });
                    };
                    return (
                      <div className="space-y-2">
                        {params.legs.map((leg, legIndex) => (
                          <div key={legIndex} className="space-y-2 rounded-md border border-border/40 p-2">
                            <div className="flex flex-wrap items-end gap-2">
                              <span className="text-xs font-medium">Leg {legIndex + 1}</span>
                              <SelectField
                                label={`Stage ${index + 1} Ratio Leg ${legIndex + 1} Side`}
                                value={leg.side}
                                options={[
                                  { value: "BUY", label: "BUY" },
                                  { value: "SELL", label: "SELL" },
                                ]}
                                onChange={(side) => updateLeg(legIndex, { side: side as "BUY" | "SELL" })}
                              />
                              <SelectField
                                label={`Stage ${index + 1} Ratio Leg ${legIndex + 1} Option Type`}
                                value={leg.optionType}
                                options={[
                                  { value: "CE", label: "CE" },
                                  { value: "PE", label: "PE" },
                                ]}
                                onChange={(optionType) => updateLeg(legIndex, { optionType: optionType as "CE" | "PE" })}
                              />
                              <NumberField
                                label={`Stage ${index + 1} Ratio Leg ${legIndex + 1} Ratio`}
                                value={leg.ratio}
                                onChange={(ratio) => updateLeg(legIndex, { ratio: ratio ?? 1 })}
                              />
                              <button
                                type="button"
                                aria-label={`Delete Ratio Leg ${legIndex + 1}`}
                                disabled={params.legs.length <= 2}
                                onClick={() => updateTemplateParams(index, { legs: params.legs.filter((_, i) => i !== legIndex) })}
                                className="rounded-md border border-destructive/40 px-2 py-1 text-xs text-destructive hover:bg-destructive/10 disabled:opacity-40"
                              >
                                Delete Leg
                              </button>
                            </div>
                            <StrikeSelectionEditor
                              prefix={`Stage ${index + 1} Ratio Leg ${legIndex + 1} Strike`}
                              value={leg.strikeSelection}
                              onChange={(strikeSelection) => updateLeg(legIndex, { strikeSelection })}
                            />
                            <ExpirySelectionEditor
                              prefix={`Stage ${index + 1} Ratio Leg ${legIndex + 1}`}
                              value={leg.expirySelection}
                              onChange={(expirySelection) => updateLeg(legIndex, { expirySelection })}
                            />
                          </div>
                        ))}
                        <button
                          type="button"
                          aria-label={`Stage ${index + 1} Add Ratio Leg`}
                          disabled={params.legs.length >= 4}
                          onClick={() =>
                            updateTemplateParams(index, {
                              legs: [
                                ...params.legs,
                                createDefaultKavachRatioLeg(params.legs.length % 2 === 0 ? "CE" : "PE"),
                              ],
                            })
                          }
                          className={SMALL_BUTTON_CLASS}
                        >
                          + Add Ratio Leg
                        </button>
                      </div>
                    );
                  })()}

                  {/* Common params */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <NumberField
                      label={`Stage ${index + 1} Lots`}
                      value={(template.params as { lots?: number }).lots}
                      onChange={(value) => updateTemplateParams(index, { lots: value ?? 1 })}
                    />
                    <NumberField
                      label={`Stage ${index + 1} Quantity Multiplier`}
                      value={(template.params as { quantityMultiplier?: number }).quantityMultiplier}
                      onChange={(value) => updateTemplateParams(index, { quantityMultiplier: value ?? 1 })}
                    />
                    <NumberField
                      label={`Stage ${index + 1} Max Quantity`}
                      value={(template.params as { maxQuantity?: number }).maxQuantity}
                      onChange={(value) => updateTemplateParams(index, { maxQuantity: value ?? 0 })}
                    />
                    <NumberField
                      label={`Stage ${index + 1} Strike Step`}
                      value={(template.params as { strikeStep?: number }).strikeStep}
                      nullable
                      onChange={(value) => updateTemplateParams(index, { strikeStep: value === null ? undefined : value })}
                    />
                  </div>
                </section>

                {/* Dependencies */}
                <details className="rounded-md border border-border/50 p-3">
                  <summary className="cursor-pointer text-xs font-semibold">Dependencies</summary>
                  <div className="mt-2 space-y-3">
                    <div className="flex flex-wrap gap-4">
                      <CheckboxField
                        label={`Stage ${index + 1} Require Existing Position`}
                        checked={stage.dependencies.requireExistingPosition}
                        onChange={(v) => updateStage(index, (s) => ({ ...s, dependencies: { ...s.dependencies, requireExistingPosition: v } }))}
                      />
                      <CheckboxField
                        label={`Stage ${index + 1} Require Expiry Strike Valid`}
                        checked={stage.dependencies.requireExpiryStrikeValid}
                        onChange={(v) => updateStage(index, (s) => ({ ...s, dependencies: { ...s.dependencies, requireExpiryStrikeValid: v } }))}
                      />
                      <CheckboxField
                        label={`Stage ${index + 1} Require Previous Stage Completed`}
                        checked={stage.dependencies.requirePreviousStageCompleted}
                        onChange={(v) => updateStage(index, (s) => ({ ...s, dependencies: { ...s.dependencies, requirePreviousStageCompleted: v } }))}
                      />
                      <CheckboxField
                        label={`Stage ${index + 1} Require RMS Approval`}
                        checked={stage.dependencies.requireRmsApproval}
                        onChange={(v) => updateStage(index, (s) => ({ ...s, dependencies: { ...s.dependencies, requireRmsApproval: v } }))}
                      />
                      <CheckboxField
                        label={`Stage ${index + 1} Require No Pending Orders`}
                        checked={stage.dependencies.requireNoPendingOrders}
                        onChange={(v) => updateStage(index, (s) => ({ ...s, dependencies: { ...s.dependencies, requireNoPendingOrders: v } }))}
                      />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {(
                        [
                          ["minAvailableMargin", "Min Available Margin"],
                          ["maxOpenPositions", "Max Open Positions"],
                          ["maxCeExposure", "Max CE Exposure"],
                          ["maxPeExposure", "Max PE Exposure"],
                          ["minAvailableQuantity", "Min Available Quantity"],
                          ["minLoss", "Min Loss"],
                          ["maxLoss", "Max Loss"],
                        ] as [keyof KavachStageDependencies, string][]
                      ).map(([field, label]) => (
                        <NumberField
                          key={field}
                          label={`Stage ${index + 1} ${label}`}
                          value={stage.dependencies[field] as number}
                          onChange={(value) =>
                            updateStage(index, (s) => ({
                              ...s,
                              dependencies: { ...s.dependencies, [field]: value ?? 0 },
                            }))
                          }
                        />
                      ))}
                    </div>
                  </div>
                </details>

                {/* Order constraints */}
                <details className="rounded-md border border-border/50 p-3">
                  <summary className="cursor-pointer text-xs font-semibold">Order Constraints</summary>
                  <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <SelectField
                      label={`Stage ${index + 1} Order Type`}
                      value={stage.orderConstraints.orderType}
                      options={KAVACH_ORDER_TYPES.map((t) => ({ value: t, label: t }))}
                      onChange={(orderType) =>
                        updateStage(index, (s) => ({
                          ...s,
                          orderConstraints: { ...s.orderConstraints, orderType: orderType as KavachOrderConstraints["orderType"] },
                        }))
                      }
                    />
                    <NumberField
                      label={`Stage ${index + 1} Limit Price`}
                      value={stage.orderConstraints.limitPrice}
                      nullable
                      onChange={(limitPrice) => updateStage(index, (s) => ({ ...s, orderConstraints: { ...s.orderConstraints, limitPrice } }))}
                    />
                    <NumberField
                      label={`Stage ${index + 1} Max Price`}
                      value={stage.orderConstraints.maxPrice}
                      nullable
                      onChange={(maxPrice) => updateStage(index, (s) => ({ ...s, orderConstraints: { ...s.orderConstraints, maxPrice } }))}
                    />
                    <NumberField
                      label={`Stage ${index + 1} Min Price`}
                      value={stage.orderConstraints.minPrice}
                      nullable
                      onChange={(minPrice) => updateStage(index, (s) => ({ ...s, orderConstraints: { ...s.orderConstraints, minPrice } }))}
                    />
                    <NumberField
                      label={`Stage ${index + 1} Max Slippage Percent`}
                      value={stage.orderConstraints.maxSlippagePercent}
                      onChange={(maxSlippagePercent) =>
                        updateStage(index, (s) => ({
                          ...s,
                          orderConstraints: { ...s.orderConstraints, maxSlippagePercent: maxSlippagePercent ?? 0 },
                        }))
                      }
                    />
                    <SelectField
                      label={`Stage ${index + 1} Order Priority`}
                      value={stage.orderConstraints.priority}
                      options={KAVACH_ORDER_PRIORITIES.map((p) => ({ value: p, label: p }))}
                      onChange={(priority) =>
                        updateStage(index, (s) => ({
                          ...s,
                          orderConstraints: { ...s.orderConstraints, priority: priority as KavachOrderConstraints["priority"] },
                        }))
                      }
                    />
                  </div>
                </details>

                {/* Recovery */}
                <details className="rounded-md border border-border/50 p-3">
                  <summary className="cursor-pointer text-xs font-semibold">Recovery</summary>
                  <div className="mt-2 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(["delta", "price"] as const).map((side) => {
                        const limit = stage.recovery.afterCompletion[side];
                        const labelPrefix = `Stage ${index + 1} Recovery ${side === "delta" ? "Delta" : "Price"}`;
                        return (
                          <div key={side} className="space-y-2 rounded-md border border-border/40 p-2">
                            <span className="text-xs font-medium uppercase text-muted-foreground">
                              After completion ({side})
                            </span>
                            <div className="grid grid-cols-2 gap-2">
                              <NumberField
                                label={`${labelPrefix} Upper Limit`}
                                value={limit.upperLimit}
                                nullable
                                onChange={(upperLimit) => updateAfterCompletionLimit(index, side, { upperLimit })}
                              />
                              <NumberField
                                label={`${labelPrefix} Lower Limit`}
                                value={limit.lowerLimit}
                                nullable
                                onChange={(lowerLimit) => updateAfterCompletionLimit(index, side, { lowerLimit })}
                              />
                              <NumberField
                                label={`${labelPrefix} Restricted Lower`}
                                value={limit.restrictedRange?.lower}
                                nullable
                                onChange={(lower) => {
                                  const upper = limit.restrictedRange?.upper ?? null;
                                  updateAfterCompletionLimit(index, side, {
                                    restrictedRange: lower === null && upper === null ? null : { lower, upper },
                                  });
                                }}
                              />
                              <NumberField
                                label={`${labelPrefix} Restricted Upper`}
                                value={limit.restrictedRange?.upper}
                                nullable
                                onChange={(upper) => {
                                  const lower = limit.restrictedRange?.lower ?? null;
                                  updateAfterCompletionLimit(index, side, {
                                    restrictedRange: lower === null && upper === null ? null : { lower, upper },
                                  });
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <NumberField
                        label={`Stage ${index + 1} Cooldown Seconds`}
                        value={stage.recovery.cooldownSeconds}
                        onChange={(cooldownSeconds) =>
                          updateStage(index, (s) => ({
                            ...s,
                            recovery: { ...s.recovery, cooldownSeconds: cooldownSeconds ?? 0 },
                          }))
                        }
                      />
                      <NumberField
                        label={`Stage ${index + 1} Max Consecutive Adjustments`}
                        value={stage.recovery.maxConsecutiveAdjustments}
                        onChange={(maxConsecutiveAdjustments) =>
                          updateStage(index, (s) => ({
                            ...s,
                            recovery: { ...s.recovery, maxConsecutiveAdjustments: maxConsecutiveAdjustments ?? 1 },
                          }))
                        }
                      />
                      <SelectField
                        label={`Stage ${index + 1} Completion Criteria`}
                        value={stage.recovery.completionCriteria}
                        options={KAVACH_COMPLETION_CRITERIA.map((c) => ({ value: c, label: c }))}
                        onChange={(completionCriteria) =>
                          updateStage(index, (s) => ({
                            ...s,
                            recovery: {
                              ...s.recovery,
                              completionCriteria: completionCriteria as KavachStageRecovery["completionCriteria"],
                            },
                          }))
                        }
                      />
                      <NumberField
                        label={`Stage ${index + 1} Recheck After Seconds`}
                        value={stage.recovery.recheckAfterSeconds}
                        onChange={(recheckAfterSeconds) =>
                          updateStage(index, (s) => ({
                            ...s,
                            recovery: { ...s.recovery, recheckAfterSeconds: recheckAfterSeconds ?? 0 },
                          }))
                        }
                      />
                    </div>
                    <CheckboxField
                      label={`Stage ${index + 1} Recheck Trigger`}
                      checked={stage.recovery.recheckTrigger}
                      onChange={(recheckTrigger) =>
                        updateStage(index, (s) => ({
                          ...s,
                          recovery: { ...s.recovery, recheckTrigger },
                        }))
                      }
                    />
                    <RuleGroupJsonField
                      label={`Stage ${index + 1} Reset Conditions JSON`}
                      value={stage.recovery.resetConditions}
                      onChange={(resetConditions) =>
                        updateStage(index, (s) => ({ ...s, recovery: { ...s.recovery, resetConditions } }))
                      }
                    />
                  </div>
                </details>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Validation */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-sm font-medium">Plan Validation</CardTitle>
            <Badge variant={validation.valid ? "success" : "destructive"} size="sm">
              {validation.valid ? "VALID" : "INVALID"}
            </Badge>
            {validation.warnings.length > 0 && (
              <Badge variant="warning" size="sm">{validation.warnings.length} warning(s)</Badge>
            )}
          </div>
          <CardDescription>
            Same canonical adjustments are validated by the Strategy Factory and Kuber Alpha validator.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {validation.valid && validation.warnings.length === 0 && (
            <p className="text-xs text-muted-foreground">No validation errors. Plan is consistent with the schema and risk policy.</p>
          )}
          {validation.errors.length > 0 && (
            <ul aria-label="Adjustment plan validation errors" className="space-y-1 text-xs text-destructive">
              {validation.errors.map((error, idx) => (
                <li key={idx}>• {error}</li>
              ))}
            </ul>
          )}
          {validation.warnings.length > 0 && (
            <ul aria-label="Adjustment plan warnings" className="space-y-1 text-xs text-amber-500">
              {validation.warnings.map((warning, idx) => (
                <li key={idx}>• {warning}</li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Preview */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Configuration Preview</CardTitle>
          <CardDescription>End-to-end adjustment flow and plan summary.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="rounded-md border border-border/50 bg-muted/10 p-3">
            <p className="font-mono text-xs text-foreground" aria-label="Kavach adjustment flow">
              {describeKavachFlow()}
            </p>
          </div>
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div>
              <dt className="text-muted-foreground">Underlying / Expiry type</dt>
              <dd className="font-medium text-foreground">{plan.underlying} · {plan.expiryType}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Kavach monitoring</dt>
              <dd className="font-medium text-foreground">{plan.kavachMonitoringEnabled ? "Enabled" : "Disabled"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Adjustment rules</dt>
              <dd className="font-medium text-foreground">{plan.adjustmentRulesEnabled ? "Enabled" : "Disabled"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Interval / Portfolio</dt>
              <dd className="font-medium text-foreground">
                {plan.monitoring.intervalMs}ms · {plan.monitoring.portfolioName || "auto"}
              </dd>
            </div>
          </dl>
          {plan.stages.length > 0 && (
            <div className="space-y-2">
              {plan.stages.map((stage, idx) => (
                <div key={`${stage.stageId}-summary-${idx}`} className="rounded border border-border/40 p-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" size="sm">P{stage.priority}</Badge>
                    <span className="font-medium text-foreground">{stage.name || stage.stageId}</span>
                    <Badge variant={stage.enabled ? "success" : "neutral"} size="sm">
                      {stage.enabled ? "enabled" : "disabled"}
                    </Badge>
                    <span className="text-muted-foreground">{describeKavachTrigger(stage.trigger)}</span>
                  </div>
                  <div className="mt-1 text-muted-foreground">
                    Adjustment: {describeKavachTemplate(stage.template)} · Order: {stage.orderConstraints.orderType} ({stage.orderConstraints.priority}) · Recovery: {stage.recovery.completionCriteria}
                  </div>
                </div>
              ))}
            </div>
          )}
          <p className="text-xs text-muted-foreground">configVersion {plan.configVersion} (incremented by the backend when plan content changes).</p>
        </CardContent>
      </Card>
    </div>
  );
}
