type AnyStrategy = Record<string, any>;

/** Canonical market labels: marketSelection.indices (array) or legacy index/list market. */
export function compareMarketLabel(s: AnyStrategy): string {
  const selection = s.marketSelection;
  if (selection && typeof selection === "object") {
    const indices = Array.isArray(selection.indices)
      ? selection.indices.filter((value: unknown) => typeof value === "string" && value.trim())
      : [];
    if (indices.length > 0) return indices.join(", ");
    if (typeof selection.index === "string" && selection.index.trim()) return selection.index;
  }
  if (typeof s.market === "string" && s.market.trim()) return s.market;
  if (s.market && typeof s.market === "object") {
    const indices = Array.isArray(s.market.indices)
      ? s.market.indices.filter((value: unknown) => typeof value === "string" && value.trim())
      : [];
    if (indices.length > 0) return indices.join(", ");
  }
  return "—";
}

function countGroupLeaves(group: unknown): number {
  if (!group || typeof group !== "object") return 0;
  const record = group as Record<string, any>;
  if (Array.isArray(record.rules)) {
    return record.rules.reduce(
      (sum: number, rule: unknown) =>
        sum +
        (rule && typeof rule === "object" && Array.isArray((rule as Record<string, any>).rules)
          ? countGroupLeaves(rule)
          : 1),
      0,
    );
  }
  return typeof record.field === "string" ? 1 : 0;
}

/**
 * Counts leaf entry rules from the canonical `entryRules.groups` tree. Falls
 * back to legacy `rules` arrays and the list-row `rulesCount` when full detail
 * has not loaded yet.
 */
export function compareEntryRuleCount(s: AnyStrategy): number | null {
  const groups = s.entryRules?.groups;
  if (Array.isArray(groups)) {
    return groups.reduce((sum: number, group: unknown) => sum + countGroupLeaves(group), 0);
  }
  const legacyRules = Array.isArray(s.entryRules?.rules)
    ? s.entryRules.rules
    : Array.isArray(s.entry?.rules)
      ? s.entry.rules
      : null;
  if (legacyRules) return legacyRules.length;
  if (typeof s.rulesCount === "number") return s.rulesCount;
  return null;
}

export function compareHedge(s: AnyStrategy): { type: string; distance: string } {
  const hedge = (s.hedgeConfig ?? s.hedge ?? {}) as Record<string, unknown>;
  const type = typeof hedge.type === "string" && hedge.type ? hedge.type : "—";
  const distance =
    typeof hedge.distance === "number" && Number.isFinite(hedge.distance)
      ? String(hedge.distance)
      : "—";
  return { type, distance };
}
