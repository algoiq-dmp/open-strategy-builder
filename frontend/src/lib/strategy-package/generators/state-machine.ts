import { StrategyPackageFile } from "../types";
import { Strategy } from "@/types";

export function generateStateMachine(strategy: Strategy, date: string): StrategyPackageFile {
  const info = strategy.info;
  const content = `# Strategy State Machine: ${info.name}

## Overview
Defines the complete lifecycle state machine for this strategy. Every state, transition, guard condition, and action is documented for implementation reference.

## Version
${"v" + (strategy.version || 1)} | Generated: ${date}

## State Diagram

\`\`\`
                    ┌────────────────────────────────────────────┐
                    │                                            │
                    ▼                                            │
            ┌──────────────┐          ┌──────────────┐          │
            │  MONITORING  │──────────▶   ENTERED    │          │
            │  Market Watch │  Entry   │  Position   │          │
            │  Conditions   │  Signal  │  Opened     │          │
            └──────┬───────┘          └──────┬───────┘          │
                   │                         │                  │
                   │                  Hedge   │                  │
                   │                   App    │                  │
                   │                         ▼                  │
                   │                 ┌──────────────┐           │
                   │                 │   HEDGED     │           │
                   │  ┌──────────────│  Risk        │───────────┘
                   │  │              │  Protected   │
                   │  │              └──────┬───────┘
                   │  │                     │
                   │  │              Adjust │ Trigger
                   │  │                     ▼
                   │  │              ┌──────────────┐
                   │  │              │  ADJUSTING   │
                   │  │◀─────────────│  Position    │
                   │  │   Complete   │  Modifying   │
                   │  │              └──────────────┘
                   │  │
    ┌──────────┐   │  │              ┌──────────────┐
    │ STOPPED  │◀────┘──────────────│    EXITED    │
    │ Loss Hit │   │   Stop Loss    │  Position    │
    └────┬─────┘   │                │  Closed      │
         │         │                └──────┬───────┘
         │         │                       │
         └─────────┴───────────────────────┘
                   │   Reset
                   ▼
            ┌──────────────┐
            │  DISABLED    │
            │  Manual      │
            │  Override    │
            └──────────────┘
\`\`\`

## State Definitions

### MONITORING
- **Description**: Strategy is actively monitoring market conditions for entry signals
- **Entry Action**: Initialize market data subscriptions, start rule evaluation engine
- **Exit Action**: Clean up monitoring resources
- **Timeout**: None (infinite wait)
- **Guards**: Eligibility rules must pass before entry signal is processed

### ENTERED
- **Description**: Position has been opened and is awaiting hedge application
- **Entry Action**: Execute entry order(s), log trade journal entry
- **Exit Action**: Hedge application
- **Timeout**: ${strategy.exit?.timeExit || "N/A"} minutes (time exit)
- **Guards**: Position must be fully filled before transition to HEDGED

### HEDGED
- **Description**: Position is active with hedge protection in place
- **Entry Action**: Execute hedge order(s), set stop loss
- **Exit Action**: Various (stop loss, adjustment, exit)
- **Timeout**: ${strategy.exit?.timeExit || "N/A"} minutes (time exit)
- **Guards**: Hedge fill must be confirmed

### ADJUSTING
- **Description**: Position is being modified by an adjustment cycle
- **Entry Action**: Execute adjustment order(s)
- **Exit Action**: Return to HEDGED with modified position
- **Timeout**: ${(strategy.adjustments || [])[0]?.coolingPeriod || "N/A"} minutes (cooling period)
- **Guards**: Adjustment must pass safety checks before execution

### STOPPED
- **Description**: Position closed due to stop loss
- **Entry Action**: Execute stop loss order(s), log audit event
- **Exit Action**: Reset for next cycle
- **Timeout**: None
- **Guards**: Stop loss order fill must be confirmed

### EXITED
- **Description**: Position closed due to exit condition
- **Entry Action**: Execute exit order(s), log trade journal entry
- **Exit Action**: Reset for next cycle
- **Timeout**: None
- **Guards**: Exit order fill must be confirmed

### DISABLED
- **Description**: Strategy is halted and cannot trade
- **Entry Action**: Cancel all pending orders, close all positions, log reason
- **Exit Action**: Manual operator override
- **Timeout**: None (requires manual re-enable)
- **Guards**: Operator authentication required for re-enable

## Transition Table

| # | From | To | Trigger | Guard | Action |
|---|------|----|---------|-------|--------|
| 1 | MONITORING | ENTERED | Entry signal | Eligibility OK | Execute entry order |
| 2 | ENTERED | HEDGED | Hedge executed | Position filled | Apply hedge |
| 3 | HEDGED | ADJUSTING | Adjustment trigger | Safety checks pass | Execute adjustment |
| 4 | ADJUSTING | HEDGED | Adjustment complete | Position modified | Log adjustment |
| 5 | HEDGED | STOPPED | Stop loss hit | Stop trigger confirmed | Execute stop loss |
| 6 | HEDGED | EXITED | Exit condition | Exit rule satisfied | Execute exit order |
| 7 | STOPPED | MONITORING | Reset | None | Reset state |
| 8 | EXITED | MONITORING | Reset | None | Reset state |
| 9 | ANY | DISABLED | Circuit breaker | Breach confirmed | Emergency close |

## State Data Schema

\`\`\`typescript
interface StrategyStateMachine {
  currentState: StrategyState;
  previousState: StrategyState | null;
  enteredAt: number;        // Unix timestamp
  lastTransition: number;   // Unix timestamp
  errorCount: number;
  isEnabled: boolean;
  
  history: StateTransition[];
}

interface StateTransition {
  from: StrategyState;
  to: StrategyState;
  trigger: string;
  timestamp: number;
  metadata?: Record<string, unknown>;
}
\`\`\`
`;

  return {
    filename: `${info.name?.replace(/\s+/g, "-") || "strategy"}-StateMachine.md`,
    content,
    type: "markdown",
    category: "technical",
    description: "Complete state machine definition with state diagram, transition table, guards, and data schema.",
  };
}
