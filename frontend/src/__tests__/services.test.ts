import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/api/client", () => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(() => Promise.resolve({ text: "{}" })),
}));

import { apiGet, apiPost } from "@/api/client";
import { StrategyService, TemplateService, LibraryService, AdjustmentService, toStrategyListItem } from "@/services/backend-service";
import { LLMService } from "@/services/llm-service";

describe("Backend Service Layer (contract assertions — P1-05 strengthened)", () => {
  const get = vi.mocked(apiGet);

  beforeEach(() => {
    get.mockReset();
    get.mockResolvedValue({} as any);
  });

  it("StrategyService.list calls /strategies and maps list rows to StrategyListItem", async () => {
    get.mockResolvedValueOnce([
      {
        id: "s1",
        name: "Demo",
        family: "IRON_CONDOR",
        status: "READY",
        version: "1.2.0",
        updatedAt: "2027-01-01T00:00:00.000Z",
        marketSelection: { indices: ["NIFTY"] },
        legs: [{ enabled: true }, { enabled: true }, { enabled: false }],
        entryRules: { groups: [{ rules: [{ id: "r1" }] }] },
        adjustments: [{ id: "a1" }],
      },
    ]);
    const result = await StrategyService.list();
    expect(get).toHaveBeenCalledWith("/strategies");
    expect(result).toEqual([
      expect.objectContaining({
        id: "s1",
        name: "Demo",
        family: "IRON_CONDOR",
        market: "NIFTY",
        status: "READY",
        version: "1.2.0",
        legsCount: 2,
        rulesCount: 1,
        adjustmentsCount: 1,
      }),
    ]);
  });

  it("StrategyService.list unwraps { data: [...] } and returns [] for malformed payloads", async () => {
    get.mockResolvedValueOnce({ data: [{ id: "s2", name: "Wrapped" }] } as any);
    expect(await StrategyService.list()).toEqual([expect.objectContaining({ id: "s2", name: "Wrapped", family: "CUSTOM", status: "DRAFT" })]);
    get.mockResolvedValueOnce({ unexpected: true } as any);
    expect(await StrategyService.list()).toEqual([]);
  });

  it("StrategyService.getStats returns the API stats contract", async () => {
    const stats = { totalStrategies: 27, activeStrategies: 0, readyToDeploy: 27, drafts: 0, changeTotal: "+0%", changeActive: "0", changeDrafts: "0" };
    get.mockResolvedValueOnce(stats as any);
    await expect(StrategyService.getStats()).resolves.toEqual(stats);
    expect(get).toHaveBeenCalledWith("/strategies/stats");
  });

  it("StrategyService.getActivity returns the API activity array", async () => {
    const activity = [{ action: "create.strategy", name: "Demo", time: "2027-01-01", type: "create" as const }];
    get.mockResolvedValueOnce(activity as any);
    await expect(StrategyService.getActivity()).resolves.toEqual(activity);
    expect(get).toHaveBeenCalledWith("/strategies/activity");
  });

  it("StrategyService.getVersions maps version rows for a strategy id", async () => {
    get.mockResolvedValueOnce([
      { id: "v1", strategyId: "s1", version: 2, changes: "Edited", createdBy: "admin", createdAt: "2027-01-02T10:00:00.000Z" },
    ] as any);
    const result = await StrategyService.getVersions("s1");
    expect(get).toHaveBeenCalledWith("/versions/s1");
    expect(result).toEqual([
      { id: "v1", strategyId: "s1", strategyName: "s1", version: "2", status: "", date: "2027-01-02", changes: "Edited", author: "admin" },
    ]);
  });

  it("StrategyService.getAuditLog maps audit rows and passes query params", async () => {
    get.mockResolvedValueOnce([
      { id: "a1", action: "delete.strategy", strategyId: "s1", userId: "u1", timestamp: "2027-01-02T10:00:00.000Z" },
      { id: "a2", action: "create.strategy", strategy: { name: "Demo" }, userId: "u2", timestamp: "2027-01-02T10:05:00.000Z" },
      { id: "a3", action: "validate.rules", strategyId: "s1", timestamp: "2027-01-02T10:10:00.000Z" },
    ] as any);
    const result = await StrategyService.getAuditLog({ strategyId: "s1", limit: 5 });
    expect(get).toHaveBeenCalledWith("/audit?strategyId=s1&limit=5");
    expect(result).toEqual([
      { id: "a1", action: "DELETE STRATEGY", strategyName: "s1", version: "", user: "u1", timestamp: "2027-01-02T10:00:00.000Z", type: "delete" },
      { id: "a2", action: "CREATE STRATEGY", strategyName: "Demo", version: "", user: "u2", timestamp: "2027-01-02T10:05:00.000Z", type: "create" },
      { id: "a3", action: "VALIDATE RULES", strategyName: "s1", version: "", user: "system", timestamp: "2027-01-02T10:10:00.000Z", type: "validate" },
    ]);
  });

  it("StrategyService.getById calls /strategies/:id and returns the record", async () => {
    const row = { id: "1", name: "Strategy One" };
    get.mockResolvedValueOnce(row as any);
    await expect(StrategyService.getById("1")).resolves.toEqual(row);
    expect(get).toHaveBeenCalledWith("/strategies/1");
  });

  it("TemplateService.list calls /templates and returns the legacy TemplateItem array contract", async () => {
    const rows = [
      { id: "t1", name: "Roll", type: "Adjustment", description: "desc", category: "Adjustment", market: null, complexity: null, usageCount: null, rating: null, author: null, enabled: true, action: "ROLL_SHORT_LEG" },
    ];
    get.mockResolvedValueOnce(rows as any);
    const result = await TemplateService.list();
    expect(get).toHaveBeenCalledWith("/templates");
    expect(Array.isArray(result)).toBe(true);
    expect(result).toEqual(rows);
  });

  it("LibraryService.list calls /templates/library and returns the LibraryItem array contract", async () => {
    const rows = [
      { id: "s1", name: "Ready Strategy", type: "Strategy", description: "desc", market: "NIFTY", category: "EARNINGS", complexity: "MEDIUM", status: "READY", tags: ["weekly"] },
    ];
    get.mockResolvedValueOnce(rows as any);
    const result = await LibraryService.list();
    expect(get).toHaveBeenCalledWith("/templates/library");
    expect(Array.isArray(result)).toBe(true);
    expect(result).toEqual(rows);
  });

  it("AdjustmentService.list calls /adjustments and returns the adjustment array contract", async () => {
    const rows = [{ id: "adj1", name: "Roll Short", type: "ADJUSTMENT", enabled: true, priority: 1 }];
    get.mockResolvedValueOnce(rows as any);
    const result = await AdjustmentService.list();
    expect(get).toHaveBeenCalledWith("/adjustments");
    expect(result).toEqual(rows);
  });
});

