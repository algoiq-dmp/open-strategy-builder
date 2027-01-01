import { describe, it, expect } from "vitest";
import { validateStep, validateAllSteps } from "@/lib/validation";
import type { Strategy } from "@/types";

function makeStrategy(overrides?: Partial<Strategy>): Strategy {
  return {
    id: "test",
    info: { name: "Test", description: "Desc", family: "SHORT_STRADDLE", version: "1.0", owner: "", tags: [], riskProfile: "MEDIUM", objective: "Theta", notes: "" },
    market: { indices: [], stocks: [], expiry: [], tradingHours: { start: "09:15", end: "15:30" }, customSessions: [] },
    eligibility: [],
    legs: [{ id: "l1", legNumber: 1, action: "SELL", side: "CE", strikeMethod: "ATM", strikeDistance: 0, expiry: "WEEKLY", quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, independentStop: false, independentExit: false, enabled: true }],
    entryRules: { groups: [], maxRules: 50 },
    strike: { type: "ATM", offset: 0, dynamicRecalculation: false, target: "ENTIRE_PORTFOLIO", targetLegIds: [], parameters: {} },
    hedge: { type: "NONE", distance: 0, premium: 0, lots: 0, replacement: false, rehedgeRules: [], target: "ENTIRE_PORTFOLIO", targetLegIds: [], parameters: {} },
    position: { unit: "LOTS", value: 1, minLots: 1, maxLots: 100, multiplier: 1, confidenceMultiplier: false, maxPosition: 0 },
    adjustments: [],
    stopLoss: { type: "COMBINED_PREMIUM", enabled: false, value: 0, initialStop: 0, trailingStop: 0, timeBasedStop: 0, adaptiveStop: false, conditionalStop: { id: "c", operator: "AND", rules: [], enabled: true, priority: 1 }, emergencyStop: 0, parameters: {} },
    exit: { type: "TARGET_POINTS", enabled: false, value: 0, percentage: 100, trailingActivation: 0, trailDistance: 0, partialExit: [], timeExit: 0, target: "ENTIRE_PORTFOLIO", targetLegIds: [], parameters: {} },
    portfolio: { maxMargin: 100000, maxCapital: 100000, maxDelta: 0, maxGamma: 0, maxVega: 0, maxTheta: 0, maxTrades: 0, maxPositions: 0, maxCorrelation: 0, circuitBreaker: 0, strategyDisableRules: { id: "d", operator: "AND", rules: [], enabled: true, priority: 1 } },
    journal: { captureLegDetails: true, captureMarketSnapshot: true, captureGreeks: true, capturePremium: true, captureStrikes: true, captureEntry: true, captureAdjustments: true, captureExit: true, capturePnL: true, captureExecutionCost: true, captureSlippage: true, captureMargin: true, enableAINotes: true, enableOperatorNotes: true, enableLessonsLearned: true, autoJournalAdjustments: true, autoJournalLegEvents: true, customFields: [] },
    legRelationship: { type: "INDEPENDENT", enabled: false, targetLegIds: [], parameters: {} },
    widthConfig: { type: "FIXED", value: 0, enabled: false },
    status: "DRAFT",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    version: 1,
    tags: [],
    ...overrides,
  };
}

