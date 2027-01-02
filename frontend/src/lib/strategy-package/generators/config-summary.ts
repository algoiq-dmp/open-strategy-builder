import { StrategyPackageFile } from "../types";
import { Strategy } from "@/types";

export function generateConfigSummary(strategy: Strategy, date: string): StrategyPackageFile {
  const info = strategy.info;
  const content = `# Configuration Summary: ${info.name}

## Overview
A concise reference of all configuration parameters for this strategy. This serves as a quick-reference document for operators and reviewers.

## Version
${"v" + (strategy.version || 1)} | Generated: ${date}

## Identity
- **Strategy Name**: ${info.name || "N/A"}
- **Strategy ID**: ${strategy.id || "N/A"}
- **Version**: ${"v" + (strategy.version || 1)}
- **Owner**: ${info.owner || "N/A"}
- **Family**: ${info.family || "N/A"}
- **Risk Profile**: ${info.riskProfile || "N/A"}

## Market Configuration
- **Indices**: ${strategy.market?.indices?.join(", ") || "N/A"}
- **Expiry**: ${strategy.market?.expiry?.join(", ") || "N/A"}

## Position Configuration
- **Position**: ${strategy.position?.value || "N/A"} ${strategy.position?.unit || "N/A"}
- **Leg Relationship**: ${strategy.legRelationship?.type || "N/A"}
- **Width Config**: ${strategy.widthConfig?.type || "N/A"}
- **Total Legs**: ${(strategy.legs || []).length}

## Entry Configuration
- **Entry Rule Groups**: ${strategy.entryRules?.groups?.length || 0}
- **Operator**: ${strategy.entryRules?.groups[0]?.operator || "AND"}

## Strike Configuration
- **Method**: ${strategy.strike?.type || "N/A"}
- **Offset**: ${strategy.strike?.offset || "0"}

## Risk Configuration
- **Stop Loss**: ${strategy.stopLoss?.type || "N/A"} (${strategy.stopLoss?.value || "N/A"})
- **Emergency Stop**: ${strategy.stopLoss?.emergencyStop || "N/A"}%
- **Circuit Breaker**: ${strategy.portfolio?.circuitBreaker || "N/A"}%
- **Max Capital**: ₹${strategy.portfolio?.maxCapital || "N/A"}
- **Max Delta**: ${strategy.portfolio?.maxDelta || "N/A"}
- **Max Positions**: ${strategy.portfolio?.maxPositions || "N/A"}
- **Max Drawdown**: N/A%

## Hedge Configuration
- **Type**: ${strategy.hedge?.type || "N/A"}

## Exit Configuration
- **Exit Type**: ${strategy.exit?.type || "N/A"}
- **Exit Value**: ${strategy.exit?.value || "N/A"}
- **Time Exit**: ${strategy.exit?.timeExit || "N/A"} min

## Adjustments: ${(strategy.adjustments || []).length}
${(strategy.adjustments || []).map((a: any) => `- #${a.priority || "?"}: ${a.name} (${a.type || "N/A"})`).join("\n") || "None"}

## Eligibility Rules: ${(strategy.eligibility || []).filter((r: any) => r.enabled).length}
${(strategy.eligibility || []).filter((r: any) => r.enabled).map((r: any) => `- ${r.condition || r.field || "N/A"}: ${r.value || "N/A"}`).join("\n") || "None"}
`;

  return {
    filename: `${info.name?.replace(/\s+/g, "-") || "strategy"}-ConfigurationSummary.md`,
    content,
    type: "markdown",
    category: "business",
    description: "Quick-reference summary of all configuration parameters.",
  };
}
