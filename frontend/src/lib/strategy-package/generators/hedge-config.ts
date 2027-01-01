import { StrategyPackageFile } from "../types";
import { Strategy } from "@/types";

export function generateHedgeConfig(strategy: Strategy, date: string): StrategyPackageFile {
  const info = strategy.info;
  const content = `# Hedge Configuration: ${info.name}

## Overview
Hedge configuration defines how the strategy protects against adverse market movements. The hedge is applied immediately upon position entry to ensure risk-controlled exposure.

## Version
${"v" + (strategy.version || 1)} | Generated: ${date}

## Hedge Type
- **Current Config**: ${strategy.hedge?.type || "No hedge configured"}

${describeHedgeType(strategy.hedge?.type)}

## Hedge Parameters
| Parameter | Value | Description |
|-----------|-------|-------------|
| **Hedge Instrument** | Derived from strategy | The instrument used for hedging |
| **Hedge Distance** | ${strategy.hedge?.distance || "N/A"} | Distance of hedge from current price |
| **Hedge Premium** | ${strategy.hedge?.premium || "N/A"} | Premium allocated to hedge |

## Hedge Execution Rules
1. Hedge is applied immediately after position entry
2. Hedge must be in place before any adjustment cycle
3. Hedge is monitored continuously alongside the primary position
4. Hedge adjustments may occur during adjustment cycles
5. On exit, hedge is unwound simultaneously with primary position

## Hedge Adjustment Triggers
${strategy.adjustments?.length > 0 ? strategy.adjustments.filter((a: any) => a.type?.toLowerCase?.() === "hedge" || a.name?.toLowerCase?.()?.includes?.("hedge")).map((a: any) => `- **${a.name}**: ${a.trigger?.operator ? `${a.trigger.field || ""} ${a.trigger.operator} ${a.trigger.value || ""}` : "Not specified"}`).join("\n") : "No hedge-specific adjustments configured. Standard adjustments apply to hedge as part of the position."}

## Hedge Failure Handling

| Failure Mode | Recovery Action |
|-------------|----------------|
| **Hedge order not filled** | Retry with sweep execution for 3 attempts, then alert operator |
| **Hedge slippage > threshold** | Log warning, adjust notional if within risk limits |
| **Hedge instrument unavailable** | Use correlated instrument hedge (e.g., futures for options) |
| **Hedge ratio drift** | Rebalance if deviation exceeds 20% of target ratio |
`;

  return {
    filename: `${info.name?.replace(/\s+/g, "-") || "strategy"}-HedgeConfig.md`,
    content,
    type: "markdown",
    category: "technical",
    description: "Hedge configuration with execution rules, adjustment triggers, and failure handling.",
  };
}

function describeHedgeType(type: string | undefined): string {
  switch (type?.toLowerCase()) {
    case "delta":
      return `### Delta Hedge
Delta hedging aims to neutralize the directional risk of the options position by taking an offsetting position in the underlying (or futures).

**Mechanism:** ${"`Position Delta = Σ(Leg Delta × Quantity × Multiplier)`" + " → Hedge Notional = Position Delta × Spot Price"}

**Rebalancing:** Continuous or threshold-based (e.g., rebalance when delta drifts by 10% of position)`;
    case "gamma":
      return `### Gamma Hedge
Gamma hedging protects against large directional moves where delta hedging alone is insufficient. Typically involves buying additional options to flatten gamma exposure.

**Mechanism:** Positions are structured to be gamma-neutral or gamma-positive (benefiting from vol spikes)`;
    case "tail":
      return `### Tail Risk Hedge
Tail risk hedging uses out-of-the-money options to protect against black swan events. Typically 1-3% of notional allocated to premium.

**Mechanism:** Long OTM puts (for downside) and/or long OTM calls (for upside). Rolled periodically to maintain tail protection.`;
    case "none":
      return `### No Hedge
Strategy operates without a dedicated hedge instrument. Risk management relies entirely on stop losses, position sizing, and diversification.

**Note:** Higher drawdown risk. Only suitable for strategies with strong edge and tight stop-loss management.`;
    default:
      return `### ${type || "No Hedge Configured"}
No specific hedge configuration has been defined for this strategy. ${type ? `The "${type}" hedge type will be applied based on system defaults.` : "Risk management relies on stop-loss and position sizing only."}`;
  }
}
