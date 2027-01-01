import type { CompilerRequirement, CompilerMessage } from "./types";
import { SceArchitect, sceArchitect } from "./sce-architect";
import { SceRuleEngine, sceRuleEngine, type RuleSet } from "./sce-rule-engine";
import type { ArchitectureResult } from "./sce-architect";
import type { Strategy } from "@/types";
import { strategyPackageGenerator } from "@/lib/strategy-package";
import { compileStrategy, validatePackage } from "@/lib/strategy-compiler";
import type { StrategyPackage } from "@/lib/strategy-package/types";
import type { CompilationResult, PackageValidationResult } from "@/lib/strategy-compiler/types";

export interface ScePipelineState {
  stage: "IDLE" | "REQUIREMENTS_COLLECTED" | "ARCHITECTURE_GENERATED" | "RULES_GENERATED" | "PACKAGE_GENERATED" | "COMPILED" | "ERROR";
  requirements: CompilerRequirement[];
  messages: CompilerMessage[];
  architectureResult: ArchitectureResult | null;
  ruleSet: RuleSet | null;
  strategy: Partial<Strategy> | null;
  pkg: StrategyPackage | null;
  compilationResult: CompilationResult | null;
  validation: PackageValidationResult | null;
  errors: string[];
}

export interface ScePipelineConfig {
  strategyName?: string;
  includeKnowledgeBase?: boolean;
  includeMarkdown?: boolean;
  includeJSON?: boolean;
}

export class ScePackageManager {
  private state: ScePipelineState = {
    stage: "IDLE",
    requirements: [],
    messages: [],
    architectureResult: null,
    ruleSet: null,
    strategy: null,
    pkg: null,
    compilationResult: null,
    validation: null,
    errors: [],
  };

  private architect: SceArchitect;
  private ruleEngine: SceRuleEngine;

  constructor(architect?: SceArchitect, ruleEngine?: SceRuleEngine) {
    this.architect = architect || sceArchitect;
    this.ruleEngine = ruleEngine || sceRuleEngine;
  }

  getState(): ScePipelineState {
    return { ...this.state };
  }

  reset(): void {
    this.state = {
      stage: "IDLE",
      requirements: [],
      messages: [],
      architectureResult: null,
      ruleSet: null,
      strategy: null,
      pkg: null,
      compilationResult: null,
      validation: null,
      errors: [],
    };
  }

  ingest(requirements: CompilerRequirement[], messages?: CompilerMessage[]): void {
    this.state.requirements = requirements;
    if (messages) this.state.messages = messages;
    this.state.stage = "REQUIREMENTS_COLLECTED";
  }

  runArchitecture(): ArchitectureResult {
    if (this.state.stage === "IDLE") {
      throw new Error("Cannot run architecture: no requirements ingested");
    }

    try {
      const result = this.architect.buildStrategy(this.state.requirements);
      this.state.architectureResult = result;
      this.state.strategy = result.strategy;
      this.state.stage = "ARCHITECTURE_GENERATED";
      return result;
    } catch (err: any) {
      this.state.errors.push(`Architecture failed: ${err.message}`);
      this.state.stage = "ERROR";
      throw err;
    }
  }

  runRuleEngine(): RuleSet {
    if (this.state.stage === "IDLE" || !this.state.strategy) {
      throw new Error("Cannot run rules: architecture not generated");
    }

    try {
      const ruleSet = this.ruleEngine.generateRules(this.state.requirements);
      this.state.ruleSet = ruleSet;
      this.state.stage = "RULES_GENERATED";

      const strategy = { ...this.state.strategy };
      strategy.entryRules = ruleSet.entry;
      strategy.exit = ruleSet.exit;
      strategy.stopLoss = ruleSet.stopLoss;
      strategy.portfolio = ruleSet.portfolio;
      this.state.strategy = strategy;

      return ruleSet;
    } catch (err: any) {
      this.state.errors.push(`Rule engine failed: ${err.message}`);
      this.state.stage = "ERROR";
      throw err;
    }
  }

  runPackageGeneration(config?: ScePipelineConfig): StrategyPackage {
    if (!this.state.strategy) {
      throw new Error("Cannot generate package: strategy not built");
    }

    try {
      const fullStrategy = this.state.strategy as Strategy;
      const pkg = strategyPackageGenerator.generate(fullStrategy);
      this.state.pkg = pkg;
      this.state.stage = "PACKAGE_GENERATED";
      return pkg;
    } catch (err: any) {
      this.state.errors.push(`Package generation failed: ${err.message}`);
      this.state.stage = "ERROR";
      throw err;
    }
  }

  async runCompilation(): Promise<CompilationResult> {
    if (!this.state.pkg) {
      throw new Error("Cannot compile: package not generated");
    }

    try {
      const result = await compileStrategy(this.state.pkg);
      this.state.compilationResult = result;
      this.state.stage = result.success ? "COMPILED" : "ERROR";
      if (!result.success) {
        for (const err of result.errors) {
          this.state.errors.push(`Compilation: ${err.message}`);
        }
      }
      return result;
    } catch (err: any) {
      this.state.errors.push(`Compilation failed: ${err.message}`);
      this.state.stage = "ERROR";
      throw err;
    }
  }

  async runValidation(): Promise<PackageValidationResult> {
    if (!this.state.pkg) {
      throw new Error("Cannot validate: package not generated");
    }

    try {
      const result = await validatePackage(this.state.pkg);
      this.state.validation = result;
      return result;
    } catch (err: any) {
      this.state.errors.push(`Validation failed: ${err.message}`);
      throw err;
    }
  }

  async runFullPipeline(config?: ScePipelineConfig): Promise<ScePipelineState> {
    // Preserve ingested requirements/messages while clearing previous artifacts.
    const requirements = this.state.requirements;
    const messages = this.state.messages;
    if (requirements.length === 0) {
      throw new Error("Cannot run pipeline: no requirements. Call ingest() first.");
    }
    this.reset();
    this.state.requirements = requirements;
    this.state.messages = messages;
    this.state.stage = "REQUIREMENTS_COLLECTED";

    this.runArchitecture();
    this.runRuleEngine();
    this.runPackageGeneration(config);
    await this.runValidation();
    await this.runCompilation();

    return this.getState();
  }

  async downloadPackage(config?: ScePipelineConfig): Promise<void> {
    if (!this.state.pkg) {
      throw new Error("No package to download");
    }

    const { downloadStrategyPackage } = await import("@/lib/strategy-package/zip-export");
    await downloadStrategyPackage(this.state.pkg, {
      includeKnowledgeBase: config?.includeKnowledgeBase ?? false,
      includeMarkdown: config?.includeMarkdown ?? true,
      includeJSON: config?.includeJSON ?? true,
    });
  }
}

export const scePackageManager = new ScePackageManager();
