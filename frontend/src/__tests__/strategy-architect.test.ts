import { describe, it, expect } from "vitest";
import { StrategyArchitect } from "@/lib/strategy-compiler-engine/strategy-architect";
import { buildDependencyGraph, buildExecutionGraph, getCriticalPath } from "@/lib/strategy-compiler-engine/dependency-graph";
import type { CompilerRequirement, StrategyArchitecture } from "@/lib/strategy-compiler-engine/types";

describe("StrategyArchitect", () => {
  const architect = new StrategyArchitect();

  function makeReq(field: string, value: string, category: string): CompilerRequirement {
    return { id: "1", sessionId: "s1", category: category as any, field, label: field, value, status: "COLLECTED", questionsAsked: [], createdAt: new Date().toISOString() };
  }

  it("should detect SHORT_STRADDLE for neutral + medium risk + income", () => {
    const reqs = [
      makeReq("direction", "NEUTRAL", "FAMILY"),
      makeReq("riskProfile", "MEDIUM", "FAMILY"),
      makeReq("objective", "INCOME", "FAMILY"),
    ];
    const result = architect.detectFamily(reqs);
    expect(result.primary.id).toBe("SHORT_STRADDLE");
  });

  it("should detect LONG_STRADDLE for volatile + high risk", () => {
    const reqs = [
      makeReq("direction", "VOLATILE", "FAMILY"),
      makeReq("riskProfile", "HIGH", "FAMILY"),
      makeReq("objective", "SPECULATION", "FAMILY"),
    ];
    const result = architect.detectFamily(reqs);
    expect(result.primary.id).toBe("LONG_STRADDLE");
  });

  it("should return alternatives sorted by score", () => {
    const reqs = [
      makeReq("direction", "NEUTRAL", "FAMILY"),
      makeReq("riskProfile", "LOW", "FAMILY"),
      makeReq("objective", "INCOME", "FAMILY"),
    ];
    const result = architect.detectFamily(reqs);
    expect(result.alternatives.length).toBeGreaterThan(0);
    expect(result.primary.score).toBeGreaterThanOrEqual(result.alternatives[0].score);
  });

  it("should generate a complete architecture", () => {
    const reqs = [
      makeReq("direction", "NEUTRAL", "FAMILY"),
      makeReq("riskProfile", "MEDIUM", "FAMILY"),
      makeReq("objective", "INCOME", "FAMILY"),
      makeReq("underlying", "NIFTY", "MARKET"),
      makeReq("expiryType", "WEEKLY", "EXPIRY"),
    ];
    const arch = architect.generateArchitecture(reqs);
    expect(arch.family).toBeDefined();
    expect(arch.legs.length).toBeGreaterThan(0);
    expect(arch.stateMachine.length).toBeGreaterThan(0);
    expect(arch.decisionTree).toBeDefined();
  });

  it("should generate legs for detected family", () => {
    const reqs = [
      makeReq("direction", "NEUTRAL", "FAMILY"),
      makeReq("riskProfile", "MEDIUM", "FAMILY"),
      makeReq("objective", "INCOME", "FAMILY"),
    ];
    const arch = architect.generateArchitecture(reqs);
    expect(arch.legs.length).toBeGreaterThan(0);
    arch.legs.forEach((leg) => {
      expect(leg.action).toMatch(/^(BUY|SELL)$/);
      expect(leg.side).toMatch(/^(CE|PE)$/);
    });
  });
});

describe("DependencyGraph", () => {
  const sampleArch: StrategyArchitecture = {
    family: "SHORT_STRADDLE",
    direction: "NEUTRAL",
    legs: [
      { legNumber: 1, action: "SELL", side: "CE", strikeMethod: "ATM", strikeDistance: 0, quantity: 1, description: "Short call" },
      { legNumber: 2, action: "SELL", side: "PE", strikeMethod: "ATM", strikeDistance: 0, quantity: 1, description: "Short put" },
    ],
    riskModel: "{}",
    stateMachine: [],
    decisionTree: { id: "ROOT", label: "Root", type: "DECISION" },
  };

  it("should build dependency graph with nodes and edges", () => {
    const graph = buildDependencyGraph(sampleArch);
    expect(graph.nodes.length).toBeGreaterThan(0);
    expect(graph.edges.length).toBeGreaterThan(0);
  });

  it("should include leg-specific nodes", () => {
    const graph = buildDependencyGraph(sampleArch);
    const legNodes = graph.nodes.filter((n) => n.id.startsWith("LEG_"));
    expect(legNodes.length).toBe(2);
  });

  it("should build execution graph with 8 pipeline steps", () => {
    const graph = buildExecutionGraph(sampleArch);
    expect(graph.steps.length).toBe(8);
  });

  it("execution steps should have sequential order", () => {
    const graph = buildExecutionGraph(sampleArch);
    const orders = graph.steps.map((s) => s.order);
    expect(orders).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("getCriticalPath should return the longest path", () => {
    const graph = buildExecutionGraph(sampleArch);
    const path = getCriticalPath(graph);
    expect(path.length).toBeGreaterThan(0);
    expect(path[0]).toBe("MARKET_DATA");
    expect(path[path.length - 1]).toBe("EXIT_CHECK");
  });

  it("critical path should respect topological order", () => {
    const graph = buildExecutionGraph(sampleArch);
    const path = getCriticalPath(graph);
    for (let i = 0; i < path.length - 1; i++) {
      const dep = graph.dependencies.find((d) => d.from === path[i] && d.to === path[i + 1]);
      expect(dep).toBeDefined();
    }
  });
});
