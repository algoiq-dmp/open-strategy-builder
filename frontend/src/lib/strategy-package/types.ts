export interface StrategyPackageFile {
  filename: string;
  content: string;
  type: "markdown" | "json" | "text";
  category: "business" | "technical" | "machine" | "visual" | "metadata";
  description: string;
}

export interface StrategyPackage {
  strategyName: string;
  version: string;
  generatedAt: string;
  files: StrategyPackageFile[];
}

export interface ExportOptions {
  includeMarkdown: boolean;
  includeJSON: boolean;
  includeKnowledgeBase?: boolean;
  compress?: boolean;
}
