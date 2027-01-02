import { StrategyPackageFile } from "../types";
import { Strategy } from "@/types";

export function generateDeveloperLogic(strategy: Strategy, date: string): StrategyPackageFile {
  const info = strategy.info;
  const content = `# Developer Logic: ${info.name}

## Overview
This document provides the complete technical implementation specifications for this strategy. It is intended for developers implementing the strategy in production trading systems, QA engineers building test cases, and AI agents generating execution code.

## Version
${"v" + (strategy.version || 1)} | Generated: ${date}

## Table of Contents
1. [System Architecture](#system-architecture)
2. [Entry Logic](#entry-logic)
3. [Strike Selection Algorithm](#strike-selection-algorithm)
4. [Hedge Implementation](#hedge-implementation)
5. [Position Sizing](#position-sizing)
6. [Adjustment Logic](#adjustment-logic)
7. [Risk Management](#risk-management)
8. [Exit Logic](#exit-logic)
9. [State Machine Integration](#state-machine-integration)
10. [Error Handling](#error-handling)
11. [Testing Requirements](#testing-requirements)
12. [Performance Considerations](#performance-considerations)

---

## System Architecture

### Dependencies
- Market Data Feed (real-time ticks)
- Greeks Calculator (Black-Scholes or Monte Carlo)
- Order Management System (OMS)
- Risk Management System (RMS)
- Audit Logger
- Trade Journal Database

### Data Flow
\`\`\`
Market Feed → Condition Evaluator → Signal Generator → Order Executor → Position Manager → Risk Monitor → Exit Handler
                    ↑                        ↑                ↑                    ↑                  ↑
              Entry Rules             Strike Select      Hedge Engine      Adjustment Engine    Exit Rules
\`\`\`

---

## Entry Logic

### Entry Condition Evaluation
\`\`\`
function shouldEnter(strategy, marketData):
    // Evaluate all entry rule groups
    for group in strategy.entryRules.groups:
        if not group.enabled: continue
        
        groupResult = evaluateGroup(group, marketData)
        if group.operator == "ANY" and groupResult:
            return true  // Any group passing triggers entry
        if group.operator == "ALL" and not groupResult:
            return false // All groups must pass
    
    return true // All enabled groups passed
\`\`\`

### Rule Evaluation
\`\`\`
function evaluateRule(rule, marketData):
    fieldValue = getFieldValue(rule.field, marketData)
    switch rule.operator:
        case "gt":  return fieldValue > parseFloat(rule.value)
        case "lt":  return fieldValue < parseFloat(rule.value)
        case "eq":  return fieldValue == parseFloat(rule.value)
        case "gte": return fieldValue >= parseFloat(rule.value)
        case "lte": return fieldValue <= parseFloat(rule.value)
        case "ne":  return fieldValue != parseFloat(rule.value)
        case "between": return fieldValue >= rule.value[0] && fieldValue <= rule.value[1]
        case "crossed_above": return crossedAbove(fieldValue, parseFloat(rule.value))
        case "crossed_below": return crossedBelow(fieldValue, parseFloat(rule.value))
    return false
\`\`\`

---

## Strike Selection Algorithm

### Implementation
\`\`\`
function selectStrikes(strategy, marketData, legs):
    strikes = []
    for leg in legs:
        atmStrike = findATMStrike(marketData.spot, marketData.chain)
        offset = leg.strikeOffset || strategy.strike.offset || 0
        
        switch leg.strikeMethod || strategy.strike.type:
            case "ATM":
                targetStrike = atmStrike
            case "OTM":
                targetStrike = leg.side == "CALL" 
                    ? atmStrike + (offset * strikeInterval)
                    : atmStrike - (offset * strikeInterval)
            case "ITM":
                targetStrike = leg.side == "CALL"
                    ? atmStrike - (offset * strikeInterval)
                    : atmStrike + (offset * strikeInterval)
            case "delta":
                targetStrike = findStrikeByDelta(leg.deltaTarget, leg.side, marketData.chain)
        
        strikes.push({
            leg: leg,
            strike: targetStrike,
            delta: calculateDelta(targetStrike, marketData),
            premium: calculatePremium(targetStrike, marketData)
        })
    
    return strikes
\`\`\`

---

## Hedge Implementation

### For ${strategy.hedge?.type || "No Hedge"}:
\`\`\`
function applyHedge(position, marketData):
    positionDelta = calculateNetDelta(position.legs)
    spotPrice = marketData.spot
    
    hedgeNotional = positionDelta * spotPrice
    hedgeQuantity = abs(hedgeNotional / futuresContractSize)
    
    hedgeOrder = {
        instrument: "FUTURES",
        side: positionDelta > 0 ? "SELL" : "BUY",
        quantity: hedgeQuantity,
        orderType: "MARKET",
        timestamp: now()
    }
    
    return executeOrder(hedgeOrder)
\`\`\`

---

## Position Sizing

### Quantity Calculation
\`\`\`
function calculatePositionSize(strategy, marketData):
    capital = min(strategy.portfolio.maxCapital, availableCapital)
    unitValue = getUnitValue(strategy.position.unit, marketData)
    quantity = floor(capital / unitValue)
    
    // Apply constraints
    deltaExposure = quantity * calculateLegDeltas(strategy.legs)
    if abs(deltaExposure) > strategy.portfolio.maxDelta:
        quantity = floor(strategy.portfolio.maxDelta / abs(calculateLegDeltas(strategy.legs)))
    
    return max(quantity, 1) // Minimum 1 lot
\`\`\`

---

## Adjustment Logic

### Adjustment Engine
\`\`\`
function evaluateAdjustments(strategy, position, marketData):
    adjustments = sortByPriority(strategy.adjustments)
    
    for adjustment in adjustments:
        if not canExecute(adjustment, position):
            continue  // Cooling period or max executions reached
        
        triggerResult = evaluateTrigger(adjustment.trigger, position, marketData)
        if triggerResult:
            executeAdjustment(adjustment, position, marketData)
            position.adjustmentHistory.push({
                id: adjustment.id,
                timestamp: now(),
                trigger: adjustment.trigger,
                action: adjustment.action
            })
\`\`\`

### Cooldown Check
\`\`\`
function canExecute(adjustment, position):
    lastExec = position.getLastExecution(adjustment.id)
    if not lastExec: return true  // Never executed
    
    cooldownElapsed = (now() - lastExec.timestamp) >= adjustment.coolingPeriod * 60000
    executionsRemaining = adjustment.maxExecutions == null || 
        position.getExecutionCount(adjustment.id) < adjustment.maxExecutions
    
    return cooldownElapsed && executionsRemaining
\`\`\`

---

## Risk Management

### Stop Loss Monitor
\`\`\`
function checkStopLoss(position, marketData, stopLoss):
    currentPnL = position.calculatePnL(marketData)
    
    switch stopLoss.type:
        case "fixed":
            return currentPnL <= -stopLoss.value
        case "trailing":
            peakPnL = position.peakPnL
            trailStop = peakPnL - stopLoss.value
            return currentPnL <= trailStop
        case "time":
            positionAge = now() - position.entryTime
            return positionAge >= stopLoss.value * 60000
    
    return false
\`\`\`

### Circuit Breaker
\`\`\`
function checkCircuitBreaker(strategy, dailyPnL):
    maxLoss = strategy.portfolio.maxCapital * (strategy.portfolio.circuitBreaker / 100)
    return dailyPnL <= -maxLoss
\`\`\`

---

## Exit Logic

### Exit Handler
\`\`\`
function handleExit(strategy, position, marketData):
    if checkCircuitBreaker(strategy, dailyPnL):
        return emergencyExit(position, "CIRCUIT_BREAKER")
    
    if checkStopLoss(position, marketData, strategy.stopLoss):
        return closePosition(position, "STOP_LOSS")
    
    if checkPrimaryExit(strategy.exit, position, marketData):
        return closePosition(position, "PRIMARY_TARGET")
    
    if checkTimeExit(strategy.exit, position):
        return closePosition(position, "TIME_EXIT")
    
    return null  // No exit condition met
\`\`\`

---

## State Machine Integration

### State Transitions
| From | To | Trigger |
|------|----|---------|
| MONITORING | ENTERED | Entry conditions met |
| ENTERED | HEDGED | Hedge executed |
| HEDGED | ADJUSTING | Adjustment trigger fired |
| ADJUSTING | HEDGED | Adjustment complete |
| HEDGED | EXITED | Exit condition met |
| HEDGED | STOPPED | Stop loss hit |
| EXITED | MONITORING | Reset cycle |
| STOPPED | MONITORING | Reset cycle |
| ANY | DISABLED | Circuit breaker |

---

## Error Handling

### Critical Errors (halt strategy)
- Exchange connection lost for >30 seconds
- Margin call received
- Circuit breaker triggered
- Risk limit system failure

### Non-Critical Errors (log and continue)
- Single order rejection (retry)
- Market data delay < 5 seconds
- Greeks calculation timeout

### Retry Policy
- Order rejection: Retry 3 times with exponential backoff (100ms, 500ms, 2s)
- Market data gap: Use last known value for up to 5 seconds
- System error: Log full stack trace, alert operator, continue monitoring

---

## Testing Requirements

### Unit Tests
| Module | Test Cases |
|--------|------------|
| Entry Rules | Each rule type, group logic, edge cases |
| Strike Selection | Each method, gap scenarios, liquidity filters |
| Hedge Engine | Delta calculation, ratio adjustments |
| Risk Monitor | Stop loss triggers, circuit breaker levels |
| Exit Handler | All exit types, priority scenarios |

### Integration Tests
- Full entry-to-exit flow
- Adjustment execution during live position
- Circuit breaker during extreme market conditions
- Multiple concurrent adjustments

### Performance Tests
- Sub-millisecond rule evaluation
- Strike selection under 100ms (including Greeks calculation)
- Order execution under 500ms end-to-end

---

## Performance Considerations

### Optimization Targets
- Rule evaluation: < 100μs per rule (compiled)
- Greeks calculation: < 50ms per option (analytical)
- Full strategy cycle: < 1 second (entry → hedge → monitoring)

### Memory Constraints
- Position state: < 10KB per active strategy
- Market data cache: < 100MB for all monitored underlyings
- Audit log buffer: Flush to DB every 1000 events or 60 seconds

### Concurrency
- Strategy evaluation runs on dedicated thread/worker
- Order execution runs on separate low-latency path
- Risk monitoring has priority over evaluation
- Journal writes are async (non-blocking)
`;

  return {
    filename: `${info.name?.replace(/\s+/g, "-") || "strategy"}-DeveloperLogic.md`,
    content,
    type: "markdown",
    category: "technical",
    description: "Complete technical implementation specifications with pseudocode, architecture, testing requirements, and performance targets.",
  };
}
