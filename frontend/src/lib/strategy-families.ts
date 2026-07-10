import { StrategyFamily, StrategyFamilyDefinition } from "@/types";

export const strategyFamilies: StrategyFamilyDefinition[] = [
  {
    id: "SHORT_STRADDLE",
    label: "Short Straddle",
    description: "Sell ATM Call + Sell ATM Put — classic volatility sell",
    icon: "straddle",
    supported: true,
    defaultLegs: [
      { action: "SELL", side: "CE", strikeMethod: "ATM", strikeDistance: 0, quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, description: "Sell ATM Call" },
      { action: "SELL", side: "PE", strikeMethod: "ATM", strikeDistance: 0, quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, description: "Sell ATM Put" },
    ],
  },
  {
    id: "LONG_STRADDLE",
    label: "Long Straddle",
    description: "Buy ATM Call + Buy ATM Put — directional volatility buy",
    icon: "long-straddle",
    supported: true,
    defaultLegs: [
      { action: "BUY", side: "CE", strikeMethod: "ATM", strikeDistance: 0, quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, description: "Buy ATM Call" },
      { action: "BUY", side: "PE", strikeMethod: "ATM", strikeDistance: 0, quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, description: "Buy ATM Put" },
    ],
  },
  {
    id: "SHORT_STRANGLE",
    label: "Short Strangle",
    description: "Sell OTM Call + Sell OTM Put — wider volatility sell",
    icon: "strangle",
    supported: true,
    defaultLegs: [
      { action: "SELL", side: "CE", strikeMethod: "OTM", strikeDistance: 1, quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, description: "Sell OTM Call" },
      { action: "SELL", side: "PE", strikeMethod: "OTM", strikeDistance: 1, quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, description: "Sell OTM Put" },
    ],
  },
  {
    id: "LONG_STRANGLE",
    label: "Long Strangle",
    description: "Buy OTM Call + Buy OTM Put — directional volatility buy (wider)",
    icon: "long-strangle",
    supported: true,
    defaultLegs: [
      { action: "BUY", side: "CE", strikeMethod: "OTM", strikeDistance: 1, quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, description: "Buy OTM Call" },
      { action: "BUY", side: "PE", strikeMethod: "OTM", strikeDistance: 1, quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, description: "Buy OTM Put" },
    ],
  },
  {
    id: "CUSTOM",
    label: "Custom Strategy",
    description: "Start from scratch — define your own legs manually",
    icon: "custom",
    supported: true,
    defaultLegs: [],
  },
  {
    id: "IRON_FLY",
    label: "Iron Fly",
    description: "Bear Call + Bull Put at same strike — defined risk",
    icon: "iron-fly",
    supported: false,
    defaultLegs: [],
  },
  {
    id: "IRON_CONDOR",
    label: "Iron Condor",
    description: "Bear Call Spread + Bull Put Spread — defined risk range",
    icon: "iron-condor",
    supported: false,
    defaultLegs: [],
  },
  {
    id: "BUTTERFLY",
    label: "Butterfly",
    description: "Long ATM + Short OTM/ITM — defined risk volatility play",
    icon: "butterfly",
    supported: false,
    defaultLegs: [],
  },
  {
    id: "CALENDAR",
    label: "Calendar Spread",
    description: "Same strike, different expiry — time decay capture",
    icon: "calendar",
    supported: false,
    defaultLegs: [],
  },
  {
    id: "RATIO_SPREAD",
    label: "Ratio Spread",
    description: "Unequal leg quantities — premium collection with risk",
    icon: "ratio",
    supported: false,
    defaultLegs: [],
  },
  {
    id: "DIAGONAL",
    label: "Diagonal Spread",
    description: "Different strikes + different expiries — advanced",
    icon: "diagonal",
    supported: false,
    defaultLegs: [],
  },
  {
    id: "CUSTOM_MULTI_LEG",
    label: "Custom Multi-Leg",
    description: "Unlimited legs, full control over every parameter",
    icon: "multi-leg",
    supported: false,
    defaultLegs: [],
  },
];

export function getDefaultLegsForFamily(family: StrategyFamily) {
  const def = strategyFamilies.find((f) => f.id === family);
  if (!def) return [];

  let legNum = 0;
  return def.defaultLegs.map((tpl) => ({
    id: `leg-${Date.now()}-${legNum}`,
    legNumber: ++legNum,
    action: tpl.action,
    side: tpl.side,
    strikeMethod: tpl.strikeMethod,
    strikeDistance: tpl.strikeDistance,
    expiry: "WEEKLY" as const,
    quantity: tpl.quantity,
    lotRatio: tpl.lotRatio,
    hedgeEnabled: tpl.hedgeEnabled,
    adjustmentAllowed: tpl.adjustmentAllowed,
    independentStop: false,
    independentExit: false,
    enabled: true,
  }));
}

export function generateLegDescription(leg: { action: string; side: string; strikeMethod: string; strikeDistance: number; quantity: number }) {
  const dist = leg.strikeDistance > 0 ? ` ${leg.strikeDistance} Strike OTM` : "";
  return `${leg.action} ${leg.side} ${leg.strikeMethod}${dist}`;
}