describe("toStrategyListItem (My Strategies row summary)", () => {
  it("maps market, family, enabled legs, nested rule count and adjustments", () => {
    const item = toStrategyListItem({
      id: "s1",
      name: "MST demo",
      description: "desc",
      family: "IRON_CONDOR",
      status: "READY",
      version: "1.0.0",
      updatedAt: "2026-12-16T00:00:00.000Z",
      riskProfile: "LOW",
      owner: "R&D",
      marketSelection: { indices: ["NIFTY"] },
      legs: [{ enabled: true }, { enabled: true }, { enabled: false }],
      entryRules: {
        groups: [{
          id: "g", operator: "AND", enabled: true, priority: 1,
          rules: [
            { id: "r1", field: "price", operator: ">", value: 100, category: "PRICE", label: "p" },
            { id: "sub", operator: "OR", enabled: true, priority: 1, rules: [
              { id: "r2", field: "rsi", operator: ">=", value: 55, category: "INDICATOR", label: "r" },
              { id: "r3", field: "ema", operator: ">", value: 100, category: "INDICATOR", label: "e" },
            ] },
          ],
        }],
      },
      adjustments: [{ id: "a1" }, { id: "a2" }],
    });
    expect(item.market).toBe("NIFTY");
    expect(item.family).toBe("IRON_CONDOR");
    expect(item.description).toBe("desc");
    expect(item.legsCount).toBe(2);
    expect(item.rulesCount).toBe(3);
    expect(item.adjustmentsCount).toBe(2);
  });
});

describe("LLM Service Layer", () => {
  it("LLMService.suggestStrategy is callable", () => {
    expect(typeof LLMService.suggestStrategy).toBe("function");
  });

  it("LLMService.suggestLegs is callable", () => {
    expect(typeof LLMService.suggestLegs).toBe("function");
  });

  it("LLMService.suggestEntryRules is callable", () => {
    expect(typeof LLMService.suggestEntryRules).toBe("function");
  });

  it("LLMService.suggestRiskRules is callable", () => {
    expect(typeof LLMService.suggestRiskRules).toBe("function");
  });

  it("LLMService calls use a timeout long enough for reasoning models", async () => {
    const post = vi.mocked(apiPost);
    post.mockClear();
    await LLMService.suggestEntryRules({ family: "LONG_STRANGLE", market: "NIFTY", legs: [] });
    expect(post).toHaveBeenLastCalledWith(
      "/llm/entry-rules",
      expect.objectContaining({ family: "LONG_STRANGLE" }),
      expect.objectContaining({ timeout: 120000 }),
    );
    await LLMService.suggestLegs("LONG_STRANGLE");
    expect(post).toHaveBeenLastCalledWith(
      "/llm/legs",
      expect.objectContaining({ familyId: "LONG_STRANGLE" }),
      expect.objectContaining({ timeout: 120000 }),
    );
    await LLMService.suggestRiskRules({ name: "test" });
    expect(post).toHaveBeenLastCalledWith(
      "/llm/risk-rules",
      expect.any(Object),
      expect.objectContaining({ timeout: 120000 }),
    );
    await LLMService.suggestStrategy("CUSTOM_TIMEOUT_TEST");
    expect(post).toHaveBeenLastCalledWith(
      "/llm/generate",
      expect.any(Object),
      expect.objectContaining({ timeout: 120000 }),
    );
  });
});
