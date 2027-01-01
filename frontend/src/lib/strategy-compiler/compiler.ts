import { Strategy } from "@/types";
import { StrategyPackage } from "@/lib/strategy-package/types";
import {
  CompilationResult,
  CompilationMetadata,
  CompilerError,
  PackageValidationResult,
  ParsedStrategyMD,
  ParsedStrategyJSON,
  ParsedDNAJSON,
  LegCountDetail,
} from "./types";
import { parseStrategyMarkdown } from "./parsers/strategy-md";
import { parseStrategyJSON } from "./parsers/strategy-json";
import { parseDNAJSON } from "./parsers/dna-json";
import { validateDNAHash, validateDNALegCount } from "./validators/dna-validator";
import { validateConfig } from "./validators/config-validator";
import { checkConsistency } from "./validators/consistency";
import { generateExecutionObject } from "./generators/execution-object";

function fallbackContentHash(raw: string): string {
  // cyrb128 — deterministic 128-bit content hash for environments without
  // SubtleCrypto (e.g. non-secure browser contexts).
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < raw.length; i++) {
    const k = raw.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, "0");
  return `${hex(h1)}${hex(h2)}${hex(h3)}${hex(h4)}`;
}

async function computePackageHash(pkg: StrategyPackage): Promise<string> {
  // Hash the full contents (not lengths) so same-length packages cannot
  // collide. Filenames/content are length-delimited and sorted for a stable
  // identity independent of file ordering.
  const raw = pkg.files
    .slice()
    .sort((a, b) => a.filename.localeCompare(b.filename))
    .map((f) => `${f.filename}\u0000${f.content.length}\u0000${f.content}`)
    .join("\u0001");

  try {
    const subtle = typeof globalThis !== "undefined" ? globalThis.crypto?.subtle : undefined;
    const TextEncoderCtor = typeof globalThis !== "undefined" ? globalThis.TextEncoder : undefined;
    if (subtle && TextEncoderCtor) {
      const digest = await subtle.digest("SHA-256", new TextEncoderCtor().encode(raw));
      const hex = Array.from(new Uint8Array(digest))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
      return `0x${hex}`;
    }
  } catch {
    // Fall through to the deterministic pure-JS content hash.
  }
  return `0x${fallbackContentHash(raw)}`;
}

function findFile(pkg: StrategyPackage, predicate: (f: { filename: string; type: string }) => boolean) {
  return pkg.files.find((f) => predicate(f)) || null;
}

/**
 * Compile a StrategyPackage into an ExecutionObject.
 */
export async function compileStrategy(pkg: StrategyPackage): Promise<CompilationResult> {
  const allErrors: CompilerError[] = [];
  const allWarnings: string[] = [];
  const now = new Date().toISOString();
  const packageHash = await computePackageHash(pkg);

  const metadata: CompilationMetadata = {
    strategyName: pkg.strategyName,
    version: pkg.version,
    compiledAt: now,
    packageHash,
    source: "package",
  };

  // ---- Locate files ----
  const mdFile = findFile(pkg, (f) => f.filename.endsWith("-Strategy.md"));
  const jsonFile = findFile(pkg, (f) => f.filename.endsWith("-Strategy.json"));
  const dnaFile = findFile(pkg, (f) => f.filename.endsWith("-DNA.json"));

  if (!jsonFile) {
    allErrors.push({
      code: "FILE_NOT_FOUND",
      message: "Strategy.json not found in package",
      severity: "error",
    });
    return { success: false, errors: allErrors, warnings: allWarnings, metadata };
  }

  // ---- Parse phase ----
  let parsedMD: ParsedStrategyMD | null = null;
  if (mdFile) {
    const mdResult = parseStrategyMarkdown(mdFile.content, mdFile.filename);
    parsedMD = mdResult.data;
    allErrors.push(...mdResult.errors);
  }

  const jsonResult = parseStrategyJSON(jsonFile.content, jsonFile.filename);
  const parsedJSON = jsonResult.data;
  allErrors.push(...jsonResult.errors);

  let parsedDNA: ParsedDNAJSON | null = null;
  if (dnaFile) {
    const dnaResult = parseDNAJSON(dnaFile.content, dnaFile.filename);
    parsedDNA = dnaResult.data;
    allErrors.push(...dnaResult.errors);
  }

  // ---- Validation phase ----
  if (parsedJSON) {
    // Config validation
    const configResult = validateConfig(parsedJSON, jsonFile.filename);
    allErrors.push(...configResult.errors);
    allWarnings.push(...configResult.warnings.map((w) => w.message));

    // Consistency check
    const consistency = checkConsistency(parsedMD, parsedJSON, parsedDNA);
    allErrors.push(...consistency.errors);
    allWarnings.push(...consistency.warnings);

    // DNA validation
    if (parsedDNA) {
      const dnaHashResult = validateDNAHash(
        parsedDNA,
        parsedJSON.id,
        parsedJSON.version,
        parsedJSON.legs,
        (parsedJSON.market?.indices || []) as string[],
        parsedJSON.strike?.type || "ATM",
        parsedJSON.hedge?.type || "NONE"
      );
      allErrors.push(...dnaHashResult.errors);

      const parsedLegs = Array.isArray(parsedJSON.legs) ? parsedJSON.legs : [];
      const dnaLegErrors = validateDNALegCount(parsedDNA, parsedLegs.length);
      allErrors.push(...dnaLegErrors);
    }
  }

  // ---- Check if we can compile ----
  const hasErrors = allErrors.filter((e) => e.severity === "error").length > 0;
  if (hasErrors || !parsedJSON) {
    return {
      success: false,
      errors: allErrors,
      warnings: allWarnings,
      metadata,
    };
  }

  // ---- Compile phase ----
  const executionObject = generateExecutionObject({
    strategyJSON: parsedJSON,
    dna: parsedDNA,
    packageHash,
    errors: allErrors,
    warnings: allWarnings,
  });

  return {
    success: true,
    executionObject,
    errors: allErrors,
    warnings: allWarnings,
    metadata,
  };
}

