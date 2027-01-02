import { StrategyPackage, StrategyPackageFile } from "./types";
import { Strategy } from "@/types";
import { withBrandCover } from "@/lib/brand-assets";
import { generateBrandAsset } from "./generators/brand-asset";
import { generateStrategyDoc } from "./generators/strategy-doc";
import { generateLegBuilder } from "./generators/leg-builder";
import { generateEntryRules } from "./generators/entry-rules";
import { generateStrikeSelection } from "./generators/strike-selection";
import { generateHedgeConfig } from "./generators/hedge-config";
import { generateAdjustments } from "./generators/adjustments";
import { generateRiskRules } from "./generators/risk-rules";
import { generateExitLogic } from "./generators/exit-logic";
import { generateJournalTemplate } from "./generators/journal-template";
import { generateDeveloperLogic } from "./generators/developer-logic";
import { generateStateMachine } from "./generators/state-machine";
import { generateConfigSummary } from "./generators/config-summary";
import { generateKnowledgeBase } from "./generators/knowledge-base";
import { generateReadme } from "./generators/readme-generator";
import { generateStrategyJSON } from "./generators/strategy-json";
import { generateMetadataJSON } from "./generators/metadata-json";
import { generateDNAJSON } from "./generators/dna-json";
import { sanitizeDownloadFilename } from "@/lib/download-filename";

function safePackageFilename(filename: string): string {
  // Only the built-in brand asset keeps a directory segment; any slashes or
  // traversal sequences coming from a strategy name are flattened.
  if (filename.startsWith("assets/")) {
    return `assets/${sanitizeDownloadFilename(filename.slice("assets/".length), "file")}`;
  }
  return sanitizeDownloadFilename(filename, "file");
}

export class StrategyPackageGenerator {
  private generators: ((s: Strategy, d: string) => StrategyPackageFile)[];

  constructor() {
    this.generators = [
      // Business markdown documents
      generateStrategyDoc,
      generateConfigSummary,
      generateRiskRules,
      generateJournalTemplate,
      generateKnowledgeBase,

      // Technical markdown documents
      generateLegBuilder,
      generateEntryRules,
      generateStrikeSelection,
      generateHedgeConfig,
      generateAdjustments,
      generateExitLogic,
      generateStateMachine,
      generateDeveloperLogic,

      // Metadata
      generateReadme,

      // JSON configuration
      generateStrategyJSON,
      generateMetadataJSON,
      generateDNAJSON,
    ];
  }

  generate(strategy: Strategy): StrategyPackage {
    const date = new Date().toISOString();
    const info = strategy.info;

    const files = this.generators.map((gen) => {
      const file = gen(strategy, date);
      const safeName = safePackageFilename(file.filename);
      return file.type === "markdown"
        ? { ...file, filename: safeName, content: withBrandCover(file.content) }
        : { ...file, filename: safeName };
    });
    files.push(generateBrandAsset());

    return {
      strategyName: info?.name || "Untitled Strategy",
      version: "v" + (strategy.version || 1),
      generatedAt: date,
      files,
    };
  }

  generateFiles(strategy: Strategy): StrategyPackageFile[] {
    return this.generate(strategy).files;
  }
}

export const strategyPackageGenerator = new StrategyPackageGenerator();
