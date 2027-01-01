import { describe, it, expect, afterEach, vi } from "vitest";
import {
  EMPTY_RISK_FORM,
  EMPTY_SETTINGS_FORM,
  describeRiskConfig,
  riskConfigToForm,
  riskFormToConfig,
  settingsFormToPayload,
  settingsToForm,
  stableStringify,
  type RiskFormValues,
} from "@/lib/external-sources";
import {
  bindSourceMapping,
  listRuleTemplates,
} from "@/api/external-sources";

describe("risk configuration form (Sprint 23)", () => {
  const base: RiskFormValues = { ...EMPTY_RISK_FORM, name: "Aalap IV Spread" };

  it("builds the canonical riskConfig with numbers, instruments, prefix and extra rules", () => {
    const result = riskFormToConfig({
      ...base,
      overallStopLoss: "5000",
      overallTarget: "8000",
      maxDailyLoss: "25000",
      maxLots: "10",
      allowedInstruments: "nifty, banknifty",
      instanceIdPrefix: "ivs",
      extraJson: '{"timeBasedExit":{"time":"15:15"},"reEntryRules":{"max":1}}',
    });

    expect(result.ok).toBe(true);
    expect(result.riskConfig).toEqual({
      overallStopLoss: 5000,
      overallTarget: 8000,
      maxDailyLoss: 25000,
      maxLots: 10,
      allowedInstruments: ["NIFTY", "BANKNIFTY"],
      instanceIdPrefix: "IVS",
      timeBasedExit: { time: "15:15" },
      reEntryRules: { max: 1 },
    });
  });

  it("requires at least one risk control, mirroring the backend rule", () => {
    const result = riskFormToConfig({ ...base, maxLots: "5", maxOpenPositions: "2" });
    expect(result.ok).toBe(false);
    expect(result.errors.join(" ")).toMatch(/At least one risk control is required/);
  });

  it("rejects non-positive numbers instead of saving a silent no-op limit", () => {
    const result = riskFormToConfig({
      ...base,
      overallStopLoss: "-100",
      overallTarget: "abc",
      maxDailyLoss: "0",
    });
    expect(result.ok).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        "Overall stop loss must be a positive number",
        "Overall target must be a positive number",
        "Max daily loss must be a positive number",
      ]),
    );
  });

  it("requires whole numbers for max open positions", () => {
    const result = riskFormToConfig({ ...base, overallStopLoss: "100", maxOpenPositions: "1.5" });
    expect(result.ok).toBe(false);
    expect(result.errors).toContain("Max open positions must be a whole number");
  });

  it("rejects invalid additional-rules JSON and over-long prefixes", () => {
    const result = riskFormToConfig({
      ...base,
      overallStopLoss: "100",
      extraJson: "{not json",
      instanceIdPrefix: "TOOLONG",
    });
    expect(result.ok).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        "Additional rules is not valid JSON",
        "Instance ID prefix must be at most 6 characters",
      ]),
    );
  });

  it("round-trips a stored config through the form without losing extra keys", () => {
    const config = {
      overallStopLoss: 5000,
      overallTarget: 8000,
      maxLots: 10,
      allowedInstruments: ["NIFTY"],
      timeBasedExit: { time: "15:15" },
    };
    const form = riskConfigToForm(config, { name: "Template", description: "desc" });
    expect(form.name).toBe("Template");
    expect(form.overallStopLoss).toBe("5000");
    expect(form.allowedInstruments).toBe("NIFTY");
    expect(JSON.parse(form.extraJson)).toEqual({ timeBasedExit: { time: "15:15" } });

    const rebuilt = riskFormToConfig(form);
    expect(rebuilt.ok).toBe(true);
    expect(rebuilt.riskConfig).toEqual(config);
  });

  it("summarises only configured limits — never an invented value", () => {
    expect(describeRiskConfig({})).toBe("No limits set");
    expect(
      describeRiskConfig({
        overallStopLoss: 5000,
        overallTarget: 8000,
        maxOpenPositions: 3,
        allowedInstruments: ["NIFTY"],
      }),
    ).toBe("SL ₹5,000 · Target ₹8,000 · Max open 3 · Instruments: NIFTY");
  });
});

