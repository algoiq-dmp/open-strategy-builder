import { apiDelete, apiGet, apiPost, apiPut } from "@/api/client";

export type StrategyListItem = {
  id: string;
  name: string;
  description?: string;
  family?: string;
  market: string;
  status: string;
  version: string;
  updatedAt: string;
  risk: string;
  owner: string;
  creationMode?: string;
  packagePath?: string;
  packageVersion?: number;
  legsCount?: number;
  rulesCount?: number;
  adjustmentsCount?: number;
  governanceStatus?: string;
  riskConfigId?: string | null;
};

export type TemplateItem = {
  id: string;
  name: string;
  type: string;
  description?: string | null;
  market?: string | null;
  category?: string;
  complexity?: string | null;
  usageCount?: number | null;
  rating?: number | null;
  author?: string | null;
  enabled?: boolean;
  action?: string | null;
  priority?: number;
  maxExecutions?: number;
  createdAt?: string;
  updatedAt?: string;
};

export type LibraryItem = {
  id: string;
  name: string;
  type: "Strategy" | "Component" | "Rule";
  description?: string | null;
  market: string;
  category: string;
  complexity?: string | null;
  status?: string;
  tags?: string[];
};

export type VersionEntry = {
  id: string;
  strategyId?: string;
  strategyName: string;
  version: string;
  status: string;
  date: string;
  changes: string;
  author: string;
};

export type AuditLogEntry = {
  id: string;
  action: string;
  strategyName: string;
  version: string;
  user: string;
  timestamp: string;
  type: "create" | "update" | "rollback" | "delete" | "validate" | "template";
};

export type AdjustmentTemplateItem = {
  id: string;
  name: string;
  type: string;
  enabled: boolean;
  priority: number;
  maxExecutions: number;
  coolingPeriod: number;
  executionOrder: number;
  trigger: string;
  action: string;
  dependencies: string[];
};

export type DashboardStats = {
  totalStrategies: number;
  activeStrategies: number;
  readyToDeploy: number;
  drafts: number;
  changeTotal: string;
  changeActive: string;
  changeDrafts: string;
};

export type ActivityEntry = {
  action: string;
  name: string;
  time: string;
  type: "update" | "create" | "validate" | "template";
};

type ApiStrategyRow = {
  id: string;
  name?: string;
  description?: string | null;
  family?: string | null;
  status?: string;
  version?: string;
  updatedAt?: string;
  riskProfile?: string | null;
  owner?: string | null;
  creationMode?: string;
  packagePath?: string;
  packageVersion?: number;
  marketSelection?: { indices?: string[]; index?: string } | null;
  entryRules?: { groups?: unknown[] } | null;
  adjustments?: unknown[] | null;
  legs?: unknown[] | null;
  riskGovernanceStatus?: string | null;
  riskConfigId?: string | null;
};

function countRuleNodes(groups: unknown[] | undefined): number {
  if (!Array.isArray(groups)) return 0;
  let count = 0;
  const walk = (group: any) => {
    if (!group || !Array.isArray(group.rules)) return;
    for (const rule of group.rules) {
      if (rule && Array.isArray(rule.rules)) walk(rule);
      else count += 1;
    }
  };
  for (const group of groups) walk(group);
  return count;
}

/** The API stores market in a JSON blob and risk as `riskProfile`. */
export function toStrategyListItem(row: ApiStrategyRow): StrategyListItem {
  const indices = row.marketSelection?.indices;
  const market =
    Array.isArray(indices) && indices.length > 0
      ? indices.join(", ")
      : row.marketSelection?.index || "";
  return {
    id: row.id,
    name: row.name || "(untitled)",
    description: row.description || "",
    family: row.family || "CUSTOM",
    market,
    status: row.status || "DRAFT",
    version: row.version || "1.0.0",
    updatedAt: row.updatedAt || "",
    risk: row.riskProfile || "",
    owner: row.owner || "",
    creationMode: row.creationMode || "MANUAL",
    packagePath: row.packagePath,
    packageVersion: row.packageVersion,
    legsCount: Array.isArray(row.legs) ? row.legs.filter((l: any) => l?.enabled !== false).length : undefined,
    rulesCount: countRuleNodes(row.entryRules?.groups),
    adjustmentsCount: Array.isArray(row.adjustments) ? row.adjustments.length : undefined,
    governanceStatus: row.riskGovernanceStatus || "RISK_CONFIGURATION_PENDING",
    riskConfigId: row.riskConfigId || null,
  };
}

export const StrategyService = {
  list: async (): Promise<StrategyListItem[]> => {
    const raw = await apiGet<any>("/strategies");
    const rows: ApiStrategyRow[] = Array.isArray(raw)
      ? raw
      : Array.isArray(raw?.data)
        ? raw.data
        : [];
    return rows.map(toStrategyListItem);
  },
  getById: (id: string) => apiGet<Record<string, any>>(`/strategies/${id}`),
  getStats: () => apiGet<DashboardStats>("/strategies/stats"),
  getActivity: () => apiGet<ActivityEntry[]>("/strategies/activity"),
  getVersions: async (strategyId?: string): Promise<VersionEntry[]> => {
    let id = strategyId;
    let name = "";
    if (!id) {
      const list = await apiGet<StrategyListItem[]>("/strategies");
      id = list[0]?.id;
      name = list[0]?.name ?? "";
    }
    if (!id) return [];
    const raw = await apiGet<any>(`/versions/${id}`);
    const versions: any[] = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
    return versions.map((v: any) => ({
      id: v.id,
      strategyId: v.strategyId || id,
      strategyName: name || v.strategyId || id,
      version: String(v.version ?? ""),
      status: "",
      date: (v.createdAt || "").slice(0, 10),
      changes: v.changes || "Snapshot",
      author: v.createdBy || "system",
    }));
  },
  getAuditLog: async (params?: { strategyId?: string; limit?: number }): Promise<AuditLogEntry[]> => {
    const q = new URLSearchParams();
    if (params?.strategyId) q.set("strategyId", params.strategyId);
    if (params?.limit) q.set("limit", String(params.limit));
    const raw = await apiGet<any>(`/audit${q.toString() ? `?${q.toString()}` : ""}`);
    const entries: any[] = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
    return entries.map((r: any) => {
      const action: string = r.action || "";
      const type: AuditLogEntry["type"] = action.includes("delete")
        ? "delete"
        : action.includes("create") || action.includes("duplicate")
          ? "create"
          : action.includes("valid")
            ? "validate"
            : "update";
      return {
        id: r.id,
        action: action.replace(".", " ").toUpperCase(),
        strategyName: r.strategy?.name || r.strategyId || "System",
        version: "",
        user: r.userId || "system",
        timestamp: r.timestamp,
        type,
      };
    });
  },
  remove: (id: string) => apiDelete<void>(`/strategies/${id}`),
  update: (id: string, data: Record<string, unknown>) =>
    apiPut<Record<string, any>>(`/strategies/${id}`, data),
  rollbackVersion: (strategyId: string, versionId: string) =>
    apiPost<Record<string, any>>(`/versions/rollback/${strategyId}/${versionId}`),
};

export const TemplateService = {
  list: () => apiGet<TemplateItem[]>("/templates"),
};

export const LibraryService = {
  list: () => apiGet<LibraryItem[]>("/templates/library"),
};

export const AdjustmentService = {
  list: () => apiGet<AdjustmentTemplateItem[]>("/adjustments"),
};
