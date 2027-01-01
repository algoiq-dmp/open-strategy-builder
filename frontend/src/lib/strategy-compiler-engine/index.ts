// SCE Core
export { conversationEngine, ConversationEngine } from "./conversation-engine";
export { promptMemory, PromptMemory } from "./prompt-memory";

// Sprint 4 – Idea to Strategy
export { requirementAnalyzer, RequirementAnalyzer } from "./requirement-analyzer";
export type { AnalysisResult, CategoryScore, GapItem } from "./requirement-analyzer";

// Sprint 5 – AI Conversation Engine
export { strategyArchitect, StrategyArchitect } from "./strategy-architect";
export { buildDependencyGraph, buildExecutionGraph, getCriticalPath } from "./dependency-graph";
export type { DependencyGraph, ExecutionGraph, GraphNode, GraphEdge, ExecutionStep } from "./dependency-graph";

// Sprint 6 – Requirement Analyzer
export { knowledgeEngine, KnowledgeEngine } from "./knowledge-engine";
export type { ContextBundle, ReuseSuggestion } from "./knowledge-engine";

// Sprint 7 – Strategy Architect (Bridges requirements → Strategy object)
export { sceArchitect, SceArchitect } from "./sce-architect";
export type { ArchitectureResult } from "./sce-architect";

// Sprint 8 – Rule Engine
export { sceRuleEngine, SceRuleEngine } from "./sce-rule-engine";
export type { RuleSet, RuleValidationResult, RuleEngineError, RuleEngineWarning } from "./sce-rule-engine";

// Sprint 9 – Strategy Package Manager (Master orchestrator)
export { scePackageManager, ScePackageManager } from "./sce-package-manager";
export type { ScePipelineState, ScePipelineConfig } from "./sce-package-manager";

// Sprint 10 – Validation Center
export { sceValidationCenter, SceValidationCenter } from "./sce-validation-center";
export type { ValidationCenterResult, ValidationIssue, ValidationLevel } from "./sce-validation-center";

// Sprint 11 – Strategy Compiler Runtime
export { sceRuntime, SceRuntime } from "./sce-runtime";
export type { RuntimeState, RuntimeEvent, LegValue, RuntimeAlert, RuntimeConfig, RuntimeStatus } from "./sce-runtime";

// Types
export type * from "./types";
