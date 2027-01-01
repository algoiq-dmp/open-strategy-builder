import { ParsedDNAJSON, CompilerError } from "../types";

export interface ParseDNAResult {
  data: ParsedDNAJSON | null;
  errors: CompilerError[];
}

export function parseDNAJSON(content: string, filename: string): ParseDNAResult {
  const errors: CompilerError[] = [];
  let raw: Record<string, unknown>;

  try {
    raw = JSON.parse(content);
  } catch {
    errors.push({
      code: "INVALID_JSON",
      message: `Failed to parse ${filename} as JSON`,
      file: filename,
      severity: "error",
    });
    return { data: null, errors };
  }

  if (typeof raw !== "object" || raw === null) {
    errors.push({
      code: "SCHEMA_VIOLATION",
      message: `${filename} must be a JSON object`,
      file: filename,
      severity: "error",
    });
    return { data: null, errors };
  }

  const requiredFields = ["strategyId", "version", "hash", "composition"];
  for (const field of requiredFields) {
    if (raw[field] === undefined || raw[field] === null) {
      errors.push({
        code: "MISSING_FIELD",
        message: `Required field '${field}' missing from ${filename}`,
        file: filename,
        severity: "error",
      });
    }
  }

  const composition = (raw.composition || {}) as Record<string, unknown>;

  const data: ParsedDNAJSON = {
    strategyId: String(raw.strategyId || ""),
    version: String(raw.version || ""),
    signature: String(raw.signature || ""),
    hash: String(raw.hash || ""),
    generatedAt: String(raw.generatedAt || ""),
    composition: {
      family: String(composition.family || ""),
      totalLegs: Number(composition.totalLegs || 0),
      legSignature: String(composition.legSignature || ""),
      strikeMethod: String(composition.strikeMethod || ""),
      ...composition,
    },
    riskFingerprint: (raw.riskFingerprint as Record<string, unknown>) || {},
    checksum: {
      algorithm: String(((raw.checksum as Record<string, unknown>)?.algorithm) || ""),
      value: String(((raw.checksum as Record<string, unknown>)?.value) || ""),
    },
  };

  return { data, errors };
}