describe("provider settings form", () => {
  it("omits empty endpoint fields so the backend never receives path: ''", () => {
    const result = settingsFormToPayload({
      ...EMPTY_SETTINGS_FORM,
      strategiesPath: "/strategies",
      strategiesItemsPath: "data.items",
      timeoutMs: "12000",
    });
    expect(result.ok).toBe(true);
    expect(result.settings).toEqual({
      timeoutMs: 12000,
      endpoints: {
        listStrategies: { path: "/strategies", itemsPath: "data.items" },
      },
    });
  });

  it("merges advanced JSON (mappings, webhook) with endpoint fields", () => {
    const result = settingsFormToPayload({
      ...EMPTY_SETTINGS_FORM,
      testPath: "/health",
      catalogComplete: true,
      advancedJson: JSON.stringify({
        signalMapping: { externalStrategyId: "strategy.id" },
        webhook: { signatureHeader: "x-signature" },
      }),
    });
    expect(result.ok).toBe(true);
    expect(result.settings).toMatchObject({
      catalogComplete: true,
      endpoints: { test: { path: "/health" } },
      signalMapping: { externalStrategyId: "strategy.id" },
      webhook: { signatureHeader: "x-signature" },
    });
  });

  it("rejects an out-of-range timeout and malformed advanced JSON", () => {
    const timeout = settingsFormToPayload({ ...EMPTY_SETTINGS_FORM, timeoutMs: "50" });
    expect(timeout.ok).toBe(false);
    expect(timeout.errors[0]).toMatch(/Timeout must be between/);

    const json = settingsFormToPayload({ ...EMPTY_SETTINGS_FORM, advancedJson: "[1,2]" });
    expect(json.ok).toBe(false);
    expect(json.errors[0]).toMatch(/JSON object/);
  });

  it("round-trips settings into the form", () => {
    const form = settingsToForm({
      timeoutMs: 15000,
      catalogComplete: true,
      endpoints: {
        test: { path: "/health" },
        listStrategies: { path: "/strategies", itemsPath: "data.items" },
      },
      signalMapping: { instrument: "scrip" },
    });
    expect(form.testPath).toBe("/health");
    expect(form.strategiesItemsPath).toBe("data.items");
    expect(form.timeoutMs).toBe("15000");
    expect(form.catalogComplete).toBe(true);
    expect(JSON.parse(form.advancedJson)).toEqual({ signalMapping: { instrument: "scrip" } });
  });

  it("writes providerProfile only when a connector profile is selected", () => {
    expect(settingsFormToPayload({ ...EMPTY_SETTINGS_FORM }).settings).toEqual({});

    const aalap = settingsFormToPayload({ ...EMPTY_SETTINGS_FORM, providerProfile: "AALAP" });
    expect(aalap.ok).toBe(true);
    expect(aalap.settings).toEqual({ providerProfile: "AALAP" });
  });

  it("round-trips providerProfile and keeps Aalap options in advanced JSON", () => {
    const form = settingsToForm({ providerProfile: "AALAP", aalap: { pollClosedCalls: false } });
    expect(form.providerProfile).toBe("AALAP");
    expect(JSON.parse(form.advancedJson)).toEqual({ aalap: { pollClosedCalls: false } });

    const result = settingsFormToPayload(form);
    expect(result.ok).toBe(true);
    expect(result.settings?.providerProfile).toBe("AALAP");
    expect(result.settings?.aalap).toEqual({ pollClosedCalls: false });
  });
});

describe("stableStringify", () => {
  it("is insensitive to key order and drops undefined values", () => {
    expect(stableStringify({ b: 1, a: { d: 2, c: undefined } })).toBe(
      stableStringify({ a: { d: 2 }, b: 1 }),
    );
    expect(stableStringify({ a: 1 })).not.toBe(stableStringify({ a: 2 }));
  });
});

describe("external source API client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function mockFetch(body: unknown = { ok: true }, status = 200) {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    }));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("binds a mapping with a POST body", async () => {
    const fetchMock = mockFetch({ mapping: { id: "m1" } });
    await bindSourceMapping("src-1", { externalStrategyId: "IV-SPREAD", ruleTemplateId: "tpl-1" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/external-sources\/src-1\/mappings$/);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      externalStrategyId: "IV-SPREAD",
      ruleTemplateId: "tpl-1",
    });
  });

  it("filters rule templates by baseStrategyId for manual mode", async () => {
    const fetchMock = mockFetch([]);
    await listRuleTemplates({ creationMode: "MANUAL", baseStrategyId: "strategy-9" });

    const parsed = new URL(String(fetchMock.mock.calls[0][0]));
    expect(parsed.searchParams.get("creationMode")).toBe("MANUAL");
    expect(parsed.searchParams.get("baseStrategyId")).toBe("strategy-9");
  });
});

