import { describe, it, expect, afterEach, vi } from "vitest";
import {
  AI_STATUS_META,
  FIELD_SOURCE_META,
  aiStrategyTypeLabel,
  buildRequirementChecklist,
  describeConditionList,
  formatRiskLine,
} from "@/lib/ai-strategy";
import {
  deleteAiAttachment,
  explainAiSession,
  listAiSessions,
  saveAiStrategy,
  sendAiMessage,
  startAiSession,
  submitAiApproval,
} from "@/api/ai-strategy";
import { createStrategyVersion } from "@/api/strategies";

describe("AI builder requirement checklist (Sprint 24)", () => {
  const draft = {
    underlying: "NIFTY",
    exchange: "NSE",
    segment: "FNO",
    strategyType: "IRON_CONDOR",
    expiry: "WEEKLY",
    entryConditions: [
      { field: "iv_percentile", operator: ">=", value: 70, label: "IV percentile ≥ 70", category: "VOLATILITY" },
    ],
    legs: [
      { action: "SELL" as const, side: "CE" as const, strikeMethod: "DELTA", delta: 20 },
      { action: "SELL" as const, side: "PE" as const, strikeMethod: "DELTA", delta: 20 },
      { action: "BUY" as const, side: "CE" as const, strikeMethod: "DELTA", delta: 10 },
      { action: "BUY" as const, side: "PE" as const, strikeMethod: "DELTA", delta: 10 },
    ],
    risk: { overallStopLoss: 25000, overallTarget: 40000 },
  };
  const sources: Record<string, any> = {
    underlying: "USER",
    exchange: "DEFAULT",
    segment: "DEFAULT",
    strategyType: "USER",
    expiry: "USER",
    entryConditions: "USER",
    legs: "AI_SUGGESTED",
    risk: "USER",
  };

  it("covers all 21 requirement fields from Part 6.2", () => {
    const items = buildRequirementChecklist(draft, sources);
    expect(items).toHaveLength(21);
    const keys = items.map((item) => item.key);
    expect(keys).toEqual(
      expect.arrayContaining([
        "underlying",
        "exchange",
        "segment",
        "strategyType",
        "marketConditions",
        "entryConditions",
        "exitConditions",
        "expiry",
        "strikeSelection",
        "deltaConditions",
        "ivConditions",
        "legs",
        "direction",
        "quantity",
        "stopLoss",
        "target",
        "trailingStopLoss",
        "capitalAllocation",
        "maxRisk",
        "reEntryRules",
        "executionPreferences",
      ]),
    );
  });

  it("shows where each value came from", () => {
    const items = new Map(buildRequirementChecklist(draft, sources).map((item) => [item.key, item]));

    expect(items.get("underlying")).toMatchObject({ value: "NIFTY", source: "USER" });
    expect(items.get("exchange")).toMatchObject({ value: "NSE", source: "DEFAULT" });
    expect(items.get("legs")?.source).toBe("AI_SUGGESTED");
    expect(items.get("direction")).toMatchObject({ value: "Mixed buy/sell", source: "AI_SUGGESTED" });
    expect(items.get("strategyType")).toMatchObject({ value: "Iron Condor", source: "USER" });
    expect(items.get("stopLoss")).toMatchObject({ source: "USER" });
    expect(items.get("stopLoss")?.value).toContain("25,000");
    expect(items.get("target")?.value).toContain("40,000");
    expect(items.get("marketConditions")).toMatchObject({ value: "—", source: "MISSING" });
    expect(items.get("trailingStopLoss")).toMatchObject({ value: "—", source: "MISSING" });
  });

  it("labels missing mandatory fields as MISSING", () => {
    const items = new Map(buildRequirementChecklist({ underlying: "NIFTY" }, { underlying: "USER" }).map((item) => [item.key, item]));
    expect(items.get("expiry")?.source).toBe("MISSING");
    expect(items.get("maxRisk")?.source).toBe("MISSING");
  });

  it("maps field source and status labels", () => {
    expect(FIELD_SOURCE_META.USER.label).toBe("You");
    expect(FIELD_SOURCE_META.AI_SUGGESTED.label).toBe("AI suggestion");
    expect(FIELD_SOURCE_META.AI_SUGGESTED.variant).toBe("accent");
    expect(FIELD_SOURCE_META.MISSING.variant).toBe("warning");
    expect(AI_STATUS_META.CONFIGURATION_READY.variant).toBe("success");
    expect(AI_STATUS_META.SAVED.label).toMatch(/draft/i);
  });

  it("formats conditions and risk lines without inventing values", () => {
    expect(describeConditionList(draft.entryConditions)).toEqual(["IV percentile ≥ 70"]);
    expect(formatRiskLine({ overallStopLoss: 25000, overallTarget: 40000 })).toBe(
      "Max loss ₹25,000 · Target ₹40,000",
    );
    expect(formatRiskLine({})).toBe("No risk limits configured");
    expect(aiStrategyTypeLabel("SHORT_STRADDLE")).toBe("Short Straddle");
    expect(aiStrategyTypeLabel(undefined)).toBe("Not set");
  });
});

describe("AI strategy API client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function mockFetch(body: unknown = {}, status = 200) {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    }));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("starts a session with the chosen language", async () => {
    const fetchMock = mockFetch({ id: "s1" });
    await startAiSession({ language: "hi" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/ai-strategy\/sessions$/);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ language: "hi" });
  });

  it("lists sessions with GET", async () => {
    const fetchMock = mockFetch([]);
    await listAiSessions();
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/ai-strategy\/sessions$/);
    expect(init?.method).toBe("GET");
  });

  it("sends clarification answers to the clarification endpoint", async () => {
    const fetchMock = mockFetch({ id: "s1" });
    await sendAiMessage("s1", "Weekly.", "clarification");
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/ai-strategy\/sessions\/s1\/clarification$/);
    expect(JSON.parse(String(init?.body))).toEqual({ message: "Weekly." });
  });

  it("records an approval decision for a specific generation", async () => {
    const fetchMock = mockFetch({ session: {}, approval: {} });
    await submitAiApproval("s1", { generationId: "g2", decision: "APPROVED", notes: "ok" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/ai-strategy\/sessions\/s1\/approval$/);
    expect(JSON.parse(String(init?.body))).toEqual({
      generationId: "g2",
      decision: "APPROVED",
      notes: "ok",
    });
  });

  it("saves through the save endpoint and omits an empty generationId", async () => {
    const fetchMock = mockFetch({ saved: true });
    await saveAiStrategy("s1");
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/ai-strategy\/sessions\/s1\/save$/);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({});
  });

  it("asks for an explanation via POST /explain", async () => {
    const fetchMock = mockFetch({ explanation: "…", session: {} });
    await explainAiSession("s1");
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/ai-strategy\/sessions\/s1\/explain$/);
    expect(init?.method).toBe("POST");
  });

  it("removes an attachment via DELETE /sessions/:id/attachments/:attachmentId", async () => {
    const fetchMock = mockFetch({ id: "s1", attachments: [] });
    await deleteAiAttachment("s1", "att-1");
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/ai-strategy\/sessions\/s1\/attachments\/att-1$/);
    expect(init?.method).toBe("DELETE");
  });

  it("creates a strategy version snapshot when the manual builder saves", async () => {
    const fetchMock = mockFetch({ id: "v2", version: 2 });
    await createStrategyVersion("strat-1", "Saved from manual builder");
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/versions\/strat-1$/);
    expect(JSON.parse(String(init?.body))).toEqual({ changes: "Saved from manual builder" });
  });
});
