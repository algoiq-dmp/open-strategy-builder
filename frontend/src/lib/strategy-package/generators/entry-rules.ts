import { StrategyPackageFile } from "../types";
import { Strategy } from "@/types";

export function generateEntryRules(strategy: Strategy, date: string): StrategyPackageFile {
  const info = strategy.info;
  const content = `# Entry Rules: ${info.name}

## Overview
Entry conditions define when this strategy initiates a new position. All rules within a group must evaluate to true (AND logic within group). Groups are combined using the group-level operator (OR/AND).

## Version
${"v" + (strategy.version || 1)} | Generated: ${date}

## Group Logic
- **Total Groups**: ${strategy.entryRules?.groups?.length || 0}
- **Group Combination**: ${strategy.entryRules?.groups[0]?.operator || "AND"} (groups are combined using this operator)

${(strategy.entryRules?.groups || []).map((group: any, i: number) => `### Group ${i + 1}: ${group.condition || group.operator || "AND"}

| # | Field | Operator | Value | Description |
|---|-------|----------|-------|-------------|
${(group.rules || []).map((rule: any, j: number) => {
  const description = getEntryRuleDescription(rule.field || "", rule.operator || "", rule.value || "");
  return `| ${j + 1} | ${rule.field || "N/A"} | ${rule.operator || "N/A"} | ${rule.value || "N/A"} | ${description} |`;
}).join("\n")}

#### Group ${i + 1} Evaluation Logic
- **Purpose**: ${group.condition === "ALL" ? "All rules must pass for entry signal" : group.condition === "ANY" ? "Any single rule passing triggers entry signal" : "All rules evaluated with AND logic"}
- **Enabled**: ${group.enabled !== false ? "Yes" : "No"}
${group.description ? `- **Description**: ${group.description}` : ""}

`).join("---\n") || "No entry rule groups configured."}

## Entry Rule Reference

### Rule Types and Their Behavior

| Rule Type | Sample Values | Behavior |
|-----------|--------------|----------|
| **Price** | Spot price, bid/ask, last price | Compares current price against configured threshold |
| **Technical** | RSI, MACD, SMA, Bollinger, ATR | Evaluates technical indicator values at current bar |
| **Volatility** | IV, HV, IV percentile, IV rank | Measures implied or historical volatility levels |
| **Time** | Time of day, day of week, session | Time-based filters for entry |
| **Volume** | Volume, OI, volume ratio | Liquidity and participation checks |
| **Spread** | Bid-ask spread, skew, term structure | Market quality and microstructure conditions |
| **Greeks** | Delta, Gamma, Theta, Vega | Options-specific Greek targets |

### Execution Semantics
- Entry rules fire only once per bar/snapshot evaluation
- All rules must be stateless (no cross-bar dependence)
- Rules are evaluated left-to-right, top-to-bottom within each group
- Short-circuit evaluation: if group operator is AND and one rule fails, remaining rules in that group are skipped
`;

  return {
    filename: `${info.name?.replace(/\s+/g, "-") || "strategy"}-EntryRules.md`,
    content,
    type: "markdown",
    category: "technical",
    description: "Entry conditions with group logic, rule reference, and execution semantics.",
  };
}

function getEntryRuleDescription(field: string, operator: string, value: string): string {
  const fieldLower = field.toLowerCase();
  if (fieldLower.includes("rsi")) return `RSI ${operator} ${value}. Oversold/overbought condition.`;
  if (fieldLower.includes("price") || fieldLower.includes("spot")) return `Price ${operator} ${value}. Market price condition.`;
  if (fieldLower.includes("volume")) return `Volume ${operator} ${value}. Participation check.`;
  if (fieldLower.includes("iv") || fieldLower.includes("volatility")) return `Volatility ${operator} ${value}. Volatility threshold.`;
  if (fieldLower.includes("time")) return `Time ${operator} ${value}. Temporal entry condition.`;
  if (fieldLower.includes("delta")) return `Delta ${operator} ${value}. Greek exposure check.`;
  return `${field} ${operator} ${value}.`;
}
