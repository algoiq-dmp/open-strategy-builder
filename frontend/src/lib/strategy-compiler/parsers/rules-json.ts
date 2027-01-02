import { RuleGroup, EntryRules } from "@/types";
import { CompilerError } from "../types";

export interface ParsedRules {
  entryRules: EntryRules | null;
  exitRules: Record<string, unknown> | null;
  riskRules: Record<string, unknown> | null;
  errors: CompilerError[];
}

export function parseRulesJSON(
  files: { filename: string; content: string }[]
): ParsedRules {
  const errors: CompilerError[] = [];
  let entryRules: EntryRules | null = null;
  let exitRules: Record<string, unknown> | null = null;
  let riskRules: Record<string, unknown> | null = null;

  for (const file of files) {
    const lower = file.filename.toLowerCase();
    if (lower.includes("entryrule") && lower.endsWith(".json")) {
      const result = parseEntryRulesJSON(file.content, file.filename);
      if (result.data) entryRules = result.data;
      errors.push(...result.errors);
    } else if (lower.includes("exitlogic") && lower.endsWith(".json")) {
      const result = parseGenericRulesJSON(file.content, file.filename);
      if (result.data) exitRules = result.data;
      errors.push(...result.errors);
    } else if (lower.includes("riskrule") && lower.endsWith(".json")) {
      const result = parseGenericRulesJSON(file.content, file.filename);
      if (result.data) riskRules = result.data;
      errors.push(...result.errors);
    }
  }

  return { entryRules, exitRules, riskRules, errors };
}

function parseEntryRulesJSON(
  content: string,
  filename: string
): { data: EntryRules | null; errors: CompilerError[] } {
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

  const groups = (raw.groups as RuleGroup[]) || [];
  const maxRules = typeof raw.maxRules === "number" ? raw.maxRules : 0;

  const data: EntryRules = { groups, maxRules };

  return { data, errors };
}

function parseGenericRulesJSON(
  content: string,
  filename: string
): { data: Record<string, unknown> | null; errors: CompilerError[] } {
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

  return { data: raw, errors };
}

/**
 * Extract entry/exit/risk rules from a parsed StrategyJSON object.
 */
export function extractRulesFromStrategyJSON(strategyJSON: Record<string, unknown>): ParsedRules {
  const errors: CompilerError[] = [];

  const entryRules = (strategyJSON.entryRules as EntryRules) || null;
  const exitRules = (strategyJSON.exit as Record<string, unknown>) || null;
  const riskRules = {
    stopLoss: strategyJSON.stopLoss || null,
    portfolio: strategyJSON.portfolio || null,
    eligibility: strategyJSON.eligibility || null,
  };

  return { entryRules, exitRules, riskRules, errors };
}

/**
 * Validate that a RuleGroup is structurally sound.
 */
export function validateRuleGroup(group: RuleGroup, path: string): CompilerError[] {
  const errors: CompilerError[] = [];

  if (!group.id) {
    errors.push({
      code: "MISSING_FIELD",
      message: `Rule group at ${path} is missing 'id'`,
      severity: "warning",
    });
  }

  if (!group.operator || !["AND", "OR", "NOT"].includes(group.operator)) {
    errors.push({
      code: "INVALID_TYPE",
      message: `Rule group at ${path} has invalid operator '${group.operator}'`,
      severity: "error",
    });
  }

  if (!Array.isArray(group.rules)) {
    errors.push({
      code: "INVALID_TYPE",
      message: `Rule group at ${path} must have a 'rules' array`,
      severity: "error",
    });
  }

  return errors;
}
