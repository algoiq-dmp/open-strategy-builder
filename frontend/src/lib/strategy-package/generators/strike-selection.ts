import { StrategyPackageFile } from "../types";
import { Strategy } from "@/types";

export function generateStrikeSelection(strategy: Strategy, date: string): StrategyPackageFile {
  const info = strategy.info;
  const content = `# Strike Selection: ${info.name}

## Overview
Defines the methodology for selecting option strikes for this strategy. The strike selection process determines which specific strike prices are used for each leg of the strategy.

## Version
${"v" + (strategy.version || 1)} | Generated: ${date}

## Primary Strike Method
- **Method**: ${strategy.strike?.type || "Not configured"}

### Method Details

${describeStrikeMethod(strategy.strike?.type)}

## Offset Configuration
- **Offset**: ${strategy.strike?.offset ?? "0"} strikes from ATM
- **Direction**: ${strategy.strike?.offset && parseInt(String(strategy.strike?.offset)) > 0 ? "OTM direction (away from money)" : strategy.strike?.offset && parseInt(String(strategy.strike?.offset)) < 0 ? "ITM direction (into the money)" : "ATM (no offset)"}

## Search Parameters


## Width Configuration
- **Type**: ${strategy.widthConfig?.type || "Not configured"}
${describeWidthConfig(strategy.widthConfig?.type, strategy.widthConfig)}

## Strike Selection Algorithm

\`\`\`
1. Identify underlying asset and expiry
2. Determine ATM strike (closest to current spot)
3. Apply offset: targetStrike = ATM ${strategy.strike?.offset ? `± ${strategy.strike?.offset}` : "+ 0"} strikes
4. Filter available strikes:
   - Must have sufficient liquidity (volume + OI)
   - Must be within search depth
   - Must respect strike interval
5. Verify Greeks targets (if delta-based)
6. Return strike candidate for each leg
\`\`\`

## Edge Cases and Error Handling

| Scenario | Behavior |
|----------|----------|
| **Strike not available** (e.g., holiday) | Select nearest available strike |
| **Insufficient liquidity** | Expand search by 1 interval, retry up to 3 times |
| **Spot price gap** (overnight/event) | Recalculate ATM based on new spot, re-run algorithm |
| **Expiry not found** | Fall back to next available expiry |
| **All strikes filtered out** | Skip entry, log error, alert operator |

## Per-Leg Strike Configuration
${(strategy.legs || []).map((leg: any, i: number) => `### Leg ${i + 1}: ${leg.action} ${leg.side}
- **Strike Method**: ${leg.strikeMethod || "Inherited from global"}
- **Strike Offset**: ${leg.strikeOffset || "Inherited from global"}
- **Delta Target**: ${leg.deltaTarget || "N/A"}
`).join("\n") || "No legs configured to show per-leg strike details."}
`;

  return {
    filename: `${info.name?.replace(/\s+/g, "-") || "strategy"}-StrikeSelection.md`,
    content,
    type: "markdown",
    category: "technical",
    description: "Strike selection methodology with algorithm, edge cases, and per-leg configuration.",
  };
}

function describeStrikeMethod(method: string | undefined): string {
  switch (method?.toLowerCase()) {
    case "atm":
      return `**ATM (At-The-Money)**: Selects the strike price closest to the current underlying spot price. This method maximizes time premium and vega exposure. Ideal for volatility-focused strategies and neutral outlooks.

**Characteristics:**
- Delta: ≈ ±0.50 for options
- Highest time premium (theta decay)
- Highest vega exposure
- Most liquid strikes typically`;
    case "otm":
      return `**OTM (Out-of-The-Money)**: Selects strikes away from ATM in the direction that makes the option cheaper (calls above spot, puts below spot). Lower premium cost with higher directional leverage.

**Characteristics:**
- Lower absolute delta
- Lower premium outlay
- Higher percentage returns on directional moves
- Less vega exposure
- Skew-sensitive pricing`;
    case "itm":
      return `**ITM (In-The-Money)**: Selects strikes into the money (calls below spot, puts above spot). Higher intrinsic value with lower time premium percentage.

**Characteristics:**
- Delta closer to ±1.0
- Higher premium cost
- Lower time decay risk (as % of premium)
- Higher capital requirement
- Better for hedging applications`;
    case "delta":
      return `**Delta-Based**: Selects strikes that match a target delta value. This is the most precise method for Greeks-targeted strategies.

**Characteristics:**
- Greeks-predictable strike selection
- Consistent risk profile across market moves
- Requires accurate Greeks calculation
- Computationally more intensive`;
    default:
      return `**${method || "Not specified"}**: Standard strike selection method. Refer to global configuration for details.`;
  }
}

function describeWidthConfig(type: string | undefined, config: any): string {
  switch (type?.toLowerCase()) {
    case "fixed":
      return `**Fixed Width**: Leg strikes maintain a constant distance between them. The spread width does not change with spot movement.

- **Width**: ${config?.width || "N/A"} points`;
    case "dynamic":
      return `**Dynamic Width**: Strike widths adjust based on market volatility conditions.

- **Base Width**: ${config?.baseWidth || "N/A"}
- **Volatility Adjustment**: Width expands in high IV, contracts in low IV`;
    case "delta":
      return `**Delta-Based Width**: Width determined by target delta values for each leg.

- **Target Deltas**: ${config?.targetDeltas || "N/A"}`;
    default:
      return `**${type || "Not specified"}**: Standard width configuration.`;
  }
}
