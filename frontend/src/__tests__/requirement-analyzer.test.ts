import { describe, it, expect } from "vitest";
import { RequirementAnalyzer } from "@/lib/strategy-compiler-engine/requirement-analyzer";
import type { CompilerRequirement } from "@/lib/strategy-compiler-engine/types";

describe("RequirementAnalyzer", () => {
  const analyzer = new RequirementAnalyzer();

  it("should parse a complete idea and fill all fields", () => {
    const result = analyzer.analyze(
      "I want to sell weekly strangles on NIFTY for income with medium risk",
      [],
    );
    expect(result.overallPercentage).toBeGreaterThan(0);
    expect(result.categoryScores.length).toBeGreaterThan(0);
    expect(result.gaps.length).toBeGreaterThan(0);
  });

  it("should identify gaps in required fields", () => {
    const result = analyzer.analyze("sell straddle on NIFTY", []);
    expect(result.gaps.length).toBeGreaterThan(0);
    const labels = result.gaps.map((g) => g.field);
    expect(labels).toContain("expiryType");
  });

  it("should merge parsed values into existing requirements", () => {
    const existing: CompilerRequirement[] = [
      { id: "1", sessionId: "s1", category: "FAMILY", field: "strategyFamily", label: "Strategy Family", value: "SHORT_STRADDLE", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "2", sessionId: "s1", category: "MARKET", field: "underlying", label: "Underlying", status: "PENDING", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "3", sessionId: "s1", category: "EXPIRY", field: "expiryType", label: "Expiry Type", status: "PENDING", questionsAsked: [], createdAt: new Date().toISOString() },
    ];
    const result = analyzer.analyze("I want weekly options on BANKNIFTY", existing);
    const underlying = result.requirements.find((r) => r.field === "underlying");
    expect(underlying?.value).toBe("BANKNIFTY");
    const expiry = result.requirements.find((r) => r.field === "expiryType");
    expect(expiry?.value).toBe("WEEKLY");
  });

  it("should compute category scores correctly", () => {
    const result = analyzer.analyze("bullish iron condor on NIFTY monthly high risk", []);
    const familyScore = result.categoryScores.find((c) => c.category === "FAMILY");
    expect(familyScore).toBeDefined();
    expect(familyScore!.score).toBeGreaterThan(0);
  });

  it("should return 100% when all required fields are collected", () => {
    const existing: CompilerRequirement[] = [
      { id: "1", sessionId: "s1", category: "MARKET", field: "underlying", label: "Underlying", value: "NIFTY", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "2", sessionId: "s1", category: "MARKET", field: "indices", label: "Indices", value: "NIFTY", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "3", sessionId: "s1", category: "EXPIRY", field: "expiryType", label: "Expiry Type", value: "WEEKLY", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "4", sessionId: "s1", category: "EXPIRY", field: "dteRange", label: "DTE Range", value: "0-7", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "5", sessionId: "s1", category: "FAMILY", field: "strategyFamily", label: "Strategy Family", value: "SHORT_STRADDLE", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "6", sessionId: "s1", category: "FAMILY", field: "direction", label: "Direction", value: "NEUTRAL", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "7", sessionId: "s1", category: "FAMILY", field: "riskProfile", label: "Risk Profile", value: "MEDIUM", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "8", sessionId: "s1", category: "FAMILY", field: "objective", label: "Objective", value: "INCOME", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "9", sessionId: "s1", category: "ENTRY", field: "entryTriggers", label: "Entry Triggers", value: "RSI < 30", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "10", sessionId: "s1", category: "ENTRY", field: "entryTime", label: "Entry Time", value: "09:30", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "11", sessionId: "s1", category: "EXIT", field: "exitType", label: "Exit Type", value: "TARGET_POINTS", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "12", sessionId: "s1", category: "EXIT", field: "exitTarget", label: "Exit Target", value: "50", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "13", sessionId: "s1", category: "RISK", field: "stopLossType", label: "Stop Loss", value: "PERCENTAGE", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "14", sessionId: "s1", category: "RISK", field: "maxLoss", label: "Max Loss", value: "10000", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "15", sessionId: "s1", category: "RISK", field: "positionSizing", label: "Position Sizing", value: "LOTS", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "16", sessionId: "s1", category: "ADJUSTMENT", field: "adjustmentFrequency", label: "Frequency", value: "DAILY", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "17", sessionId: "s1", category: "ADJUSTMENT", field: "adjustmentTriggers", label: "Triggers", value: "DELTA > 0.25", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "18", sessionId: "s1", category: "PORTFOLIO", field: "maxPortfolioRisk", label: "Max Portfolio Risk", value: "50000", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "19", sessionId: "s1", category: "PORTFOLIO", field: "circuitBreaker", label: "Circuit Breaker", value: "10", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
    ];
    const result = analyzer.analyze("", existing);
    expect(result.overallPercentage).toBe(100);
    expect(result.gaps.length).toBe(0);
    expect(result.nextQuestion).toContain("Ready");
  });

  it("should generate next question from highest-priority gap", () => {
    const existing: CompilerRequirement[] = [
      { id: "1", sessionId: "s1", category: "FAMILY", field: "strategyFamily", label: "Strategy Family", value: "SHORT_STRADDLE", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
    ];
    const result = analyzer.analyze("", existing);
    expect(result.nextQuestion.length).toBeGreaterThan(10);
    expect(result.gaps.length).toBeGreaterThan(0);
  });
});
