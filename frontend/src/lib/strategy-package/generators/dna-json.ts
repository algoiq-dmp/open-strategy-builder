import { StrategyPackageFile } from "../types";
import { Strategy } from "@/types";

export function generateDNAJSON(strategy: Strategy, date: string): StrategyPackageFile {
  const info = strategy.info;
  const version = "v" + (strategy.version || 1);
  const legs = strategy.legs || [];
  const adjustments = strategy.adjustments || [];

  const dna = {
    strategyId: strategy.id || "unknown",
    version: version,
    signature: `OSF-${info.family || "GEN"}-${version}-${date.substring(0, 10)}`,
    hash: generateHash(strategy),
    generatedAt: date,
    composition: {
      family: info.family || "generic",
      totalLegs: legs.length,
      legSignature: legs.map((l: any) => `${l.action || "?"}_${l.side || "?"}_${l.strikeMethod || "?"}`).join("|"),
      marketSignature: (strategy.market?.indices || []).join("_") || "none",
      entryComplexity: (strategy.entryRules?.groups || []).reduce((sum: number, g: any) => sum + (g.rules?.length || 0) + 1, 0),
      strikeMethod: strategy.strike?.type || "none",
      hedgeType: strategy.hedge?.type || "none",
      positionConfig: `${strategy.position?.unit || "? "}_${strategy.position?.value || "?"}`,
      adjustmentSignature: adjustments.map((a: any) => a.type || "?").join("|"),
      stopLossType: strategy.stopLoss?.type || "none",
      exitType: strategy.exit?.type || "none",
      hasCircuitBreaker: (strategy.portfolio?.circuitBreaker || 0) > 0,
      legRelationship: strategy.legRelationship?.type || "none",
      widthConfig: strategy.widthConfig?.type || "none",
    },
    riskFingerprint: {
      maxCapital: strategy.portfolio?.maxCapital || 0,
      maxDelta: strategy.portfolio?.maxDelta || 0,
      circuitBreaker: strategy.portfolio?.circuitBreaker || 0,
      maxDrawdown: 0,
      stopLossValue: strategy.stopLoss?.value || 0,
      emergencyStop: strategy.stopLoss?.emergencyStop || 0,
      totalAdjustments: adjustments.length,
    },
    checksum: {
      algorithm: "simple-concat",
      value: Array.from(strategy.id || date).reduce((acc: number, c: string) => acc + c.charCodeAt(0), 0).toString(16),
    },
  };

  const content = JSON.stringify(dna, null, 2);

  return {
    filename: `${info.name?.replace(/\s+/g, "-") || "strategy"}-DNA.json`,
    content,
    type: "json",
    category: "machine",
    description: "Strategy DNA with composition signature, risk fingerprint, and checksum for identity verification.",
  };
}

function generateHash(strategy: Strategy): string {
  const components = [
    strategy.id || "",
    strategy.version || "",
    (strategy.legs || []).map((l: any) => l.action + l.side + l.strikeMethod).join(""),
    (strategy.market?.indices || []).join(""),
    strategy.strike?.type || "",
    strategy.hedge?.type || "",
  ];
  const raw = components.join("|");
  let hash = 0;
  for (let i = 0; i < raw.length; i++) {
    const char = raw.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash |= 0;
  }
  return `0x${Math.abs(hash).toString(16).padStart(8, "0")}`;
}
