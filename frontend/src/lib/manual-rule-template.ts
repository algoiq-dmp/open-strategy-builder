import {
  createRuleTemplate,
  listRuleTemplates,
  updateRuleTemplate,
  type RiskConfig,
  type RuleTemplate,
} from "@/api/external-sources";
import type { Strategy } from "@/types";
import { stableStringify } from "@/lib/external-sources";

/**
 * Sprint 23 — Mode 2 alignment.
 *
 * A manual strategy and an external rule template are two faces of the same
 * reusable base strategy (Part 2 / Part 7). When the builder saves a strategy,
 * this mapper mirrors its unambiguous risk limits into a MANUAL rule template
 * linked by `baseStrategyId`, so the unified template list shows all three
 * creation modes in one vocabulary.
 *
 * Only values with a clear currency/lot meaning are copied. Stop-loss types
 * such as DELTA or ATR are not silently re-labelled as rupee amounts — if the
 * strategy has no explicit rupee limit, no template is written and the caller
 * is told why.
 */

/**
 * Stop/exit types whose `value` is a currency/premium amount and can therefore
 * be mirrored safely into the rule template's rupee risk limits. Non-currency
 * measures (ATR points, delta, gamma, IV, premium level, trailing exit, etc.)
 * are intentionally not copied — mirroring them would create risk limits in the
 * wrong units (see Master Testing V1.0 BUG-11).
 */
const CURRENCY_STOP_TYPES = new Set(["COMBINED_PREMIUM", "LEG_PREMIUM", "PORTFOLIO"]);
const CURRENCY_TARGET_TYPES = new Set(["TARGET_POINTS", "TARGET_PERCENT"]);

export function riskConfigFromManualStrategy(strategy: Strategy): RiskConfig | null {
  const risk: RiskConfig = {};
  const stop = strategy.stopLoss;
  const exit = strategy.exit;
  const position = strategy.position;
  const portfolio = strategy.portfolio;

  const stopIsCurrency = !!stop && CURRENCY_STOP_TYPES.has(stop.type);
  const exitIsCurrency = !!exit && CURRENCY_TARGET_TYPES.has(exit.type);

  if (stop?.enabled && stopIsCurrency && stop.value > 0) risk.overallStopLoss = stop.value;
  if (stop?.enabled && stopIsCurrency && stop.trailingStop > 0) risk.trailingStopLoss = stop.trailingStop;
  if (exit?.enabled && exitIsCurrency && exit.value > 0) risk.overallTarget = exit.value;
  if (position?.maxLots > 0) risk.maxLots = position.maxLots;
  if (position?.multiplier > 0) risk.quantityMultiplier = position.multiplier;
  if (portfolio?.maxCapital > 0) risk.maxCapital = portfolio.maxCapital;
  if (portfolio?.maxPositions > 0) risk.maxOpenPositions = portfolio.maxPositions;

  const hasControl = ["overallStopLoss", "overallTarget", "maxDailyLoss", "maxCapital"].some(
    (key) => typeof risk[key] === "number" && (risk[key] as number) > 0,
  );
  return hasControl ? risk : null;
}

export interface ManualTemplateSyncResult {
  template: RuleTemplate;
  created: boolean;
  updated: boolean;
}

export interface PendingManualTemplateSync {
  strategyId: string;
  riskConfig: RiskConfig;
  name: string;
  description?: string;
  version: string;
  status: Strategy["status"];
  queuedAt: string;
}

const PENDING_TEMPLATE_SYNC_KEY = "osf-pending-rule-template-syncs";

function readPendingQueue(): PendingManualTemplateSync[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(PENDING_TEMPLATE_SYNC_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is PendingManualTemplateSync =>
        Boolean(entry) &&
        typeof (entry as PendingManualTemplateSync).strategyId === "string" &&
        typeof (entry as PendingManualTemplateSync).name === "string" &&
        Boolean((entry as PendingManualTemplateSync).riskConfig),
    );
  } catch {
    return [];
  }
}

