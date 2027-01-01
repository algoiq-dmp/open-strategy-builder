import { ParsedStrategyMD, ParsedMDLeg, CompilerError } from "../types";

export interface ParseMDResult {
  data: ParsedStrategyMD | null;
  errors: CompilerError[];
}

export function parseStrategyMarkdown(content: string, filename: string): ParseMDResult {
  const errors: CompilerError[] = [];
  const lines = content.split("\n");

  const data: ParsedStrategyMD = {
    name: "",
    family: "",
    description: "",
    objective: "",
    version: "",
    riskProfile: "",
    owner: "",
    status: "",
    generatedAt: "",
    indices: [],
    expiry: [],
    positionValue: "",
    positionUnit: "",
    legRelationshipType: "",
    widthConfigType: "",
    legs: [],
    entryRuleGroupCount: 0,
    strikeMethod: "",
    hedgeType: "",
    stopLossType: "",
    exitType: "",
    adjustmentsCount: 0,
  };

  // Extract name from first heading
  const h1Match = content.match(/^#\s+(.+)$/m);
  if (h1Match) {
    data.name = h1Match[1].trim();
  } else {
    errors.push({
      code: "MISSING_FIELD",
      message: "Strategy name not found (expected # heading)",
      file: filename,
      severity: "warning",
    });
  }

  // Extract version
  const versionMatch = content.match(/## Version\n(.+)$/m);
  if (versionMatch) {
    data.version = versionMatch[1].trim();
  }

  // Parse metadata table
  const tableRows = extractTableRows(content);
  for (const row of tableRows) {
    const key = row[0]?.toLowerCase().replace(/\*\*/g, "").trim();
    const value = row[1]?.replace(/\*\*/g, "").trim();
    if (!key || !value) continue;

    if (key.includes("strategy family")) data.family = value;
    else if (key.includes("risk profile")) data.riskProfile = value;
    else if (key.includes("objective")) data.objective = value;
    else if (key.includes("owner")) data.owner = value;
    else if (key.includes("generated")) data.generatedAt = value;
    else if (key.includes("status")) data.status = value;
  }

  // Description section
  const descMatch = content.match(/## Description\n([\s\S]*?)(?=\n## |$)/);
  if (descMatch) {
    data.description = descMatch[1].trim();
  }

  // Objective section
  const objMatch = content.match(/## Objective\n([\s\S]*?)(?=\n## |$)/);
  if (objMatch) {
    data.objective = objMatch[1].trim() || data.objective;
  }

  // Market indices
  const indicesMatch = content.match(/\*\*Indices\*\*:\s*(.+)/);
  if (indicesMatch) {
    const raw = indicesMatch[1].trim();
    if (raw && !raw.toLowerCase().includes("not configured")) {
      data.indices = raw.split(",").map((s) => s.trim()).filter(Boolean);
    }
  }

  // Expiry
  const expiryMatch = content.match(/\*\*Expiry Preference\*\*:\s*(.+)/);
  if (expiryMatch) {
    const raw = expiryMatch[1].trim();
    if (raw && !raw.toLowerCase().includes("not configured")) {
      data.expiry = raw.split(",").map((s) => s.trim()).filter(Boolean);
    }
  }

  // Position
  const posValueMatch = content.match(/\*\*Position Value\*\*:\s*(.+)/);
  if (posValueMatch) {
    data.positionValue = posValueMatch[1].trim();
  }
  const posUnitMatch = content.match(/\*\*Position Unit\*\*:\s*(.+)/);
  if (posUnitMatch) {
    data.positionUnit = posUnitMatch[1].trim();
  }

  // Leg relationship & width
  const lrMatch = content.match(/\*\*Type\*\*:\s*(.+)/);
  if (lrMatch) {
    data.legRelationshipType = lrMatch[1].trim();
  }
  const wcMatch = content.match(/\*\*Width Configuration\*\*:\s*(.+)/);
  if (wcMatch) {
    data.widthConfigType = wcMatch[1].trim();
  }

  // Legs
  const legRegex = /### Leg (\d+): (\w+) (\w+)\n([\s\S]*?)(?=\n### Leg |\n## |$)/g;
  let legMatch;
  while ((legMatch = legRegex.exec(content)) !== null) {
    const leg: ParsedMDLeg = {
      index: parseInt(legMatch[1], 10),
      action: legMatch[2],
      side: legMatch[3],
      quantity: "",
      strikeMethod: "",
    };
    const body = legMatch[4];
    const qtyM = body.match(/\*\*Quantity\*\*:\s*(.+)/);
    if (qtyM) leg.quantity = qtyM[1].trim();
    const smM = body.match(/\*\*Strike Method\*\*:\s*(.+)/);
    if (smM) leg.strikeMethod = smM[1].trim();
    data.legs.push(leg);
  }

  // Entry rule group count
  const entryGroupsMatch = content.match(/\*\*Rule Groups\*\*:\s*(\d+)/);
  if (entryGroupsMatch) {
    data.entryRuleGroupCount = parseInt(entryGroupsMatch[1], 10);
  }

  // Strike method
  const strikeMatch = content.match(/## Strike Selection[\s\S]*?\*\*Method\*\*:\s*(.+)/);
  if (strikeMatch) {
    data.strikeMethod = strikeMatch[1].trim();
  }

  // Hedge
  const hedgeMatch = content.match(/## Hedge Configuration[\s\S]*?\*\*Type\*\*:\s*(.+)/);
  if (hedgeMatch) {
    data.hedgeType = hedgeMatch[1].trim();
  }

  // Stop loss
  const slMatch = content.match(/## Stop Loss[\s\S]*?\*\*Type\*\*:\s*(.+)/);
  if (slMatch) {
    data.stopLossType = slMatch[1].trim();
  }

  // Exit
  const exitMatch = content.match(/## Exit Rules[\s\S]*?\*\*Type\*\*:\s*(.+)/);
  if (exitMatch) {
    data.exitType = exitMatch[1].trim();
  }

  // Adjustments count
  const adjCountMatch = content.match(/## Adjustments\n([\s\S]*?)(?=\n## |$)/);
  if (adjCountMatch) {
    const adjSection = adjCountMatch[1];
    const adjHeadings = adjSection.match(/^### \d+\./gm);
    data.adjustmentsCount = adjHeadings ? adjHeadings.length : 0;
  }

  return { data, errors };
}

function extractTableRows(content: string): string[][] {
  const rows: string[][] = [];
  const lines = content.split("\n");
  let inTable = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      if (trimmed.includes("---")) {
        inTable = true;
        continue;
      }
      const cells = trimmed
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim());
      if (cells.length >= 2) {
        rows.push(cells);
      }
    } else {
      inTable = false;
    }
  }
  return rows;
}
