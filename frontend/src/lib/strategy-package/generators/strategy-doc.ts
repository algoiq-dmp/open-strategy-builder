import { StrategyPackageFile } from "../types";
import { Strategy } from "@/types";

export function generateStrategyDoc(strategy: Strategy, date: string): StrategyPackageFile {
  const info = strategy.info;
  const version = "v" + (strategy.version || 1);
  const content = `# ${info.name}

## Version
${version}

## Metadata
| Field | Value |
|-------|-------|
| **Strategy Family** | ${info.family || "Not specified"} |
| **Risk Profile** | ${info.riskProfile || "Not specified"} |
| **Objective** | ${info.objective || "Not specified"} |
| **Owner** | ${info.owner || "Not specified"} |
| **Generated** | ${date} |
| **Status** | ${strategy.status || "draft"} |

## Description
${info.description || "No description provided."}

## Objective
${info.objective || "No objective specified."}

## Core Parameters

### Market Selection
- **Indices**: ${strategy.market?.indices?.join(", ") || "Not configured"}
- **Expiry Preference**: ${strategy.market?.expiry?.join(", ") || "Not configured"}

### Position Sizing
- **Position Value**: ${strategy.position?.value || "Not configured"}
- **Position Unit**: ${strategy.position?.unit || "Not configured"}

### Leg Relationship
- **Type**: ${strategy.legRelationship?.type || "Not configured"}
- **Width Configuration**: ${strategy.widthConfig?.type || "Not configured"}

## Leg Structure
${(strategy.legs || []).map((leg: any, i: number) => `### Leg ${i + 1}: ${leg.action} ${leg.side}
- **Instrument**: ${leg.instrument || "N/A"}
- **Quantity**: ${leg.quantity || "N/A"}
- **Strike Method**: ${leg.strikeMethod || "N/A"}
- **Strike Offset**: ${leg.strikeOffset || "N/A"}
- **Premium**: ${leg.premium || "N/A"}
`).join("\n") || "No legs configured."}

## Entry Conditions
- **Rule Groups**: ${strategy.entryRules?.groups?.length || 0}
${(strategy.entryRules?.groups || []).map((g: any, i: number) => `### Group ${i + 1} (${g.condition || g.operator || "AND"})
${(g.rules || []).map((r: any, j: number) => `- **Rule ${j + 1}**: ${r.field || "N/A"} ${r.operator || "N/A"} ${r.value || "N/A"}`).join("\n")}`).join("\n\n")}

## Strike Selection
- **Method**: ${strategy.strike?.type || "Not configured"}
- **Offset**: ${strategy.strike?.offset || "0"}
- **Search Depth**: N/A

## Hedge Configuration
- **Type**: ${strategy.hedge?.type || "Not configured"}
- **Parameters**: ${JSON.stringify(strategy.hedge?.parameters || {})}

## Stop Loss
- **Type**: ${strategy.stopLoss?.type || "Not configured"}
- **Value**: ${strategy.stopLoss?.value || "Not configured"}
- **Emergency Stop**: ${strategy.stopLoss?.emergencyStop || "Not configured"}%

## Exit Rules
- **Type**: ${strategy.exit?.type || "Not configured"}
- **Value**: ${strategy.exit?.value || "Not configured"}
- **Time Exit**: ${strategy.exit?.timeExit || "Not configured"} min

## Risk Parameters
- **Max Capital**: ₹${strategy.portfolio?.maxCapital || "Not configured"}
- **Max Delta**: ${strategy.portfolio?.maxDelta || "Not configured"}
- **Max Positions**: ${strategy.portfolio?.maxPositions || "Not configured"}
- **Circuit Breaker**: ${strategy.portfolio?.circuitBreaker || "Not configured"}%

## Adjustments
${(strategy.adjustments || []).map((a: any, i: number) => `### ${i + 1}. ${a.name}
- **Type**: ${a.type || "N/A"}
- **Trigger**: ${a.trigger?.operator ? `${a.trigger.field || ""} ${a.trigger.operator} ${a.trigger.value || ""}` : "Not configured"}
- **Action**: ${a.action || "N/A"}
- **Priority**: ${a.priority || "N/A"}
- **Max Executions**: ${a.maxExecutions || "Unlimited"}
- **Cooling Period**: ${a.coolingPeriod || 0} min
`).join("\n") || "No adjustments configured."}

## Eligibility Rules
${(strategy.eligibility || []).filter((r: any) => r.enabled).map((r: any) => `- ${r.condition || r.field || "N/A"}: ${r.value || "N/A"}`).join("\n") || "No eligibility rules configured."}
`;

  return {
    filename: `${info.name?.replace(/\s+/g, "-") || "strategy"}-Strategy.md`,
    content,
    type: "markdown",
    category: "business",
    description: "Comprehensive strategy definition document covering all parameters from the OSF builder.",
  };
}
