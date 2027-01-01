/**
 * Node-only compiler entry points.
 *
 * Kept out of `./compiler` (and therefore out of `./index`) because that module
 * is imported by client components. Importing `fs` there pulled a Node built-in
 * into the browser bundle and produced a build warning on every compile.
 *
 * Server-side callers should import from this file directly.
 */
import { StrategyPackage } from "@/lib/strategy-package/types";
import { CompilationResult, CompilationMetadata } from "./types";
import { parseStrategyJSON } from "./parsers/strategy-json";
import { compileStrategy } from "./compiler";

/**
 * Compile from a directory path (file I/O).
 * Reads JSON files from the directory and compiles them.
 */
export async function compileFromDirectory(dirPath: string): Promise<CompilationResult> {
  const now = new Date().toISOString();
  const metadata: CompilationMetadata = {
    strategyName: "",
    version: "",
    compiledAt: now,
    packageHash: "",
    source: "directory",
  };

  try {
    const fs = await import("fs");
    const path = await import("path");

    const files = fs.readdirSync(dirPath);
    const strategyFile = files.find((f) => f.endsWith("-Strategy.json"));
    const dnaFile = files.find((f) => f.endsWith("-DNA.json"));

    if (!strategyFile) {
      return {
        success: false,
        errors: [{
          code: "FILE_NOT_FOUND",
          message: `No *-Strategy.json found in directory: ${dirPath}`,
          severity: "error",
        }],
        warnings: [],
        metadata,
      };
    }

    const strategyContent = fs.readFileSync(path.join(dirPath, strategyFile), "utf-8");
    const jsonResult = parseStrategyJSON(strategyContent, strategyFile);
    metadata.strategyName = jsonResult.data?.name || "";
    metadata.version = jsonResult.data?.version || "";

    let dnaContent: string | null = null;
    if (dnaFile) {
      dnaContent = fs.readFileSync(path.join(dirPath, dnaFile), "utf-8");
    }

    // Build a virtual StrategyPackage and delegate
    const pkgFiles: StrategyPackage["files"] = [
      {
        filename: strategyFile,
        content: strategyContent,
        type: "json",
        category: "machine",
        description: "Strategy JSON",
      },
    ];

    if (dnaFile && dnaContent) {
      pkgFiles.push({
        filename: dnaFile,
        content: dnaContent,
        type: "json",
        category: "machine",
        description: "DNA JSON",
      });
    }

    // Also read markdown if present
    const mdFile = files.find((f) => f.endsWith("-Strategy.md"));
    if (mdFile) {
      const mdContent = fs.readFileSync(path.join(dirPath, mdFile), "utf-8");
      pkgFiles.push({
        filename: mdFile,
        content: mdContent,
        type: "markdown",
        category: "business",
        description: "Strategy Document",
      });
    }

    const pkg: StrategyPackage = {
      strategyName: metadata.strategyName,
      version: metadata.version,
      generatedAt: now,
      files: pkgFiles,
    };

    return compileStrategy(pkg);
  } catch (err) {
    return {
      success: false,
      errors: [{
        code: "UNKNOWN_ERROR",
        message: `Failed to read directory: ${err instanceof Error ? err.message : String(err)}`,
        severity: "error",
      }],
      warnings: [],
      metadata,
    };
  }
}
