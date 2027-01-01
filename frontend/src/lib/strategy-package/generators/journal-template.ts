import { StrategyPackageFile } from "../types";
import { Strategy } from "@/types";

export function generateJournalTemplate(strategy: Strategy, date: string): StrategyPackageFile {
  const info = strategy.info;
  const content = `# Trade Journal Template: ${info.name}

## Overview
Standard trade journal template for logging individual trade executions, adjustments, and post-trade analysis. This template is used by operators to record all trade activity.

## Version
${"v" + (strategy.version || 1)} | Generated: ${date}

---

## Trade Entry Log

**Date**: _______________
**Operator**: _______________
**Strategy Version**: ${"v" + (strategy.version || 1)}

### Pre-Trade Verification
- [ ] Market conditions verified
- [ ] Eligibility rules passed
- [ ] Risk limits confirmed
- [ ] Margin availability confirmed
- [ ] Entry signal confirmed

### Entry Execution

| Field | Value |
|-------|-------|
| **Timestamp** | _______________ |
| **Underlying** | ${strategy.market?.indices?.join(", ") || "_______________"} |
| **Spot Price** | _______________ |
| **Implied Volatility** | _______________ |

#### Leg Entry Details

| Leg | Action | Strike | Qty | Price | Premium | Delta | Gamma | Theta | Vega |
|-----|--------|--------|-----|-------|---------|-------|-------|-------|------|
| 1 | | | | | | | | | |
| 2 | | | | | | | | | |
| 3 | | | | | | | | | |
| 4 | | | | | | | | | |

**Total Premium Paid/Received**: _______________
**Net Delta**: _______________
**Net Gamma**: _______________
**Net Theta**: _______________
**Net Vega**: _______________

---

## Adjustment Log

| # | Time | Trigger | Action | Details | Premium Impact |
|---|------|---------|--------|---------|----------------|
| 1 | | | | | |
| 2 | | | | | |
| 3 | | | | | |
| 4 | | | | | |
| 5 | | | | | |

---

## Exit Log

| Field | Value |
|-------|-------|
| **Exit Timestamp** | _______________ |
| **Exit Reason** | □ Primary Target □ Stop Loss □ Time Exit □ Circuit Breaker □ Manual |
| **Exit Price** | _______________ |
| **Exit Premium** | _______________ |
| **Slippage** | _______________ |
| **Total PnL** | _______________ |
| **ROI %** | _______________ |
| **Holding Period** | _______________ |

### Greeks at Exit
| Greek | Value |
|-------|-------|
| **Delta** | |
| **Gamma** | |
| **Theta** | |
| **Vega** | |

---

## Post-Trade Analysis

### Performance Metrics
| Metric | Value |
|--------|-------|
| **Gross PnL** | |
| **Net PnL** (after costs) | |
| **Max Favorable Excursion** | |
| **Max Adverse Excursion** | |
| **Sharpe Ratio** | |
| **Profit Factor** | |

### Execution Quality
- Entry Slippage: _______________
- Exit Slippage: _______________
- Fill Rate: _______________
- Price Improvement: _______________

### Notes & Observations

**Market Context**:
_______________

**What Worked Well**:
_______________

**What Could Be Improved**:
_______________

**AI Analysis**:
_______________

**Lessons Learned**:
_______________

---

## Automated Data Capture (system-filled)

| Field | Data |
|-------|------|
| **Strategy ID** | ${strategy.id || "N/A"} |
| **Execution ID** | Auto-generated |
| **Compliance Check** | Auto-verified |
| **Audit Trail ID** | Auto-assigned |
| **Timestamp (UTC)** | Auto-logged |
`;

  return {
    filename: `${info.name?.replace(/\s+/g, "-") || "strategy"}-JournalTemplate.md`,
    content,
    type: "markdown",
    category: "business",
    description: "Standard trade journal template for logging entry, adjustments, exit, and post-trade analysis.",
  };
}
