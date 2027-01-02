import type { KnowledgeEntry, CompilerRequirement } from "./types";

export interface ContextBundle {
  strategies: KnowledgeEntry[];
  patterns: KnowledgeEntry[];
  rules: KnowledgeEntry[];
  lessons: KnowledgeEntry[];
  templates: KnowledgeEntry[];
  architectures: KnowledgeEntry[];
  mistakes: KnowledgeEntry[];
}

export interface ReuseSuggestion {
  entries: KnowledgeEntry[];
  relevance: number;
  reason: string;
}

export class KnowledgeEngine {
  searchKnowledge(query: string, entries: KnowledgeEntry[]): KnowledgeEntry[] {
    const lower = query.toLowerCase();
    const terms = lower.split(/\s+/).filter(Boolean);

    return entries.filter((entry) => {
      const titleLower = entry.title.toLowerCase();
      const contentLower = entry.content.toLowerCase();
      const tagsLower = entry.tags.map((t) => t.toLowerCase());

      return terms.some(
        (term) =>
          titleLower.includes(term) ||
          contentLower.includes(term) ||
          tagsLower.some((t) => t.includes(term)),
      );
    });
  }

  findSimilarStrategies(family: string, entries: KnowledgeEntry[]): KnowledgeEntry[] {
    const familyLower = family.toLowerCase().replace(/_/g, " ");
    return entries
      .filter((e) => {
        const contentLower = e.content.toLowerCase();
        const titleLower = e.title.toLowerCase();
        const tagsLower = e.tags.map((t) => t.toLowerCase());
        return (
          titleLower.includes(familyLower) ||
          contentLower.includes(familyLower) ||
          tagsLower.some((t) => t.includes(familyLower)) ||
          e.category === "STRATEGY"
        );
      })
      .slice(0, 5);
  }

  suggestReuse(requirements: CompilerRequirement[], entries: KnowledgeEntry[]): ReuseSuggestion {
    const values = requirements.filter((r) => r.value).map((r) => r.value!.toLowerCase());
    const fields = requirements.map((r) => r.field.toLowerCase());

    const scored = entries.map((entry) => {
      let score = 0;
      const contentLower = entry.content.toLowerCase();
      const titleLower = entry.title.toLowerCase();
      const tagsLower = entry.tags.map((t) => t.toLowerCase());

      let hasMatch = false;

      for (const val of values) {
        if (contentLower.includes(val)) { score += 10; hasMatch = true; }
        if (titleLower.includes(val)) { score += 15; hasMatch = true; }
        if (tagsLower.some((t) => t.includes(val))) { score += 5; hasMatch = true; }
      }

      for (const field of fields) {
        if (contentLower.includes(field)) { score += 3; hasMatch = true; }
      }

      if (hasMatch) {
        if (entry.category === "STRATEGY") score += 5;
        if (entry.category === "RULE") score += 4;
        if (entry.category === "MISTAKE") score += 3;
      }

      return { entry, score };
    });

    scored.sort((a, b) => b.score - a.score);
    const top = scored.filter((s) => s.score > 0).slice(0, 3);
    const maxPossible = values.length * 15 + fields.length * 3 + 5;
    const relevance = maxPossible > 0 ? Math.round((top.reduce((sum, s) => sum + s.score, 0) / maxPossible) * 100) : 0;

    return {
      entries: top.map((s) => s.entry),
      relevance: Math.min(relevance, 100),
      reason: top.length > 0
        ? `Found ${top.length} relevant knowledge entries matching your requirements`
        : "No closely matching knowledge entries found",
    };
  }

  semanticSearch(query: string, entries: KnowledgeEntry[]): { entry: KnowledgeEntry; score: number; matches: string[] }[] {
    const lower = query.toLowerCase();
    const terms = lower.split(/\s+/).filter(Boolean);
    const synonyms: Record<string, string[]> = {
      straddle: ["straddle", "neutral", "non-directional"],
      strangle: ["strangle", "neutral", "wide"],
      condor: ["condor", "iron condor", "ic"],
      butterfly: ["butterfly", "fly", "bwb"],
      delta: ["delta", "directional", "exposure"],
      gamma: ["gamma", "convexity"],
      theta: ["theta", "time decay", "decay"],
      vega: ["vega", "volatility", "iv"],
      hedge: ["hedge", "protect", "cover", "insure"],
      risk: ["risk", "stop", "limit", "margin"],
      income: ["income", "credit", "premium", "collect"],
      breakout: ["breakout", "momentum", "trend"],
      expiry: ["expiry", "weekly", "monthly", "dte"],
    };

    return entries
      .map((entry) => {
        let score = 0;
        const matches: string[] = [];
        const searchSpace = `${entry.title} ${entry.content} ${entry.tags.join(" ")}`.toLowerCase();

        for (const term of terms) {
          if (searchSpace.includes(term)) {
            score += 10;
            matches.push(term);
          }
          const syns = synonyms[term];
          if (syns) {
            for (const syn of syns) {
              if (syn !== term && searchSpace.includes(syn)) {
                score += 5;
                matches.push(`${term}→${syn}`);
                break;
              }
            }
          }
        }

        if (entry.category === "STRATEGY") score += 2;
        if (entry.category === "RULE") score += 2;
        if (entry.category === "MISTAKE") score += 1;

        return { entry, score, matches };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score);
  }

  buildContext(requirements: CompilerRequirement[], entries: KnowledgeEntry[]): ContextBundle {
    const values = requirements
      .filter((r) => r.value)
      .flatMap((r) => {
        const v = r.value!.toLowerCase();
        return [v, v.replace(/_/g, " ")];
      });

    const matched = entries.filter((entry) => {
      const contentLower = entry.content.toLowerCase();
      const titleLower = entry.title.toLowerCase();
      return values.some((v) => contentLower.includes(v) || titleLower.includes(v)) || entry.category === "STRATEGY" || entry.category === "RULE";
    });

    return {
      strategies: matched.filter((e) => e.category === "STRATEGY"),
      patterns: matched.filter((e) => e.category === "PATTERN"),
      rules: matched.filter((e) => e.category === "RULE"),
      lessons: matched.filter((e) => e.category === "LESSON"),
      templates: matched.filter((e) => e.category === "TEMPLATE"),
      architectures: matched.filter((e) => e.category === "ARCHITECTURE"),
      mistakes: matched.filter((e) => e.category === "MISTAKE"),
    };
  }
}

export const knowledgeEngine = new KnowledgeEngine();
