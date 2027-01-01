import { CompilerError, ParsedStrategyMD, ParsedStrategyJSON, ParsedDNAJSON, LegCountDetail } from "../types";

export interface ConsistencyResult {
  consistent: boolean;
  errors: CompilerError[];
  warnings: string[];
  legCountDetails: LegCountDetail[];
  legCountMatch: boolean;
}

/**
 * Check consistency across all parsed package files.
 */
export function checkConsistency(
  md: ParsedStrategyMD | null,
  json: ParsedStrategyJSON | null,
  dna: ParsedDNAJSON | null
): ConsistencyResult {
  const errors: CompilerError[] = [];
  const warnings: string[] = [];
  const legCountDetails: LegCountDetail[] = [];
  let legCountMatch = true;

  // Collect leg counts from each source
  if (md) {
    legCountDetails.push({ source: "Strategy.md", count: md.legs.length });
  }
  if (json) {
    legCountDetails.push({ source: "Strategy.json", count: json.legs.length });
  }
  if (dna) {
    legCountDetails.push({ source: "DNA.json", count: dna.composition.totalLegs });
  }

  // Check leg count consistency
  const counts = legCountDetails.map((d) => d.count);
  if (counts.length >= 2) {
    const unique = new Set(counts);
    if (unique.size > 1) {
      legCountMatch = false;
      errors.push({
        code: "LEG_COUNT_MISMATCH",
        message: `Leg count mismatch across files: ${legCountDetails.map((d) => `${d.source}=${d.count}`).join(", ")}`,
        severity: "error",
      });
    }
  }

  // Check family consistency
  if (md && json) {
    const mdFamily = md.family.toLowerCase().replace(/\s+/g, "_");
    const jsonFamily = json.family.toLowerCase();
    if (mdFamily && jsonFamily && mdFamily !== jsonFamily) {
      warnings.push(
        `Family mismatch: Strategy.md says '${md.family}' but Strategy.json says '${json.family}'`
      );
    }
  }

  if (dna && json) {
    const dnaFamily = dna.composition.family.toLowerCase().replace(/\s+/g, "_");
    const jsonFamily = json.family.toLowerCase();
    if (dnaFamily && jsonFamily && dnaFamily !== jsonFamily) {
      warnings.push(
        `Family mismatch: DNA.json says '${dna.composition.family}' but Strategy.json says '${json.family}'`
      );
    }
  }

  // Check version consistency
  if (md && json) {
    if (md.version && json.version && md.version !== json.version) {
      warnings.push(
        `Version mismatch: Strategy.md says '${md.version}' but Strategy.json says '${json.version}'`
      );
    }
  }

  if (dna && json) {
    if (dna.version && json.version && dna.version !== json.version) {
      warnings.push(
        `Version mismatch: DNA.json says '${dna.version}' but Strategy.json says '${json.version}'`
      );
    }
  }

  // Check strategy name consistency
  if (md && json) {
    if (md.name && json.name && md.name.toLowerCase() !== json.name.toLowerCase()) {
      warnings.push(
        `Name mismatch: Strategy.md says '${md.name}' but Strategy.json says '${json.name}'`
      );
    }
  }

  // Warn if DNA is missing
  if (!dna) {
    warnings.push("DNA.json not found in package — DNA validation skipped");
  }

  // Warn if Strategy.json is missing
  if (!json) {
    errors.push({
      code: "FILE_NOT_FOUND",
      message: "Strategy.json not found in package — cannot compile",
      severity: "error",
    });
  }

  return {
    consistent: errors.length === 0,
    errors,
    warnings,
    legCountDetails,
    legCountMatch,
  };
}
