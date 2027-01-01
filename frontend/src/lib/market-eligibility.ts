import type { ExpiryType, MarketCondition, MarketIndex } from "@/types";

export const MARKET_INDICES: MarketIndex[] = [
  "NIFTY",
  "BANKNIFTY",
  "FINNIFTY",
  "SENSEX",
  "BANKEX",
];

export const EXPIRY_TYPES: ExpiryType[] = ["WEEKLY", "MONTHLY", "QUARTERLY"];

export const MARKET_CONDITIONS: { value: MarketCondition; label: string }[] = [
  { value: "TRENDING", label: "Trending" },
  { value: "RANGE_BOUND", label: "Range Bound" },
  { value: "VOLATILE", label: "Volatile" },
  { value: "GAP", label: "Gap" },
  { value: "IV_CRUSH", label: "IV Crush" },
  { value: "IV_EXPANSION", label: "IV Expansion" },
  { value: "EXPIRY", label: "Expiry" },
  { value: "BUDGET", label: "Budget" },
  { value: "RBI", label: "RBI" },
  { value: "RESULT", label: "Result" },
  { value: "FED", label: "FED" },
  { value: "HOLIDAY", label: "Holiday" },
  { value: "ZERO_DTE", label: "Zero DTE" },
  { value: "AI_SUGGESTED", label: "AI Suggested" },
];

export const MARKET_CONDITION_VALUES = new Set<MarketCondition>(
  MARKET_CONDITIONS.map((c) => c.value),
);
export const MARKET_INDEX_VALUES = new Set<MarketIndex>(MARKET_INDICES);
export const EXPIRY_TYPE_VALUES = new Set<ExpiryType>(EXPIRY_TYPES);