describe("execution policy in the rule template form (Sprint 30)", () => {
  const base: RiskFormValues = { ...EMPTY_RISK_FORM, name: "Policy Test", overallStopLoss: "5000" };

  it("writes executionPolicy.defaultOrderType only when selected", () => {
    const none = riskFormToConfig(base);
    expect(none.ok).toBe(true);
    expect(none.riskConfig?.executionPolicy).toBeUndefined();

    const market = riskFormToConfig({ ...base, defaultOrderType: "MARKET" });
    expect(market.ok).toBe(true);
    expect(market.riskConfig?.executionPolicy).toEqual({ defaultOrderType: "MARKET" });

    const limit = riskFormToConfig({ ...base, defaultOrderType: " limit " });
    expect(limit.ok).toBe(true);
    expect(limit.riskConfig?.executionPolicy).toEqual({ defaultOrderType: "LIMIT" });
  });

  it("rejects an unknown default order type instead of saving it silently", () => {
    const result = riskFormToConfig({ ...base, defaultOrderType: "STOP" });
    expect(result.ok).toBe(false);
    expect(result.errors).toContain("Default order type must be MARKET or LIMIT");
  });

  it("round-trips executionPolicy through the form without leaking it into extra JSON", () => {
    const config = {
      overallStopLoss: 5000,
      executionPolicy: { defaultOrderType: "MARKET" as const },
      timeBasedExit: { time: "15:15" },
    };
    const form = riskConfigToForm(config, { name: "Policy Test" });
    expect(form.defaultOrderType).toBe("MARKET");
    expect(form.extraJson).toContain("timeBasedExit");
    expect(form.extraJson).not.toContain("executionPolicy");

    const rebuilt = riskFormToConfig(form);
    expect(rebuilt.ok).toBe(true);
    expect(rebuilt.riskConfig?.executionPolicy).toEqual({ defaultOrderType: "MARKET" });
    expect(rebuilt.riskConfig?.timeBasedExit).toEqual({ time: "15:15" });
  });

  it("summarises the configured default order type without inventing one", () => {
    expect(
      describeRiskConfig({ maxLots: 10, executionPolicy: { defaultOrderType: "MARKET" } }),
    ).toBe("Max lots 10 · Default MARKET order");
    expect(describeRiskConfig({ maxLots: 10 })).toBe("Max lots 10");
    expect(describeRiskConfig({ maxLots: 10, executionPolicy: {} })).toBe("Max lots 10");
  });
});

describe("execution policy stop loss, target and transport (Sprint 32)", () => {
  const base: RiskFormValues = { ...EMPTY_RISK_FORM, name: "Policy Test", overallStopLoss: "5000" };

  it("round-trips stopLoss, target and transport in executionPolicy", () => {
    const result = riskFormToConfig({
      ...base,
      defaultOrderType: "MARKET",
      defaultStopLoss: "15",
      defaultTarget: "30",
      executionTransport: "KUBER_ALPHA",
    });
    expect(result.ok).toBe(true);
    expect(result.riskConfig?.executionPolicy).toEqual({
      defaultOrderType: "MARKET",
      stopLoss: 15,
      target: 30,
      transport: "KUBER_ALPHA",
    });

    const form = riskConfigToForm(result.riskConfig);
    expect(form.defaultStopLoss).toBe("15");
    expect(form.defaultTarget).toBe("30");
    expect(form.executionTransport).toBe("KUBER_ALPHA");
    expect(form.extraJson).not.toContain("executionPolicy");

    const rebuilt = riskFormToConfig(form);
    expect(rebuilt.riskConfig?.executionPolicy).toEqual({
      defaultOrderType: "MARKET",
      stopLoss: 15,
      target: 30,
      transport: "KUBER_ALPHA",
    });
  });

  it("validates non-positive defaults and unknown transports", () => {
    const result = riskFormToConfig({
      ...base,
      defaultStopLoss: "-1",
      defaultTarget: "abc",
      executionTransport: "NOPE",
    });
    expect(result.ok).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        "Default stop loss must be a positive number",
        "Default target must be a positive number",
        "Execution transport must be VEGA_TALKSTRATEGY or KUBER_ALPHA",
      ]),
    );
  });

  it("summarises configured defaults", () => {
    expect(
      describeRiskConfig({
        maxLots: 10,
        executionPolicy: { stopLoss: 12, target: 24, transport: "VEGA_TALKSTRATEGY" },
      }),
    ).toBe("Max lots 10 · Default SL 12 · Default target 24 · Transport VEGA_TALKSTRATEGY");
  });
});
