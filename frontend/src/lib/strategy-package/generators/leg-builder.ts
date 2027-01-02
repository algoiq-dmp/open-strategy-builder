import { StrategyPackageFile } from "../types";
import { Strategy } from "@/types";

function describeLegStrikeMethod(leg: any, strategy: Strategy): string {
  const method = leg.strikeMethod;
  const offset = leg.strikeOffset || strategy.strike?.offset || "N";
  const deltaTarget = leg.deltaTarget;
  const customStrike = leg.customStrike;

  switch (method) {
    case "ATM":
      return "- **ATM (At-The-Money)**: Strike closest to current spot price. Delta ~ +/-0.50 for options. Highest time premium and vega exposure.";
    case "OTM":
      return "- **OTM (Out-of-The-Money)**: Strike selected " + offset + " steps away from ATM. Lower premium cost, higher directional exposure.";
    case "ITM":
      return "- **ITM (In-The-Money)**: Strike selected " + offset + " steps into the money. Higher premium cost, higher intrinsic value.";
    case "delta":
      return "- **Delta-Based**: Strike targeting a specific delta of " + (deltaTarget || "N/A") + ". Enables precise Greeks-based strike selection.";
    case "custom":
      return "- **Custom**: " + (customStrike || "N/A");
    default:
      return "- **Default method**: " + (method || "N/A");
  }
}

export function generateLegBuilder(strategy: Strategy, date: string): StrategyPackageFile {
  const info = strategy.info;
  const content = "# Leg Builder: " + info.name + "\n\n"
    + "## Overview\n"
    + "Detailed breakdown of all strategy legs, including strike selection methodology, quantity assignment, and premium calculations.\n\n"
    + "## Version\n"
    + ("v" + (strategy.version || 1)) + " | Generated: " + date + "\n\n"
    + "## Leg Relationship\n"
    + "- **Type**: " + (strategy.legRelationship?.type || "Not configured") + "\n"
    + "- **Description**: " + describeLegRelationship(strategy.legRelationship?.type) + "\n"
    + "- **Width Config**: " + (strategy.widthConfig?.type || "Not configured") + "\n\n"
    + "## Individual Leg Specification\n\n"
    + ((strategy.legs || []).map((leg: any, i: number) => {
        return "### Leg " + (i + 1) + ": " + leg.action + " " + leg.side + "\n\n"
          + "| Parameter | Value |\n"
          + "|-----------|-------|\n"
          + "| **Action** | " + (leg.action || "N/A") + " |\n"
          + "| **Side** | " + (leg.side || "N/A") + " |\n"
          + "| **Instrument** | " + (leg.instrument || "N/A") + " |\n"
          + "| **Quantity** | " + (leg.quantity || "N/A") + " |\n"
          + "| **Strike Method** | " + (leg.strikeMethod || "N/A") + " |\n"
          + "| **Strike Offset** | " + (leg.strikeOffset || "N/A") + " |\n"
          + "| **Premium** | " + (leg.premium || "N/A") + " |\n"
          + "| **Expiry Preference** | " + (leg.expiry || "Default") + " |\n"
          + "| **Delta Target** | " + (leg.deltaTarget || "N/A") + " |\n"
          + "| **Custom Tag** | " + (leg.tag || "N/A") + " |\n\n"
          + "#### Strike Selection Details for Leg " + (i + 1) + "\n"
          + describeLegStrikeMethod(leg, strategy) + "\n\n"
          + "#### Risk Contribution of Leg " + (i + 1) + "\n"
          + (leg.action === "BUY"
            ? "- **Long Premium Paid**: Initial debit. Max loss = premium paid. Theta-negative (time decay works against)."
            : "- **Short Premium Received**: Initial credit. Max loss = unlimited (if naked). Theta-positive (time decay works for).")
          + "\n"
          + "- **Directional Bias**: " + (leg.side === "CALL" ? "Bullish" : leg.side === "PUT" ? "Bearish" : "Neutral") + "\n";
      }).join("\n---\n") || "No legs configured.") + "\n\n"
    + "## Combined Greeks Estimation\n\n"
    + "| Greek | Estimated Value | Description |\n"
    + "|-------|----------------|-------------|\n"
    + "| **Net Delta** | Sum of leg deltas | Directional exposure per point move |\n"
    + "| **Net Gamma** | Sum of leg gammas | Rate of delta change per point move |\n"
    + "| **Net Theta** | Sum of leg thetas | Time decay per day |\n"
    + "| **Net Vega** | Sum of leg vegas | Volatility exposure per 1% vol change |\n\n"
    + "## Strike Calculation Methodology\n\n"
    + "### ATP (Absolute Trading Parameters)\n"
    + "- **ATM Definition**: The strike with the smallest absolute difference between strike price and underlying spot price\n"
    + "- **OTM Selection**: Moving " + (strategy.strike?.offset || "N") + " strikes away from ATM in the direction that makes the option cheaper\n"
    + "- **ITM Selection**: Moving " + (strategy.strike?.offset || "N") + " strikes away from ATM in the direction that increases intrinsic value\n\n"
    + "### Width Configuration\n"
    + describeWidthConfig(strategy.widthConfig?.type) + "\n";

  return {
    filename: (info.name?.replace(/\s+/g, "-") || "strategy") + "-LegBuilder.md",
    content,
    type: "markdown",
    category: "technical",
    description: "Detailed leg builder specification with per-leg strike methodology, Greeks contribution, and width configuration.",
  };
}

function describeLegRelationship(type: string | undefined): string {
  switch (type) {
    case "vertical": return "Vertical spread between two strikes on the same underlying";
    case "calendar": return "Calendar spread using different expiries";
    case "diagonal": return "Diagonal spread varying both strike and expiry";
    case "custom": return "Custom-defined leg relationship";
    default: return "Standard multi-leg configuration";
  }
}

function describeWidthConfig(type: string | undefined): string {
  switch (type) {
    case "fixed": return "- **Fixed Width**: Leg strikes maintain a constant distance between them regardless of spot movement";
    case "dynamic": return "- **Dynamic Width**: Strike widths adjust based on volatility regime (wider in high vol, tighter in low vol)";
    case "delta": return "- **Delta-Based Width**: Width determined by target delta values for each leg";
    default: return "- **Custom Width**: Width determined by user-defined rules";
  }
}
