import { Strategy } from "@/types";
import { ParsedDNAJSON, CompilerError } from "../types";

/**
 * Recompute the DNA hash using the same algorithm as the package generator.
 * Matches the logic in generators/dna-json.ts.
 */
export function recomputeHash(strategy: Strategy): string {
  const components = [
    strategy.id || "",
    String(strategy.version || ""),
    (strategy.legs || []).map((l) => l.action + l.side + l.strikeMethod).join(""),
    (strategy.market?.indices || []).join(""),
    strategy.strike?.type || "",
    strategy.hedge?.type || "",
  ];
  const raw = components.join("|");
  let hash = 0;
  for (let i = 0; i < raw.length; i++) {
    const char = raw.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return `0x${Math.abs(hash).toString(16).padStart(8, "0")}`;
}

/**
 * Recompute hash from a parsed strategy JSON (Strategy.json).
 */
export function recomputeHashFromJSON(legs: { action?: string; side?: string; strikeMethod?: string }[], marketIndices: string[], strikeType: string, hedgeType: string, strategyId: string, version: string | number): string {
  const versionStr = String(version || "").replace(/^v/, "");
  const components = [
    strategyId || "",
    versionStr,
    legs.map((l) => (l.action || "") + (l.side || "") + (l.strikeMethod || "")).join(""),
    marketIndices.join(""),
    strikeType || "",
    hedgeType || "",
  ];
  const raw = components.join("|");
  let hash = 0;
  for (let i = 0; i < raw.length; i++) {
    const char = raw.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return `0x${Math.abs(hash).toString(16).padStart(8, "0")}`;
}

export interface DNAValidationResult {
  match: boolean;
  recomputedHash: string;
  dnaHash: string;
  errors: CompilerError[];
}

/**
 * Validate that DNA.json hash matches the recomputed hash from strategy config.
 */
export function validateDNAHash(
  dna: ParsedDNAJSON,
  strategyId: string,
  version: string | number,
  legs: { action?: string; side?: string; strikeMethod?: string }[],
  marketIndices: string[],
  strikeType: string,
  hedgeType: string
): DNAValidationResult {
  const errors: CompilerError[] = [];
  const recomputedHash = recomputeHashFromJSON(
    legs,
    marketIndices,
    strikeType,
    hedgeType,
    strategyId,
    version
  );
  const dnaHash = dna.hash;
  const match = recomputedHash === dnaHash;

  if (!match) {
    errors.push({
      code: "DNA_HASH_MISMATCH",
      message: `DNA hash mismatch: expected '${recomputedHash}' but found '${dnaHash}' in DNA.json`,
      file: "DNA.json",
      severity: "error",
    });
  }

  return { match, recomputedHash, dnaHash, errors };
}

/**
 * Validate DNA leg count against provided leg array.
 */
export function validateDNALegCount(
  dna: ParsedDNAJSON,
  actualLegCount: number
): CompilerError[] {
  const errors: CompilerError[] = [];
  if (dna.composition.totalLegs !== actualLegCount) {
    errors.push({
      code: "LEG_COUNT_MISMATCH",
      message: `DNA leg count (${dna.composition.totalLegs}) does not match actual leg count (${actualLegCount})`,
      file: "DNA.json",
      severity: "error",
    });
  }
  return errors;
}
