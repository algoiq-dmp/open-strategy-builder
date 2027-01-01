import { StrategyPackageFile } from "../types";
import { Strategy } from "@/types";

export function generateExitLogic(strategy: Strategy, date: string): StrategyPackageFile {
  const info = strategy.info;
  const content = `# Exit Logic: ${info.name}

## Overview
Exit logic defines how and when positions are closed. Multiple exit conditions can be configured with the primary exit being the main profit-taking mechanism and time exit serving as a hard deadline.

## Version
${"v" + (strategy.version || 1)} | Generated: ${date}

## Primary Exit
| Parameter | Value |
|-----------|-------|
| **Type** | ${strategy.exit?.type || "Not configured"} |
| **Value** | ${strategy.exit?.value ?? "Not configured"} |

### Exit Type Details
${describeExitType(strategy.exit?.type, strategy.exit?.value)}

## Time Exit
| Parameter | Value |
|-----------|-------|
| **Time Limit** | ${strategy.exit?.timeExit || "Not configured"} minutes |
| **Behavior** | Position is closed at market ${strategy.exit?.timeExit ? `${strategy.exit.timeExit} minutes after entry` : "on configured time"} |

## Exit Execution Logic

\`\`\`
ON each evaluation cycle:
  IF primary_exit_condition_met THEN
    EXECUTE primary_exit
    LOG "EXIT_REASON=PRIMARY_TARGET"
  ELSE IF time_exit_reached THEN
    EXECUTE time_exit (market order)
    LOG "EXIT_REASON=TIME_EXIT"
  ELSE IF stop_loss_triggered THEN
    EXECUTE stop_loss_exit
    LOG "EXIT_REASON=STOP_LOSS"
  END IF

  IF NOT circuit_breaker_ok THEN
    EXECUTE emergency_exit (market order)
    LOG "EXIT_REASON=CIRCUIT_BREAKER"
  END IF
\`\`\`

## Exit Priority
1. **Circuit Breaker** (highest priority) — emergency market close
2. **Stop Loss** — risk-defined exit
3. **Primary Exit** — profit target exit
4. **Time Exit** — time-based hard stop

## Post-Exit Actions
- [ ] All positions confirmed closed
- [ ] Pending orders cancelled
- [ ] Greeks reset to zero
- [ ] Journal entry created with exit details
- [ ] Strategy returns to MONITORING state (unless disabled)
- [ ] Performance metrics updated

## Exit Edge Cases

| Scenario | Behavior |
|----------|----------|
| **Partial fill on exit** | Remainder kept as working order for 5 min, then market order |
| **Gap past target** | Execute at market if gap exceeds 2x target width |
| **Multiple exit conditions simultaneously** | Use exit priority (highest wins) |
| **Exit during adjustment** | Complete current adjustment, then exit |
| **Exchange halt** | Queue exit, execute on resumption |
`;

  return {
    filename: `${info.name?.replace(/\s+/g, "-") || "strategy"}-ExitLogic.md`,
    content,
    type: "markdown",
    category: "technical",
    description: "Exit strategy with primary/time exit logic, execution priority, and edge case handling.",
  };
}

function describeExitType(type: string | undefined, value: string | number | undefined): string {
  switch (type?.toLowerCase()) {
    case "target":
      return `**Target Exit**: Position is closed when a predefined profit target is reached.

**Target**: ${value || "Not configured"}
**Behavior**: Close position when PnL ≥ target value
**Order Type**: Limit order at target level`;
    case "trailing":
      return `**Trailing Target**: A dynamic profit target that adjusts based on market conditions.

**Trail Parameters**: ${value || "Default"}
**Behavior**: Target moves with favorable price action
**Order Type**: Trailing stop limit`;
    case "greeks":
      return `**Greeks-Based Exit**: Position is closed when Greek exposures reach target levels.

**Target**: ${value || "Not configured"}
**Triggers**: Delta/Theta/Vega targets reached
**Use Case**: Strategies managed by Greeks rather than price`;
    default:
      return `**${type || "Standard"} Exit**: ${value ? `Value: ${value}` : "Standard exit mechanism based on strategy configuration."}`;
  }
}
