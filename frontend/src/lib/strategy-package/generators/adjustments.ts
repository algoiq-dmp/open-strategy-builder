import { StrategyPackageFile } from "../types";
import { Strategy } from "@/types";

export function generateAdjustments(strategy: Strategy, date: string): StrategyPackageFile {
  const info = strategy.info;
  const totalAdj = (strategy.adjustments || []).length;
  const content = `# Adjustment Studio: ${info.name}

## Overview
The adjustment studio defines all automated adjustments that modify the strategy's position during its lifetime. Adjustments are triggered by market conditions and executed with configurable priority, cooling periods, and execution limits.

## Version
${"v" + (strategy.version || 1)} | Generated: ${date}

## Total Adjustments: ${totalAdj}

${totalAdj === 0 ? "**No adjustments configured.** This strategy will hold its initial position until exit or stop-loss without modification." : ""}

${(strategy.adjustments || []).map((adj: any, i: number) => `### Adjustment ${i + 1}: ${adj.name}

| Parameter | Value |
|-----------|-------|
| **Type** | ${adj.type || "N/A"} |
| **Action** | ${adj.action || "N/A"} |
| **Priority** | ${adj.priority || "N/A"} |
| **Max Executions** | ${adj.maxExecutions || "Unlimited"} |
| **Cooling Period** | ${adj.coolingPeriod || 0} minutes |

#### Trigger Condition
${adj.trigger?.operator ? `
| Field | Operator | Value |
|-------|----------|-------|
| ${adj.trigger.field || "N/A"} | ${adj.trigger.operator} | ${adj.trigger.value || "N/A"} |
` : "No trigger condition configured. Adjustment fires on evaluation cycle if enabled."}

#### Execution Details
${describeAdjustmentAction(adj.action, adj.type)}
${adj.description ? `\n#### Description\n${adj.description}` : ""}

${adj.rollConfig ? `#### Roll Configuration (Adjustment ${i + 1})
- **Direction**: ${adj.rollConfig.direction || "N/A"}
- **Strikes to Roll**: ${adj.rollConfig.strikesToRoll || "N/A"}
` : ""}

`).join("---\n")}

## Adjustment Execution Engine

### Priority Order
Adjustments are executed in priority order (lower number = higher priority). If multiple adjustments have the same priority, they are executed in the order defined.

### Cooling Period
After an adjustment executes, it enters a cooling period during which it cannot fire again. This prevents rapid-fire adjustments in volatile markets.

### Max Executions
Limits the total number of times an adjustment can execute over the strategy's lifetime. Prevents infinite adjustment loops.

### Market Hours
- Adjustments only execute during regular market hours unless explicitly configured for extended hours
- Weekend/holiday adjustments are queued and executed at next market open

### Safety Checks
Before each adjustment execution:
1. Position limits verified
2. Margin impact calculated
3. Circuit breaker checked
4. Max drawdown check
5. Correlation check with other active adjustments
`;

  return {
    filename: `${info.name?.replace(/\s+/g, "-") || "strategy"}-AdjustmentStudio.md`,
    content,
    type: "markdown",
    category: "technical",
    description: "Complete adjustment specifications with trigger conditions, execution logic, and safety checks.",
  };
}

function describeAdjustmentAction(action: string | undefined, type: string | undefined): string {
  if (!action && !type) return "No specific action details configured.";
  const actionLower = (action || "").toLowerCase();
  if (actionLower.includes("roll")) return `**Roll Action**: Moves the position to different strikes. Typically used to capture additional premium or adjust directional exposure.`;
  if (actionLower.includes("add")) return `**Add Action**: Increases position size within the existing structure.`;
  if (actionLower.includes("reduce")) return `**Reduce Action**: Decreases position size to reduce risk exposure.`;
  if (actionLower.includes("hedge")) return `**Hedge Action**: Adjusts the hedge ratio or rebalances the hedge position.`;
  if (actionLower.includes("stop") || actionLower.includes("exit")) return `**Stop/Exit Action**: Closes part or all of the position as part of risk management.`;
  if (type?.toLowerCase() === "protective") return `**Protective Adjustment**: Modifies position to reduce risk exposure during adverse market conditions.`;
  if (type?.toLowerCase() === "aggressive") return `**Aggressive Adjustment**: Modifies position to capitalize on favorable market conditions.`;
  return `**${action || type || "Standard"}**: Standard adjustment action with configured parameters.`;
}
