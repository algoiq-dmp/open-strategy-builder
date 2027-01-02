import type { RuleGroup, RuleNode, Strategy } from "@/types";
import type { KavachAdjustmentStatusResponse } from "@/api/strategies";
import {
  evaluateBuilderReadiness,
  type BuilderReadinessResult,
} from "@/lib/strategy-builder-readiness";

export interface BuilderCheck {
  key: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface BuildBuilderSummaryOptions {
  saved?: boolean;
  /** True when a saved strategy has local edits not yet persisted to the server. */
  dirty?: boolean;
  validationErrorCount?: number;
  /** Optional read-only Kavach adjustment-status payload for runtime trade evidence. */
  runtimeStatus?: KavachAdjustmentStatusResponse | null;
  strategyVersion?: string;
  planConfigHash?: string | null;
  emergencyStopped?: boolean;
  openCriticalBugs?: number;
  blockedTests?: boolean;
  testStatusUnavailable?: boolean;
}

export interface BuilderSummary {
  name: string;
  family: string;
  market: string;
  legCount: number;
  ruleCount: number;
  adjustmentCount: number;
  checks: BuilderCheck[];
  completedChecks: number;
  totalChecks: number;
  /** Advisory 0-100 Strategy Builder readiness (Kavach + adjustment trades). */
  readiness: BuilderReadinessResult;
}

function countRuleNodes(group: RuleGroup | RuleNode | undefined | null): number {
  if (!group) return 0;
  // Rule nodes also carry an `operator` (>, <, ==…), so distinguish groups by
  // their nested `rules` array rather than by the operator key.
  if (Array.isArray((group as RuleGroup).rules)) {
    const node = group as RuleGroup;
    if (node.enabled === false) return 0;
    return (node.rules ?? []).reduce((sum, entry) => sum + countRuleNodes(entry), 0);
  }
  return 1;
}

/**
 * Pure builder summary shared by the Builder context panel and unit tests.
 * Deriving the checklist here keeps the 1920px workspace panel deterministic
 * and independent from component state.
 */
export function buildBuilderSummary(
  strategy: Strategy,
  options: BuildBuilderSummaryOptions = {},
): BuilderSummary {
  const enabledLegs = (strategy.legs ?? []).filter((leg) => leg.enabled !== false);
  const entryRuleCount = (strategy.entryRules?.groups ?? []).reduce(
    (sum, group) => sum + countRuleNodes(group),
    0,
  );
  const name = strategy.info?.name?.trim() ?? "";
  const family = strategy.info?.family ?? "";
  const market = (strategy.market?.indices ?? []).join(", ");
  const hasStop =
    Boolean(strategy.stopLoss?.enabled) ||
    Boolean(strategy.riskPolicy?.stopLoss?.enabled);
  const hasExit =
    Boolean(strategy.exit?.enabled) ||
    (strategy.legs ?? []).some((leg) => Boolean(leg.exitType));

  const checks: BuilderCheck[] = [
    {
      key: "identity",
      label: "Strategy name set",
      passed: name.length > 0,
      detail: name || "Add a name in Step 1",
    },
    {
      key: "family",
      label: "Strategy family selected",
      passed: Boolean(family),
      detail: family || "Choose a family in Step 1",
    },
    {
      key: "legs",
      label: "At least one enabled leg",
      passed: enabledLegs.length > 0,
      detail: `${enabledLegs.length} enabled leg${enabledLegs.length === 1 ? "" : "s"}`,
    },
    {
      key: "entry-rules",
      label: "Entry rules configured",
      passed: entryRuleCount > 0,
      detail: `${entryRuleCount} rule${entryRuleCount === 1 ? "" : "s"}`,
    },
    {
      key: "stop-loss",
      label: "Stop loss configured",
      passed: hasStop,
      detail: hasStop ? "Enabled" : "Enable a stop loss in Step 7",
    },
    {
      key: "exit",
      label: "Exit rules configured",
      passed: hasExit,
      detail: hasExit ? "Enabled" : "Configure an exit in Step 8",
    },
    {
      key: "saved",
      label: "Saved to server",
      passed: Boolean(options.saved),
      detail: options.saved
        ? options.dirty
          ? "Unsaved changes — server copy is older"
          : "Stored in Strategy Bank"
        : (options.validationErrorCount ?? 0) > 0
          ? `${options.validationErrorCount} validation issue${options.validationErrorCount === 1 ? "" : "s"}`
          : "Local draft (auto-saved)",
    },
  ];

  const readiness = evaluateBuilderReadiness(strategy, {
    runtimeStatus: options.runtimeStatus ?? null,
    strategyVersion: options.strategyVersion,
    planConfigHash: options.planConfigHash,
    emergencyStopped: options.emergencyStopped,
    openCriticalBugs: options.openCriticalBugs,
    blockedTests: options.blockedTests,
    testStatusUnavailable: options.testStatusUnavailable,
  }).result;

  return {
    name,
    family,
    market,
    legCount: enabledLegs.length,
    ruleCount: entryRuleCount,
    adjustmentCount: (strategy.adjustments ?? []).length,
    checks,
    completedChecks: checks.filter((check) => check.passed).length,
    totalChecks: checks.length,
    readiness,
  };
}
