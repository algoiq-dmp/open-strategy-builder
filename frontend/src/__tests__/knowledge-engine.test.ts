import { describe, it, expect } from "vitest";
import { KnowledgeEngine } from "@/lib/strategy-compiler-engine/knowledge-engine";
import type { KnowledgeEntry, CompilerRequirement } from "@/lib/strategy-compiler-engine/types";

const sampleEntries: KnowledgeEntry[] = [
  { id: "1", title: "Short Straddle Strategy", category: "STRATEGY", content: "Sell ATM CE and PE for premium collection in low IV environments. Best for range-bound markets.", tags: ["short", "straddle", "premium", "theta"], source: "COMPILER", createdAt: "2024-01-01", updatedAt: "2024-01-01" },
  { id: "2", title: "Iron Condor Setup", category: "STRATEGY", content: "Four-leg strategy with defined risk. Sell OTM put spread and OTM call spread simultaneously.", tags: ["iron", "condor", "defined-risk"], source: "MANUAL", createdAt: "2024-01-01", updatedAt: "2024-01-01" },
  { id: "3", title: "IV Crush Pattern", category: "PATTERN", content: "Post-earnings IV crush can benefit short premium strategies significantly.", tags: ["iv", "crush", "earnings", "volatility"], source: "COMPILER", createdAt: "2024-01-01", updatedAt: "2024-01-01" },
  { id: "4", title: "Position Sizing Rule", category: "RULE", content: "Never risk more than 2% of portfolio on a single position. Use Kelly Criterion for optimal sizing.", tags: ["risk", "sizing", "kelly"], source: "MANUAL", createdAt: "2024-01-01", updatedAt: "2024-01-01" },
  { id: "5", title: "Weeklys vs Monthlys", category: "LESSON", content: "Weekly options have faster theta decay but higher gamma risk near expiry.", tags: ["weekly", "monthly", "theta", "gamma", "expiry"], source: "COMPILER", createdAt: "2024-01-01", updatedAt: "2024-01-01" },
  { id: "6", title: "Adjustment Template", category: "TEMPLATE", content: "When short straddle delta exceeds 0.25, add a hedge leg or roll the untested side.", tags: ["adjustment", "hedge", "delta", "straddle"], source: "MANUAL", createdAt: "2024-01-01", updatedAt: "2024-01-01" },
  { id: "7", title: "Architecture: Multi-Leg Management", category: "ARCHITECTURE", content: "Multi-leg strategies require systematic monitoring of greeks correlation and margin utilization.", tags: ["architecture", "multi-leg", "greeks", "margin"], source: "COMPILER", createdAt: "2024-01-01", updatedAt: "2024-01-01" },
  { id: "8", title: "Common Straddle Mistakes", category: "MISTAKE", content: "Holding short straddles through high-impact events without adjusting is a common cause of large losses.", tags: ["mistake", "straddle", "events", "loss"], source: "MANUAL", createdAt: "2024-01-01", updatedAt: "2024-01-01" },
];

describe("KnowledgeEngine", () => {
  const engine = new KnowledgeEngine();

  it("should search by keyword across title, content, and tags", () => {
    const results = engine.searchKnowledge("straddle", sampleEntries);
    expect(results.length).toBeGreaterThanOrEqual(3);
    expect(results.some((e) => e.title.includes("Straddle"))).toBe(true);
  });

  it("should find entries matching multiple search terms", () => {
    const results = engine.searchKnowledge("theta decay", sampleEntries);
    expect(results.length).toBeGreaterThanOrEqual(2);
  });

  it("should return empty array for non-matching query", () => {
    const results = engine.searchKnowledge("xyzabc123", sampleEntries);
    expect(results.length).toBe(0);
  });

  it("should find similar strategies by family name", () => {
    const results = engine.findSimilarStrategies("SHORT_STRADDLE", sampleEntries);
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].category).toBe("STRATEGY");
  });

  it("should find strategies matching multiple families", () => {
    const results = engine.findSimilarStrategies("iron condor", sampleEntries);
    expect(results.length).toBeGreaterThan(0);
  });

  it("suggestReuse should return scored entries based on requirements", () => {
    const reqs: CompilerRequirement[] = [
      { id: "1", sessionId: "s1", category: "FAMILY", field: "strategyFamily", label: "Family", value: "SHORT_STRADDLE", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
      { id: "2", sessionId: "s1", category: "RISK", field: "riskProfile", label: "Risk", value: "MEDIUM", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
    ];
    const result = engine.suggestReuse(reqs, sampleEntries);
    expect(result.relevance).toBeGreaterThanOrEqual(0);
    expect(result.reason.length).toBeGreaterThan(0);
  });

  it("suggestReuse should return empty entries list for no match", () => {
    const result = engine.suggestReuse([], sampleEntries);
    expect(result.entries.length).toBe(0);
  });

  it("buildContext should categorize matched entries", () => {
    const reqs: CompilerRequirement[] = [
      { id: "1", sessionId: "s1", category: "FAMILY", field: "strategyFamily", label: "Family", value: "SHORT_STRADDLE", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
    ];
    const ctx = engine.buildContext(reqs, sampleEntries);
    expect(ctx.strategies.length).toBeGreaterThan(0);
    expect(ctx.mistakes.length).toBeGreaterThan(0);
  });

  it("buildContext should include rules and templates", () => {
    const reqs: CompilerRequirement[] = [
      { id: "1", sessionId: "s1", category: "FAMILY", field: "strategyFamily", label: "Family", value: "SHORT_STRADDLE", status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() },
    ];
    const ctx = engine.buildContext(reqs, sampleEntries);
    expect(ctx.rules.length).toBeGreaterThan(0);
    expect(ctx.templates.length).toBeGreaterThan(0);
  });
});
