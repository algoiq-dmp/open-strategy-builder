import { conversationEngine } from "./conversation-engine";
import type { CompilerRequirement } from "./types";

export interface CategoryScore {
  category: string;
  score: number;
  total: number;
  percentage: number;
}

export interface GapItem {
  field: string;
  label: string;
  category: string;
  reason: string;
}

export interface AnalysisResult {
  requirements: Omit<CompilerRequirement, "id" | "createdAt" | "sessionId">[];
  categoryScores: CategoryScore[];
  overallPercentage: number;
  gaps: GapItem[];
  nextQuestion: string;
}

const CATEGORY_ORDER: { category: string; priority: number }[] = [
  { category: "MARKET", priority: 1 },
  { category: "EXPIRY", priority: 2 },
  { category: "FAMILY", priority: 3 },
  { category: "ENTRY", priority: 4 },
  { category: "EXIT", priority: 5 },
  { category: "RISK", priority: 6 },
  { category: "ADJUSTMENT", priority: 7 },
  { category: "PORTFOLIO", priority: 8 },
];

export class RequirementAnalyzer {
  analyze(input: string, existingRequirements: CompilerRequirement[]): AnalysisResult {
    const parsed = conversationEngine.parseIdea(input);

    const merged = existingRequirements.length > 0
      ? (() => {
          const existingMap = new Map(existingRequirements.map((r) => [r.field, r]));
          const newReqs = conversationEngine.initializeRequirements(input);
          return newReqs.map((nr) => {
            const existing = existingMap.get(nr.field);
            if (existing) {
              const val = parsed[nr.field];
              if (val && existing.status === "PENDING") {
                return { ...existing, value: val, status: "COLLECTED" as const };
              }
              return existing;
            }
            return nr as Omit<CompilerRequirement, "id" | "createdAt" | "sessionId">;
          });
        })()
      : conversationEngine.initializeRequirements(input);

    const categoryScores = this.computeCategoryScores(merged);
    const overallPercentage = this.computeOverallPercentage(merged);
    const gaps = this.identifyGaps(merged);
    const nextQuestion = this.generateNextQuestion(merged, gaps);

    return { requirements: merged, categoryScores, overallPercentage, gaps, nextQuestion };
  }

  private computeCategoryScores(requirements: Omit<CompilerRequirement, "id" | "createdAt" | "sessionId">[]): CategoryScore[] {
    const groups: Record<string, { collected: number; total: number }> = {};
    for (const r of requirements) {
      if (!groups[r.category]) groups[r.category] = { collected: 0, total: 0 };
      groups[r.category].total++;
      if (r.status === "COLLECTED" || r.status === "CONFIRMED") {
        groups[r.category].collected++;
      }
    }
    return Object.entries(groups).map(([category, { collected, total }]) => ({
      category,
      score: collected,
      total,
      percentage: total > 0 ? Math.round((collected / total) * 100) : 0,
    }));
  }

  private computeOverallPercentage(requirements: Omit<CompilerRequirement, "id" | "createdAt" | "sessionId">[]): number {
    if (requirements.length === 0) return 0;
    const completed = requirements.filter((r) => r.status === "COLLECTED" || r.status === "CONFIRMED").length;
    return Math.round((completed / requirements.length) * 100);
  }

  private identifyGaps(requirements: Omit<CompilerRequirement, "id" | "createdAt" | "sessionId">[]): GapItem[] {
    const gaps: GapItem[] = [];
    const specs = conversationEngine.getRequiredSpecs();
    const pendingStatuses: Set<string> = new Set(["PENDING"]);

    for (const r of requirements) {
      if (pendingStatuses.has(r.status)) {
        const spec = specs.find((s) => s.field === r.field && s.category === r.category);
        if (spec && spec.required) {
          gaps.push({
            field: r.field,
            label: r.label,
            category: r.category,
            reason: spec.questionTemplate,
          });
        }
      }
    }
    return gaps;
  }

  private generateNextQuestion(
    requirements: Omit<CompilerRequirement, "id" | "createdAt" | "sessionId">[],
    gaps: GapItem[],
  ): string {
    if (gaps.length === 0) {
      return "All requirements collected. Ready to generate your strategy architecture!";
    }

    const specMap = new Map(conversationEngine.getRequiredSpecs().map((s) => [`${s.category}:${s.field}`, s]));

    for (const { category, priority } of CATEGORY_ORDER) {
      const categoryGap = gaps.find((g) => g.category === category);
      if (categoryGap) {
        const spec = specMap.get(`${categoryGap.category}:${categoryGap.field}`);
        if (spec) return spec.questionTemplate;
        return `${categoryGap.label} — what would you like to set?`;
      }
    }

    return gaps[0].reason || `${gaps[0].label} — please provide a value.`;
  }
}

export const requirementAnalyzer = new RequirementAnalyzer();