function writePendingQueue(entries: PendingManualTemplateSync[]): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(PENDING_TEMPLATE_SYNC_KEY, JSON.stringify(entries.slice(-50)));
  } catch {
    /* storage full/unavailable — queue is best-effort only */
  }
}

/**
 * Durably remembers a failed best-effort manual-template mirror so the next
 * builder save/mount can retry it. The strategy save itself is never rolled
 * back or repeated by this queue.
 */
export function queueManualRuleTemplateSync(strategyId: string, strategy: Strategy): boolean {
  const riskConfig = riskConfigFromManualStrategy(strategy);
  if (!riskConfig) return false;
  const entry: PendingManualTemplateSync = {
    strategyId,
    riskConfig,
    name: strategy.info.name.trim(),
    description: strategy.info.description?.trim() || undefined,
    version: strategy.info.version || "1.0.0",
    status: strategy.status,
    queuedAt: new Date().toISOString(),
  };
  const queue = readPendingQueue().filter((item) => item.strategyId !== strategyId);
  queue.push(entry);
  writePendingQueue(queue);
  return true;
}

export function getPendingManualRuleTemplateSyncs(): PendingManualTemplateSync[] {
  return readPendingQueue();
}

async function syncManualRuleTemplateEntry(entry: PendingManualTemplateSync): Promise<ManualTemplateSyncResult> {
  const { strategyId, riskConfig, name, description, version } = entry;
  const existing =
    (await listRuleTemplates({ creationMode: "MANUAL", baseStrategyId: strategyId }))[0] ?? null;

  if (!existing) {
    const template = await createRuleTemplate({
      name,
      description,
      creationMode: "MANUAL",
      baseStrategyId: strategyId,
      baseStrategyVersion: version,
      status: entry.status === "ACTIVE" ? "ACTIVE" : "DRAFT",
      riskConfig,
    });
    return { template, created: true, updated: false };
  }

  const sameRules = stableStringify(existing.riskConfig) === stableStringify(riskConfig);
  const sameMeta =
    existing.name === name &&
    (existing.description ?? undefined) === description &&
    existing.baseStrategyVersion === version;

  if (sameRules && sameMeta) {
    return { template: existing, created: false, updated: false };
  }

  const updated = await updateRuleTemplate(existing.id, {
    name,
    description,
    baseStrategyVersion: version,
    ...(sameRules ? {} : { riskConfig, changeNote: "synced from manual builder save" }),
  });
  return { template: updated, created: false, updated: true };
}

/**
 * Creates or updates the MANUAL rule template for a saved strategy.
 * Returns null when the strategy has no rupee risk control to mirror.
 * Network/validation errors propagate so the caller can report them without
 * failing the strategy save itself.
 */
export async function syncManualRuleTemplate(
  strategyId: string,
  strategy: Strategy,
): Promise<ManualTemplateSyncResult | null> {
  const riskConfig = riskConfigFromManualStrategy(strategy);
  if (!riskConfig) return null;
  return syncManualRuleTemplateEntry({
    strategyId,
    riskConfig,
    name: strategy.info.name.trim(),
    description: strategy.info.description?.trim() || undefined,
    version: strategy.info.version || "1.0.0",
    status: strategy.status,
    queuedAt: new Date().toISOString(),
  });
}

/**
 * Retries queued template mirrors (oldest first). Successful entries are
 * removed; failures remain queued for a later save/mount retry.
 */
export async function drainPendingManualRuleTemplateSyncs(): Promise<{
  processed: number;
  synced: number;
  remaining: number;
  errors: string[];
}> {
  const queue = readPendingQueue();
  if (queue.length === 0) return { processed: 0, synced: 0, remaining: 0, errors: [] };
  const remaining: PendingManualTemplateSync[] = [];
  const errors: string[] = [];
  let processed = 0;
  let synced = 0;
  for (const entry of queue) {
    processed += 1;
    try {
      await syncManualRuleTemplateEntry(entry);
      synced += 1;
    } catch (error) {
      remaining.push(entry);
      errors.push(error instanceof Error ? error.message : "Template sync retry failed");
    }
  }
  writePendingQueue(remaining);
  return { processed, synced, remaining: remaining.length, errors };
}
