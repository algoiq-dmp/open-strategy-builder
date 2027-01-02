import type { StrategyArchitecture } from "./types";

export type NodeType = "COMPONENT" | "RULE" | "DATA" | "DECISION";
export type EdgeType = "REQUIRES" | "TRIGGERS" | "FEEDS" | "CONTROLS";

export interface GraphNode {
  id: string;
  type: NodeType;
  label: string;
}
export interface GraphEdge {
  from: string;
  to: string;
  type: EdgeType;
}

export interface DependencyGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface ExecutionStep {
  id: string;
  label: string;
  order: number;
  description: string;
}

export interface ExecutionGraph {
  steps: ExecutionStep[];
  dependencies: { from: string; to: string }[];
}

const EXECUTION_PIPELINE: ExecutionStep[] = [
  { id: "MARKET_DATA", label: "Market Data Feed", order: 1, description: "Fetch real-time market data for underlying" },
  { id: "GREEKS_CALC", label: "Greeks Calculation", order: 2, description: "Calculate delta, gamma, theta, vega for each leg" },
  { id: "RISK_CHECK", label: "Risk Check", order: 3, description: "Verify position within risk limits" },
  { id: "ENTRY_CHECK", label: "Entry Condition Check", order: 4, description: "Verify all entry conditions are met" },
  { id: "ORDER_GEN", label: "Order Generation", order: 5, description: "Generate order tickets for each leg" },
  { id: "ORDER_EXEC", label: "Order Execution", order: 6, description: "Submit orders to exchange" },
  { id: "POSITION_MONITOR", label: "Position Monitoring", order: 7, description: "Monitor open position and greeks" },
  { id: "EXIT_CHECK", label: "Exit Condition Check", order: 8, description: "Evaluate exit conditions and triggers" },
];

export function buildDependencyGraph(architecture: StrategyArchitecture): DependencyGraph {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];

  nodes.push({ id: "STRATEGY", type: "COMPONENT", label: `${architecture.family} Strategy` });
  nodes.push({ id: "LEGS", type: "COMPONENT", label: `${architecture.legs.length}-Leg Structure` });
  nodes.push({ id: "RISK", type: "RULE", label: "Risk Management" });
  nodes.push({ id: "STATE", type: "COMPONENT", label: "State Machine" });
  nodes.push({ id: "DECISIONS", type: "DECISION", label: "Decision Tree" });
  nodes.push({ id: "EXECUTION", type: "COMPONENT", label: "Execution Pipeline" });
  nodes.push({ id: "MARKET_DATA", type: "DATA", label: "Market Data" });
  nodes.push({ id: "GREEKS", type: "DATA", label: "Greeks Exposure" });

  architecture.legs.forEach((leg, i) => {
    const legId = `LEG_${i + 1}`;
    nodes.push({ id: legId, type: "COMPONENT", label: `Leg ${leg.legNumber}: ${leg.action} ${leg.side} ${leg.strikeMethod}` });
    edges.push({ from: legId, to: "LEGS", type: "FEEDS" });
  });

  edges.push({ from: "LEGS", to: "STRATEGY", type: "FEEDS" });
  edges.push({ from: "MARKET_DATA", to: "GREEKS", type: "FEEDS" });
  edges.push({ from: "GREEKS", to: "RISK", type: "TRIGGERS" });
  edges.push({ from: "RISK", to: "STATE", type: "CONTROLS" });
  edges.push({ from: "STATE", to: "DECISIONS", type: "TRIGGERS" });
  edges.push({ from: "DECISIONS", to: "EXECUTION", type: "CONTROLS" });
  edges.push({ from: "GREEKS", to: "DECISIONS", type: "FEEDS" });
  edges.push({ from: "MARKET_DATA", to: "EXECUTION", type: "REQUIRES" });
  edges.push({ from: "RISK", to: "EXECUTION", type: "CONTROLS" });

  return { nodes, edges };
}

export function buildExecutionGraph(_architecture: StrategyArchitecture): ExecutionGraph {
  return {
    steps: [...EXECUTION_PIPELINE],
    dependencies: [
      { from: "MARKET_DATA", to: "GREEKS_CALC" },
      { from: "MARKET_DATA", to: "ENTRY_CHECK" },
      { from: "GREEKS_CALC", to: "RISK_CHECK" },
      { from: "RISK_CHECK", to: "ENTRY_CHECK" },
      { from: "ENTRY_CHECK", to: "ORDER_GEN" },
      { from: "ORDER_GEN", to: "ORDER_EXEC" },
      { from: "ORDER_EXEC", to: "POSITION_MONITOR" },
      { from: "POSITION_MONITOR", to: "EXIT_CHECK" },
    ],
  };
}

export function getCriticalPath(graph: ExecutionGraph): string[] {
  const adjList: Record<string, string[]> = {};
  const inDegree: Record<string, number> = {};

  for (const s of graph.steps) {
    adjList[s.id] = [];
    inDegree[s.id] = 0;
  }
  for (const dep of graph.dependencies) {
    if (!adjList[dep.from]) adjList[dep.from] = [];
    adjList[dep.from].push(dep.to);
    inDegree[dep.to] = (inDegree[dep.to] || 0) + 1;
  }

  const topological: string[] = [];
  const queue: string[] = [];
  for (const id of Object.keys(inDegree)) {
    if (inDegree[id] === 0) queue.push(id);
  }
  while (queue.length > 0) {
    const node = queue.shift()!;
    topological.push(node);
    for (const neighbor of adjList[node] || []) {
      inDegree[neighbor] = (inDegree[neighbor] || 0) - 1;
      if (inDegree[neighbor] === 0) queue.push(neighbor);
    }
  }

  if (topological.length === 0) return graph.steps.map((s) => s.id);

  const dist: Record<string, number> = {};
  const prev: Record<string, string | null> = {};
  for (const id of topological) {
    dist[id] = 0;
    prev[id] = null;
  }

  let maxDist = 0;
  let maxNode = topological[0] || "";

  for (const id of topological) {
    for (const neighbor of adjList[id] || []) {
      const newDist = (dist[id] || 0) + 1;
      if (newDist > (dist[neighbor] || 0)) {
        dist[neighbor] = newDist;
        prev[neighbor] = id;
        if (newDist > maxDist) {
          maxDist = newDist;
          maxNode = neighbor;
        }
      }
    }
  }

  const path: string[] = [];
  let current: string | null = maxNode;
  while (current) {
    path.unshift(current);
    current = prev[current] || null;
  }

  if (path.length === 0) return graph.steps.map((s) => s.id);
  return path;
}