describe("validateStep", () => {
  it("passes step 1 with valid strategy info", () => {
    const result = validateStep(1, makeStrategy());
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("rejects step 1 with missing fields", () => {
    const result = validateStep(1, makeStrategy({
      info: { name: "", description: "", family: "" as any, version: "", owner: "", tags: [], riskProfile: "" as any, objective: "", notes: "" },
    }));
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThanOrEqual(4);
  });

  it("passes step 2 with legs", () => {
    const result = validateStep(2, makeStrategy());
    expect(result.valid).toBe(true);
  });

  it("rejects step 2 with no legs", () => {
    const result = validateStep(2, makeStrategy({ legs: [] }));
    expect(result.valid).toBe(false);
    expect(result.errors).toContain("Add at least one leg");
  });

  it("validates market selection and eligibility rules on step 1 (Phase 1)", () => {
    const ok = makeStrategy({
      market: {
        indices: ["NIFTY", "BANKNIFTY"],
        stocks: ["RELIANCE"],
        expiry: ["WEEKLY", "MONTHLY"],
        tradingHours: { start: "09:15", end: "15:30" },
        customSessions: [{ name: "Opening range", start: "09:15", end: "09:45" }],
      },
      eligibility: [{
        id: "e1", condition: "TRENDING", enabled: true, mandatory: true,
        priority: 1, confidence: 75, parameters: { minAdx: 20 },
      }],
    });
    expect(validateStep(1, ok).valid).toBe(true);

    const badMarket = makeStrategy({
      market: {
        indices: ["NIFTY", "BADINDEX" as any],
        stocks: ["  "],
        expiry: ["YEARLY" as any],
        tradingHours: { start: "15:30", end: "09:15" },
        customSessions: [{ name: "", start: "10:00", end: "09:00" }],
      },
      eligibility: [{
        id: "e1", condition: "NOT_A_CONDITION" as any, enabled: true, mandatory: false,
        priority: 0, confidence: 150, parameters: [] as any,
      }],
    });
    const bad = validateStep(1, badMarket);
    expect(bad.valid).toBe(false);
    expect(bad.errors.join(" ")).toMatch(/Unsupported market index/);
    expect(bad.errors.join(" ")).toMatch(/Stock symbol 1/);
    expect(bad.errors.join(" ")).toMatch(/Unsupported expiry/);
    expect(bad.errors.join(" ")).toMatch(/Trading start time must be before end time/);
    expect(bad.errors.join(" ")).toMatch(/name is required/);
    expect(bad.errors.join(" ")).toMatch(/unsupported condition/);
    expect(bad.errors.join(" ")).toMatch(/priority must be a positive integer/);
    expect(bad.errors.join(" ")).toMatch(/confidence must be between 0 and 100/);
    expect(bad.errors.join(" ")).toMatch(/parameters must be a JSON object/);
  });

  it("rejects empty entry-rule groups on step 3", () => {
    const result = validateStep(3, makeStrategy({
      entryRules: { groups: [{ id: "g1", operator: "AND", rules: [], enabled: true, priority: 1 }], maxRules: 50 } as any,
    }));
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toMatch(/empty/);
  });

  it("rejects adjustments without type/action on step 6", () => {
    const result = validateStep(6, makeStrategy({
      adjustments: [{ id: "a1", type: "", action: "" } as any],
    }));
    expect(result.valid).toBe(false);
  });

  it("requires position size and max margin on step 7", () => {
    const result = validateStep(7, makeStrategy({
      position: { ...makeStrategy().position, value: 0 },
      portfolio: { ...makeStrategy().portfolio, maxMargin: 0 },
    }));
    expect(result.valid).toBe(false);
    expect(result.errors).toContain("Enter a position size");
    expect(result.errors).toContain("Enter a maximum margin");
  });

  it("validates strategy-specific riskPolicy on step 7 (D-U11)", () => {
    const base = makeStrategy();
    const validPolicy = {
      version: "1.0" as const,
      stopLoss: {
        enabled: true,
        maxLossAmount: 20000,
        maxLossPercent: 15,
        pnlThreshold: -20000,
        triggerConditions: null,
        priority: "FINAL" as const,
        exitAllPositions: true as const,
        requireExitConfirmation: true,
        exitConfirmationTimeoutSeconds: 30,
        exitFailurePolicy: "RETRY_RECONCILE" as const,
        safeExitPolicy: "CANCEL_PENDING_ADJUSTMENT_ORDERS" as const,
      },
      adjustment: {
        enabled: true,
        permittedAdjustmentTypes: ["TIGHTEN_STOP"],
        activationConditions: null,
        prohibitedConditions: null,
        adjustmentLossThreshold: 10000,
        permittedLossRange: { minLoss: 0, maxLoss: 10000 },
        maxAdjustmentCount: 3,
        deltaAdjustmentThreshold: 0.5,
        maxDeltaExposure: 1.5,
        maxExposureAfterAdjustment: { maxDeltaExposure: 1.2, maxNotional: 500000 },
        postAdjustmentRiskValidation: true,
      },
    };
    expect(validateStep(7, makeStrategy({ riskPolicy: validPolicy })).valid).toBe(true);

    const broken = validateStep(7, makeStrategy({
      riskPolicy: {
        ...validPolicy,
        stopLoss: { ...validPolicy.stopLoss, enabled: true, maxLossAmount: 0, maxLossPercent: 0, pnlThreshold: 0, exitAllPositions: false as any },
        adjustment: {
          ...validPolicy.adjustment,
          enabled: true,
          permittedAdjustmentTypes: [],
          maxAdjustmentCount: 0,
          adjustmentLossThreshold: -1,
          permittedLossRange: { minLoss: 500, maxLoss: 100 },
        },
      },
    }));
    expect(broken.valid).toBe(false);
    expect(broken.errors.join(" ")).toMatch(/Final strategy stop loss is enabled but has no trigger/);
    expect(broken.errors.join(" ")).toMatch(/must exit all positions/);
    expect(broken.errors.join(" ")).toMatch(/at least one permitted adjustment type/);
    expect(broken.errors.join(" ")).toMatch(/max adjustment count of at least 1/);
    expect(broken.errors.join(" ")).toMatch(/Adjustment loss threshold cannot be negative/);
    expect(broken.errors.join(" ")).toMatch(/min cannot exceed max/);
  });

  it("requires an exit method on step 8", () => {
    const strategy = makeStrategy();
    strategy.exit.type = "" as any;
    const result = validateStep(8, strategy);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain("Select an exit method");
  });

  it("rejects step 2 with incomplete legs", () => {
    const result = validateStep(2, makeStrategy({
      legs: [{ id: "bad", legNumber: 1, action: "" as any, side: "" as any, strikeMethod: "" as any, strikeDistance: 0, expiry: "" as any, quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, independentStop: false, independentExit: false, enabled: true }],
    }));
    expect(result.valid).toBe(false);
  });

  it("passes step 4 with strike type set", () => {
    const result = validateStep(4, makeStrategy({ strike: { type: "OTM", offset: 2, dynamicRecalculation: false, target: "ENTIRE_PORTFOLIO", targetLegIds: [], parameters: {} } }));
    expect(result.valid).toBe(true);
  });

  it("rejects step 4 without strike type", () => {
    const result = validateStep(4, makeStrategy({ strike: { type: "" as any, offset: 0, dynamicRecalculation: false, target: "ENTIRE_PORTFOLIO", targetLegIds: [], parameters: {} } }));
    expect(result.valid).toBe(false);
  });

  it("passes step 5 with hedge type set", () => {
    const result = validateStep(5, makeStrategy({ hedge: { type: "WING", distance: 500, premium: 0, lots: 0, replacement: false, rehedgeRules: [], target: "ENTIRE_PORTFOLIO", targetLegIds: [], parameters: {} } }));
    expect(result.valid).toBe(true);
  });

  it("rejects step 5 without hedge type", () => {
    const result = validateStep(5, makeStrategy({ hedge: { type: "" as any, distance: 0, premium: 0, lots: 0, replacement: false, rehedgeRules: [], target: "ENTIRE_PORTFOLIO", targetLegIds: [], parameters: {} } }));
    expect(result.valid).toBe(false);
  });

  it("passes steps 6-10 without validation", () => {
    for (let step = 6; step <= 10; step++) {
      expect(validateStep(step, makeStrategy()).valid).toBe(true);
    }
  });

  it("rejects entry rules with unknown fields, operators or malformed values (BUG-06/BUG-15)", () => {
    const base = makeStrategy();
    const withRule = (node: any) => makeStrategy({
      entryRules: { groups: [{ id: "g", operator: "AND", rules: [node], enabled: true, priority: 1 }], maxRules: 50 } as any,
    });

    const badField = validateStep(3, withRule({ id: "r", category: "INDICATOR", field: "supertrend", operator: ">", value: 1, label: "bad" }));
    expect(badField.valid).toBe(false);
    expect(badField.errors.join(" ")).toMatch(/not valid for category/);

    const badOp = validateStep(3, withRule({ id: "r", category: "PRICE", field: "open", operator: "CROSSES_ABOVE", value: 100, label: "bad" }));
    expect(badOp.valid).toBe(false);
    expect(badOp.errors.join(" ")).toMatch(/not supported/);

    const badBetween = validateStep(3, withRule({ id: "r", category: "TIME", field: "time", operator: "BETWEEN", value: "09:30-14:00", label: "bad" }));
    expect(badBetween.valid).toBe(false);
    expect(badBetween.errors.join(" ")).toMatch(/from\|to/);

    const reversedBetween = validateStep(3, withRule({ id: "r", category: "TIME", field: "time", operator: "BETWEEN", value: "14:00|09:30", label: "bad" }));
    expect(reversedBetween.valid).toBe(false);
    expect(reversedBetween.errors.join(" ")).toMatch(/lower bound/);

    const badTime = validateStep(3, withRule({ id: "r", category: "TIME", field: "time", operator: ">=", value: "9:30", label: "bad" }));
    expect(badTime.valid).toBe(false);
    expect(badTime.errors.join(" ")).toMatch(/HH:MM/);

    const badDay = validateStep(3, withRule({ id: "r", category: "TIME", field: "day_of_week", operator: "==", value: 9, label: "bad" }));
    expect(badDay.valid).toBe(false);

    const badValue = validateStep(3, withRule({ id: "r", category: "INDICATOR", field: "rsi", operator: ">=", value: "fifty", label: "bad" }));
    expect(badValue.valid).toBe(false);

    const good = validateStep(3, withRule({ id: "r", category: "TIME", field: "time", operator: "BETWEEN", value: "09:30|14:00", label: "ok" }));
    expect(good.valid).toBe(true);
    const ref = validateStep(3, withRule({ id: "r", category: "PRICE", field: "close", operator: "<", value: "open", label: "ok" }));
    expect(ref.valid).toBe(true);
    expect(base.id).toBe("test");
  });

  it("removes unsupported PROBABILITY/AI entry categories from schema/validator (BUG-10 / Phase 5)", () => {
    const withRule = (category: string) => makeStrategy({
      entryRules: {
        groups: [{
          id: "g", operator: "AND", enabled: true, priority: 1,
          rules: [{ id: "r", category: category as any, field: "probability", operator: ">", value: 50, label: "legacy" }],
        }],
        maxRules: 50,
      } as any,
    });
    for (const category of ["PROBABILITY", "AI"]) {
      const res = validateStep(3, withRule(category));
      expect(res.valid, category).toBe(false);
      expect(res.errors.join(" ")).toContain(`unsupported rule category '${category}'`);
      expect(res.errors.join(" ")).toMatch(/supported: PRICE, TIME, PREMIUM, GREEKS, INDICATOR, VOLATILITY/);
    }

    const supportedExamples = [
      { category: "PRICE", field: "price", operator: ">", value: 100 },
      { category: "TIME", field: "time", operator: ">=", value: "09:15" },
      { category: "PREMIUM", field: "option_premium", operator: ">", value: 50 },
      { category: "GREEKS", field: "delta", operator: ">", value: 0.3 },
      { category: "INDICATOR", field: "rsi", operator: ">", value: 50 },
      { category: "VOLATILITY", field: "iv", operator: ">", value: 15 },
    ];
    for (const rule of supportedExamples) {
      const res = validateStep(3, makeStrategy({
        entryRules: {
          groups: [{ id: "g", operator: "AND", enabled: true, priority: 1, rules: [{ id: "r", label: "ok", ...rule }] }],
          maxRules: 50,
        } as any,
      }));
      expect(res.valid, rule.category).toBe(true);
    }
  });

  it("validates per-leg advanced strike/stop/exit fields on step 2 (Phase 2)", () => {
    const base = makeStrategy();
    const valid = makeStrategy({
      legs: [{
        ...base.legs[0],
        strikeMethod: "DELTA",
        delta: 0.55, premium: 150, probability: 60, fixedPrice: 24800, targetCredit: 25,
        stopType: "ATR", stopValue: 20, emergencyStop: 40, trailingStop: 10,
        exitType: "TARGET_PERCENT", exitValue: 35, exitPercentage: 35, timeExit: 30,
      }],
    });
    expect(validateStep(2, valid).valid).toBe(true);

    const bad = makeStrategy({
      legs: [{
        ...base.legs[0],
        delta: 1.5, premium: -10, probability: 150, fixedPrice: -1, targetCredit: -2,
        stopType: "BOGUS" as any, stopValue: -5, emergencyStop: -1, trailingStop: -1,
        exitType: "BOGUS" as any, exitValue: -1, exitPercentage: 150, timeExit: -5,
      }],
    });
    const result = validateStep(2, bad);
    expect(result.valid).toBe(false);
    const msg = result.errors.join(" ");
    expect(msg).toMatch(/delta must be between -1 and 1/);
    expect(msg).toMatch(/premium cannot be negative/);
    expect(msg).toMatch(/probability must be between 0 and 100/);
    expect(msg).toMatch(/fixed price cannot be negative/);
    expect(msg).toMatch(/target credit cannot be negative/);
    expect(msg).toMatch(/unsupported stop type/);
    expect(msg).toMatch(/stop value cannot be negative/);
    expect(msg).toMatch(/emergency stop cannot be negative/);
    expect(msg).toMatch(/trailing stop cannot be negative/);
    expect(msg).toMatch(/unsupported exit type/);
    expect(msg).toMatch(/exit value cannot be negative/);
    expect(msg).toMatch(/exit percentage must be between 0 and 100/);
    expect(msg).toMatch(/time exit cannot be negative/);
  });

  it("enforces maxRules and rejects empty subgroups", () => {
    const over = makeStrategy({
      entryRules: {
        groups: [{
          id: "g", operator: "AND", enabled: true, priority: 1,
          rules: Array.from({ length: 3 }, (_, i) => ({ id: `r${i}`, category: "PRICE", field: "price", operator: ">", value: 100 + i, label: "r" })),
        }],
        maxRules: 2,
      } as any,
    });
    const overResult = validateStep(3, over);
    expect(overResult.valid).toBe(false);
    expect(overResult.errors.join(" ")).toMatch(/maxRules/);

    const emptySub = makeStrategy({
      entryRules: { groups: [{ id: "g", operator: "AND", rules: [{ id: "sub", operator: "OR", rules: [], enabled: true, priority: 1 }], enabled: true, priority: 1 }], maxRules: 50 } as any,
    });
    expect(validateStep(3, emptySub).valid).toBe(false);
  });

  it("rejects invalid leg fields and risk/exit consistency", () => {
    const badLeg = makeStrategy({
      legs: [{ ...makeStrategy().legs[0], quantity: 0, lotRatio: 0, action: "HOLD" as any }],
    });
    const legResult = validateStep(2, badLeg);
    expect(legResult.valid).toBe(false);
    expect(legResult.errors.join(" ")).toMatch(/quantity/);

    const badRisk = makeStrategy({
      stopLoss: { ...makeStrategy().stopLoss, enabled: true, value: 0 },
      position: { ...makeStrategy().position, minLots: 10, maxLots: 2 },
      portfolio: { ...makeStrategy().portfolio, circuitBreaker: 150 },
    });
    const riskResult = validateStep(7, badRisk);
    expect(riskResult.valid).toBe(false);
    expect(riskResult.errors.join(" ")).toMatch(/stop loss needs a value/);
    expect(riskResult.errors.join(" ")).toMatch(/Min lots/);
    expect(riskResult.errors.join(" ")).toMatch(/Circuit breaker/);

    const badExit = makeStrategy({
      exit: { ...makeStrategy().exit, enabled: true, percentage: 150, partialExit: [{ percentage: 0, target: -10 }] },
    });
    const exitResult = validateStep(8, badExit);
    expect(exitResult.valid).toBe(false);
    expect(exitResult.errors.join(" ")).toMatch(/Exit percentage/);
    expect(exitResult.errors.join(" ")).toMatch(/Partial exit/);
  });

  it("validates strike/hedge/risk/journal extras on steps 4,5,7,9 (Phase 4)", () => {
    const base = makeStrategy();
    const rule = { id: "r1", category: "GREEKS" as const, field: "delta", operator: ">", value: 0.3, label: "delta" };
    const group = { id: "g1", operator: "AND" as const, rules: [rule], enabled: true, priority: 1 };
    const ok = makeStrategy({
      strike: { ...base.strike, type: "FIXED_PRICE", expectedMove: true, parameters: { strikeWindow: 1, fixedPrice: 24800 } },
      hedge: { ...base.hedge, type: "WING", distance: 1, premium: 50, lots: 1, parameters: { width: 100 }, rehedgeRules: [group] },
      position: { ...base.position, multiplier: 1.5, maxPosition: 5 },
      portfolio: { ...base.portfolio, maxCapital: 100000, maxPositions: 2, strategyDisableRules: { id: "d", operator: "AND", rules: [], enabled: true, priority: 1 } },
      stopLoss: { ...base.stopLoss, parameters: { atrPeriod: 14 }, conditionalStop: group },
      journal: { ...base.journal, captureLegDetails: true, autoJournalLegEvents: true, customFields: [{ name: "IV", type: "number", required: true }] },
    });
    for (const step of [4, 5, 7, 9]) {
      expect(validateStep(step, ok).errors, `step ${step}`).toEqual([]);
    }

    const badStrike = makeStrategy({
      strike: { ...base.strike, type: "BOGUS" as any, parameters: [] as any },
    });
    const s4 = validateStep(4, badStrike);
    expect(s4.valid).toBe(false);
    expect(s4.errors.join(" ")).toMatch(/Unsupported strike selection method/);
    expect(s4.errors.join(" ")).toMatch(/Strike parameters must be a JSON object/);

    const badHedge = makeStrategy({
      hedge: { ...base.hedge, type: "BOGUS" as any, distance: -1, parameters: [] as any, rehedgeRules: "nope" as any },
    });
    const s5 = validateStep(5, badHedge);
    expect(s5.valid).toBe(false);
    expect(s5.errors.join(" ")).toMatch(/Unsupported hedge type/);
    expect(s5.errors.join(" ")).toMatch(/Hedge parameters must be a JSON object/);
    expect(s5.errors.join(" ")).toMatch(/Re-hedge rules must be an array/);
    expect(s5.errors.join(" ")).toMatch(/Hedge distance, premium and lots cannot be negative/);

    const badRisk = makeStrategy({
      position: { ...base.position, multiplier: -1, maxPosition: -1 },
      stopLoss: { ...base.stopLoss, parameters: [] as any, conditionalStop: [] as any },
      portfolio: { ...base.portfolio, maxPositions: 1.5, strategyDisableRules: [] as any },
    });
    const s7 = validateStep(7, badRisk);
    expect(s7.valid).toBe(false);
    const m7 = s7.errors.join(" ");
    expect(m7).toMatch(/Quantity multiplier cannot be negative/);
    expect(m7).toMatch(/Hard max position cannot be negative/);
    expect(m7).toMatch(/Stop-loss parameters must be a JSON object/);
    expect(m7).toMatch(/Conditional stop rules must be a rule group object/);
    expect(m7).toMatch(/Max positions must be a non-negative integer/);
    expect(m7).toMatch(/Strategy disable rules must be a rule group object/);

    const badJournal = makeStrategy({
      journal: {
        ...base.journal,
        captureLegDetails: "yes" as any,
        autoJournalLegEvents: "no" as any,
        customFields: [
          { name: "", type: "number", required: "yes" as any },
          { name: "Bad", type: "bogus", required: false },
        ] as any,
      },
    });
    const s9 = validateStep(9, badJournal);
    expect(s9.valid).toBe(false);
    const m9 = s9.errors.join(" ");
    expect(m9).toMatch(/Journal captureLegDetails must be a boolean/);
    expect(m9).toMatch(/Journal autoJournalLegEvents must be a boolean/);
    expect(m9).toMatch(/name is required/);
    expect(m9).toMatch(/required must be a boolean/);
    expect(m9).toMatch(/unsupported type/);
  });

  it("validates adjustment trigger rules when present", () => {
    const badAdj = makeStrategy({
      adjustments: [{
        id: "a1", name: "Bad", type: "PRICE", action: "SHIFT_ATM", enabled: true,
        trigger: { id: "t", operator: "AND", rules: [{ id: "r", category: "PRICE", field: "price", operator: ">=", value: "abc", label: "bad" }], enabled: true, priority: 1 },
        conditions: { id: "t", operator: "AND", rules: [], enabled: true, priority: 1 },
        actionParameters: {}, priority: 1, maxExecutions: 2, coolingPeriod: 10, dependencies: [], executionOrder: 1, description: "", target: "ENTIRE_PORTFOLIO", targetLegIds: [],
      } as any],
    });
    const result = validateStep(6, badAdj);
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/Adjustment 1 trigger/);

    const badParams = makeStrategy({
      adjustments: [{
        id: "a1", name: "Bad params", type: "PRICE", action: "SHIFT_ATM", enabled: true,
        trigger: { id: "t", operator: "AND", rules: [], enabled: true, priority: 1 },
        conditions: { id: "t", operator: "AND", rules: [], enabled: true, priority: 1 },
        actionParameters: ["not", "an", "object"] as any, priority: 1, maxExecutions: 1, coolingPeriod: 5,
        dependencies: ["a1", 5] as any, executionOrder: 1, description: "", target: "ENTIRE_PORTFOLIO", targetLegIds: [],
      } as any],
    });
    const paramsResult = validateStep(6, badParams);
    expect(paramsResult.valid).toBe(false);
    expect(paramsResult.errors.join(" ")).toMatch(/actionParameters must be a JSON object/);
    expect(paramsResult.errors.join(" ")).toMatch(/dependencies must be an array of adjustment ids/);
  });

  it("audit fixes: validates leg ids/references, disabled rule groups, rule depth, and stop/exit/adjustment enums", () => {
    const base = makeStrategy();

    // Duplicate leg ids and dangling cross-leg references are rejected.
    const duplicateLegs = makeStrategy({
      legs: [
        { ...base.legs[0], id: "same" },
        { ...base.legs[0], id: "same", legNumber: 2 },
      ],
    });
    expect(validateStep(2, duplicateLegs).errors.join(" ")).toMatch(/Duplicate leg id/);

    const danglingRefs = makeStrategy({
      strike: { ...base.strike, target: "SELECTED_LEGS", targetLegIds: ["missing-leg"] },
      hedge: { ...base.hedge, targetLegIds: ["missing-leg"] },
      exit: { ...base.exit, targetLegIds: ["missing-leg"] },
      legRelationship: { ...base.legRelationship, type: "MIRROR", primaryLegId: "missing-leg", targetLegIds: ["missing-leg"] },
      widthConfig: { ...base.widthConfig, type: "FIXED", referenceLegId: "missing-leg" },
    });
    expect(validateStep(2, danglingRefs).errors.join(" ")).toMatch(/Strike targeting references unknown leg id/);
    expect(validateStep(4, danglingRefs).errors.join(" ")).toMatch(/Strike targeting references unknown leg id/);
    expect(validateStep(5, danglingRefs).errors.join(" ")).toMatch(/Hedge targeting references unknown leg id/);
    expect(validateStep(8, danglingRefs).errors.join(" ")).toMatch(/Exit targeting references unknown leg id/);
    expect(validateStep(2, danglingRefs).errors.join(" ")).toMatch(/primaryLegId/);
    expect(validateStep(2, danglingRefs).errors.join(" ")).toMatch(/referenceLegId/);

    // Negative/non-finite strike distance is rejected.
    const badDistance = makeStrategy({
      legs: [{ ...base.legs[0], strikeDistance: -1 }],
    });
    expect(validateStep(2, badDistance).errors.join(" ")).toMatch(/strike distance must be a non-negative/);

    // A disabled empty rule group is ignored by the evaluator and must not block save.
    const disabledEmptyGroup = makeStrategy({
      entryRules: {
        groups: [{ id: "g1", operator: "AND", rules: [], enabled: false, priority: 1 }],
        maxRules: 50,
      } as any,
    });
    expect(validateStep(3, disabledEmptyGroup).valid).toBe(true);

    // Rule nesting beyond 10 levels is rejected defensively.
    let nested: any = { id: "leaf", category: "PRICE", field: "price", operator: ">", value: 100, label: "leaf" };
    for (let i = 0; i < 12; i++) {
      nested = { id: `g${i}`, operator: "AND", enabled: true, priority: 1, rules: [nested] };
    }
    const deep = makeStrategy({ entryRules: { groups: [nested], maxRules: 50 } as any });
    expect(validateStep(3, deep).errors.join(" ")).toMatch(/maximum depth/);

    // Adjustment type, stop-loss type and exit type enums are enforced.
    const badAdjustmentType = makeStrategy({
      adjustments: [{
        id: "a1", name: "Bad", type: "BOGUS" as any, action: "SHIFT_ATM", enabled: true,
        trigger: { id: "t", operator: "AND", rules: [], enabled: true, priority: 1 },
        conditions: { id: "t", operator: "AND", rules: [], enabled: true, priority: 1 },
        actionParameters: {}, priority: 1, maxExecutions: 1, coolingPeriod: 1, dependencies: [],
        executionOrder: 1, description: "", target: "ENTIRE_PORTFOLIO", targetLegIds: [],
      } as any],
    });
    expect(validateStep(6, badAdjustmentType).errors.join(" ")).toMatch(/unsupported type 'BOGUS'/);

    const emaStop = makeStrategy({
      stopLoss: { ...base.stopLoss, type: "EMA", enabled: false },
    });
    expect(validateStep(7, emaStop).valid).toBe(true);
    const badStop = makeStrategy({
      stopLoss: { ...base.stopLoss, type: "EMA", initialStop: -5 },
    });
    expect(validateStep(7, badStop).errors.join(" ")).toMatch(/Stop-loss values cannot be negative/);
    const bogusStop = makeStrategy({
      stopLoss: { ...base.stopLoss, type: "BOGUS" as any },
    });
    expect(validateStep(7, bogusStop).errors.join(" ")).toMatch(/Unsupported stop-loss type/);

    const thetaExit = makeStrategy({
      exit: { ...base.exit, type: "THETA_CAPTURE" },
    });
    expect(validateStep(8, thetaExit).valid).toBe(true);
    const bogusExit = makeStrategy({
      exit: { ...base.exit, type: "BOGUS" as any },
    });
    expect(validateStep(8, bogusExit).errors.join(" ")).toMatch(/Unsupported exit type/);
  });

  it("validateAllSteps (P2-02) aggregates every invalid step with step labels and firstInvalidStep", () => {
    const base = makeStrategy();
    const all = validateAllSteps(base);
    // The fixture is a complete valid strategy across all 10 steps.
    expect(all.valid).toBe(true);
    expect(all.errors).toEqual([]);
    expect(all.firstInvalidStep).toBeNull();

    const incomplete = makeStrategy({
      info: { ...base.info, name: "", description: "" },
      legs: [],
    });
    const invalid = validateAllSteps(incomplete);
    expect(invalid.valid).toBe(false);
    expect(invalid.firstInvalidStep).toBe(1);
    expect(invalid.errorsByStep.map((s) => s.step)).toEqual([1, 2]);
    expect(invalid.errors.some((e) => e.startsWith("Step 1 (Family & Market):"))).toBe(true);
    expect(invalid.errors.some((e) => e.startsWith("Step 2 (Legs): Add at least one leg"))).toBe(true);
    // Step 1 reports name+description missing
    expect(invalid.errorsByStep[0].errors.join(" ")).toMatch(/strategy name/i);
    expect(invalid.errorsByStep[0].errors.join(" ")).toMatch(/strategy description/i);
  });
});
