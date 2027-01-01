import { StrategyPackageFile } from "../types";
import { Strategy } from "@/types";

export function generateRiskRules(strategy: Strategy, date: string): StrategyPackageFile {
  const info = strategy.info;
  const content = `# Risk Management: ${info.name}

## Overview
Risk management defines the boundaries within which this strategy operates. It covers position-level risk (stop loss), portfolio-level risk (limits), and emergency procedures (circuit breaker).

## Version
${"v" + (strategy.version || 1)} | Generated: ${date}

## Stop Loss Configuration
| Parameter | Value |
|-----------|-------|
| **Type** | ${strategy.stopLoss?.type || "Not configured"} |
| **Value** | ${strategy.stopLoss?.value || "Not configured"} |
| **Emergency Stop** | ${strategy.stopLoss?.emergencyStop || "Not configured"}% |

### Stop Loss Mechanics
${describeStopLoss(strategy.stopLoss?.type)}

## Portfolio Limits
| Limit | Value | Description |
|-------|-------|-------------|
| **Max Capital** | ₹${strategy.portfolio?.maxCapital || "Not configured"} | Maximum capital allocated to this strategy |
| **Max Delta** | ${strategy.portfolio?.maxDelta || "Not configured"} | Maximum net delta exposure |
| **Max Positions** | ${strategy.portfolio?.maxPositions || "Not configured"} | Maximum concurrent positions |
| **Circuit Breaker** | ${strategy.portfolio?.circuitBreaker || "Not configured"}% | Daily loss limit before all positions closed |

## Circuit Breaker Logic

\`\`\`
IF daily_pnl / allocated_capital <= -(circuit_breaker_pct / 100) THEN
  1. Halt all new entries immediately
  2. Close all existing positions at market
  3. Cancel all pending orders
  4. Log audit event: "CIRCUIT_BREAKER_TRIGGERED"
  5. Notify operator via all configured channels
  6. Strategy enters DISABLED state
  7. Manual operator override required to re-enable
END IF
\`\`\`

## Risk Monitoring Cadence
| Parameter | Frequency | Action on Breach |
|-----------|-----------|-----------------|
| **Stop Loss** | Continuous (per tick) | Immediate position close |
| **Max Capital** | Per entry | Block entry if exceeded |
| **Max Delta** | Per bar (1 min) | Reduce position or hedge |
| **Max Drawdown** | Daily | Reduce position allocation |
| **Circuit Breaker** | Continuous (PnL per second) | Emergency close all |

## Emergency Procedures

### Stop Loss Failure
If stop loss order fails to execute (liquidity gap, circuit breaker on exchange):
1. Use market order with slippage tolerance up to ${strategy.stopLoss?.emergencyStop || "5"}%
2. If still unfilled, use sweep execution across all available venues
3. If completely unfilled after 5 attempts, alert operator via SMS/email/call

### Black Swan Protocol
In event of extreme market move (>${strategy.portfolio?.circuitBreaker || "10"}% in a single session):
1. Bypass all normal adjustment logic
2. Close all positions at available liquidity
3. Log full position snapshot before closing
4. Preserve all execution data for post-mortem
5. Strategy remains in DISABLED state until manual review

## Eligibility Rules
${(strategy.eligibility || []).filter((r: any) => r.enabled).map((r: any) => {
  return `### ${r.condition || r.field || "Rule"}
- **Type**: ${r.type || "Standard"}
- **Enabled**: Yes
- **Condition**: ${r.field || ""} ${r.operator || ""} ${r.value || ""}
- **Description**: ${getEligibilityDescription(r)}`;
}).join("\n\n") || "No specific eligibility rules configured. Strategy relies on entry rules for all filtering."}
`;

  return {
    filename: `${info.name?.replace(/\s+/g, "-") || "strategy"}-RiskRules.md`,
    content,
    type: "markdown",
    category: "business",
    description: "Risk management rules including stop-loss, portfolio limits, circuit breaker logic, and emergency procedures.",
  };
}

function describeStopLoss(type: string | undefined): string {
  switch (type?.toLowerCase()) {
    case "fixed":
      return `**Fixed Stop Loss**: A fixed monetary or percentage stop loss. When the position reaches this loss level, it is automatically closed.

**Trigger**: Position PnL ≤ -StopLossValue
**Execution**: Market order immediately upon trigger`;
    case "trailing":
      return `**Trailing Stop Loss**: A dynamic stop loss that trails the position's peak value by a configured offset.

**Mechanism**: StopLevel = Max(PositionPeak - TrailOffset, PreviousStopLevel)
**Benefit**: Captures upside while limiting downside
**Reset**: On each adjustment, trailing stop recalculates from new position basis`;
    case "time":
      return `**Time Stop Loss**: Position is automatically closed after a configured time duration.

**Trigger**: Position age ≥ StopLossTimeLimit
**Use Case**: Strategies that should not be held overnight or beyond a specific timeframe`;
    case "greeks":
      return `**Greeks-Based Stop Loss**: Position is closed when Greek exposure exceeds configured thresholds.

**Triggers**:
- Delta exceeds max delta limit
- Gamma exceeds max gamma limit
- Theta decay exceeds daily threshold
- Vega exposure exceeds max vega limit`;
    default:
      return `**${type || "Standard"} Stop Loss**: Standard stop loss mechanism with value ${"set in strategy configuration"}.`;
  }
}

function getEligibilityDescription(rule: any): string {
  const field = (rule.field || rule.condition || "").toLowerCase();
  if (field.includes("day")) return `Trading day filter for session eligibility.`;
  if (field.includes("time")) return `Time window for strategy activation.`;
  if (field.includes("volatility") || field.includes("vix")) return `Volatility regime filter. Strategy only active within defined volatility range.`;
  if (field.includes("trend")) return `Trend filter requiring specific market direction.`;
  if (field.includes("margin")) return `Margin availability check before entry.`;
  if (field.includes("holiday")) return `Holiday calendar filter to skip non-trading days.`;
  return `${rule.field || rule.condition || "Eligibility"} rule.`;
}