/**
 * Validate a package without fully compiling.
 */
export async function validatePackage(pkg: StrategyPackage): Promise<PackageValidationResult> {
  const allErrors: CompilerError[] = [];
  const allWarnings: string[] = [];

  const jsonFile = findFile(pkg, (f) => f.filename.endsWith("-Strategy.json"));
  const dnaFile = findFile(pkg, (f) => f.filename.endsWith("-DNA.json"));
  const mdFile = findFile(pkg, (f) => f.filename.endsWith("-Strategy.md"));

  let parsedJSON: ParsedStrategyJSON | null = null;
  let parsedDNA: ParsedDNAJSON | null = null;
  let parsedMD: ParsedStrategyMD | null = null;

  if (!jsonFile) {
    allErrors.push({
      code: "FILE_NOT_FOUND",
      message: "Strategy.json not found",
      severity: "error",
    });
    return {
      valid: false,
      errors: allErrors,
      warnings: allWarnings,
      dnaMatch: false,
      legCountMatch: false,
      legCountDetails: [],
    };
  }

  const jsonResult = parseStrategyJSON(jsonFile.content, jsonFile.filename);
  parsedJSON = jsonResult.data;
  allErrors.push(...jsonResult.errors);

  if (dnaFile) {
    const dnaResult = parseDNAJSON(dnaFile.content, dnaFile.filename);
    parsedDNA = dnaResult.data;
    allErrors.push(...dnaResult.errors);
  }

  if (mdFile) {
    const mdResult = parseStrategyMarkdown(mdFile.content, mdFile.filename);
    parsedMD = mdResult.data;
    allErrors.push(...mdResult.errors);
  }

  let dnaMatch = false;
  let legCountMatch = false;
  let legCountDetails: LegCountDetail[] = [];

  if (parsedJSON) {
    const configResult = validateConfig(parsedJSON, jsonFile.filename);
    allErrors.push(...configResult.errors);
    allWarnings.push(...configResult.warnings.map((w) => w.message));

    const consistency = checkConsistency(parsedMD, parsedJSON, parsedDNA);
    allErrors.push(...consistency.errors);
    allWarnings.push(...consistency.warnings);
    legCountMatch = consistency.legCountMatch;
    legCountDetails = consistency.legCountDetails;

    if (parsedDNA) {
      const dnaHashResult = validateDNAHash(
        parsedDNA,
        parsedJSON.id,
        parsedJSON.version,
        parsedJSON.legs,
        (parsedJSON.market?.indices || []) as string[],
        parsedJSON.strike?.type || "ATM",
        parsedJSON.hedge?.type || "NONE"
      );
      dnaMatch = dnaHashResult.match;
      allErrors.push(...dnaHashResult.errors);

      const parsedLegs = Array.isArray(parsedJSON.legs) ? parsedJSON.legs : [];
      const dnaLegErrors = validateDNALegCount(parsedDNA, parsedLegs.length);
      allErrors.push(...dnaLegErrors);
    }
  }

  return {
    valid: allErrors.filter((e) => e.severity === "error").length === 0,
    errors: allErrors,
    warnings: allWarnings,
    dnaMatch,
    legCountMatch,
    legCountDetails,
  };
}
