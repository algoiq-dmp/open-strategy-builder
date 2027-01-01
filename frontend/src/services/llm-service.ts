import { apiPost } from "@/api/client";

// LLM reasoning models can take 20-40s; the generic 8s API timeout is too
// short for these calls. Keep them bounded but long enough to complete.
const LLM_TIMEOUT_MS = 120_000;

const RISK_PROFILES = new Set(["LOW", "MEDIUM", "HIGH", "EXTREME"]);
const PROVIDERS = new Set(["openai", "anthropic", "gemini", "deepseek"]);

type Suggestion = {
  field: string;
  value: string;
  reason: string;
};

type FamilySuggestion = {
  recommendedName: string;
  description: string;
  riskProfile: "LOW" | "MEDIUM" | "HIGH" | "EXTREME";
  suggestions: Suggestion[];
};

type LegSuggestion = {
  side: "CE" | "PE";
  action: "BUY" | "SELL";
  strikeMethod: string;
  quantity: number;
  reason: string;
};

/**
 * Only the non-secret provider selector may be sent to the backend. Provider
 * API keys/models/base URLs are configured server-side and must never be read
 * from localStorage or forwarded in custom headers.
 */
function llmHeaders(): Record<string, string> {
  try {
    const raw = localStorage.getItem("osf-settings");
    if (!raw) return {};
    const settings = JSON.parse(raw);
    const provider = typeof settings?.llmProvider === "string" ? settings.llmProvider.trim().toLowerCase() : "";
    if (PROVIDERS.has(provider)) return { "X-LLM-Provider": provider };
    return {};
  } catch {
    return {};
  }
}

/** Defensive JSON object extraction that also tolerates markdown code fences. */
export function extractJsonObject(text: unknown): Record<string, any> | null {
  if (typeof text !== "string") return null;
  if (!text.trim()) return null;
  const candidates: string[] = [];
  const trimmed = text.trim();
  candidates.push(trimmed);

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) candidates.push(fenceMatch[1].trim());

  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, any>;
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

async function parseFamilySuggestion(familyId: string): Promise<FamilySuggestion> {
  const prompt = `Suggest strategy details for a ${familyId} options strategy.

Return a JSON object with these exact fields:
- recommendedName: a compelling strategy name
- description: brief description (1-2 sentences)
- riskProfile: one of LOW, MEDIUM, HIGH, EXTREME
- suggestions: array of { field, value, reason } objects (3-4 items covering owner, objective, version, etc.)

Return ONLY valid JSON, no other text.`;

  const result = await apiPost<{ text: string }>("/llm/generate", {
    prompt,
    system: "You are an options strategy consultant. Return ONLY valid JSON.",
    responseFormat: "json_object",
    temperature: 0.3,
    maxTokens: 1024,
  }, { headers: llmHeaders(), timeout: LLM_TIMEOUT_MS });

  const parsed = extractJsonObject(result?.text);
  const rawRisk = typeof parsed?.riskProfile === "string" ? parsed.riskProfile.trim().toUpperCase() : "MEDIUM";
  const riskProfile = (RISK_PROFILES.has(rawRisk) ? rawRisk : "MEDIUM") as FamilySuggestion["riskProfile"];
  const suggestions = Array.isArray(parsed?.suggestions)
    ? parsed.suggestions
        .filter((item: any) => item && typeof item === "object")
        .map((item: any) => ({
          field: String(item.field ?? ""),
          value: String(item.value ?? ""),
          reason: String(item.reason ?? ""),
        }))
        .filter((item: Suggestion) => item.field.length > 0)
    : [];

  return {
    recommendedName: typeof parsed?.recommendedName === "string" && parsed.recommendedName.trim()
      ? parsed.recommendedName
      : `${familyId} Strategy`,
    description: typeof parsed?.description === "string" ? parsed.description : "",
    riskProfile,
    suggestions,
  };
}

function normalizeLegSuggestions(result: unknown): LegSuggestion[] {
  if (!Array.isArray(result)) return [];
  return result
    .filter((leg: any) => leg && typeof leg === "object")
    .map((leg: any) => ({
      side: leg.side === "PE" ? "PE" : "CE",
      action: leg.action === "SELL" ? "SELL" : "BUY",
      strikeMethod: String(leg.strikeMethod ?? "ATM"),
      quantity: Number.isFinite(Number(leg.quantity)) && Number(leg.quantity) > 0 ? Number(leg.quantity) : 1,
      reason: String(leg.reason ?? ""),
    }));
}

export const LLMService = {
  // Responses are not cached: provider/model configuration is server-side, so
  // the browser cannot safely key a cache on the effective config.
  suggestStrategy: async (familyId: string) => parseFamilySuggestion(familyId),
  suggestLegs: async (familyId: string) => {
    const result = await apiPost<LegSuggestion[]>("/llm/legs", { familyId }, { headers: llmHeaders(), timeout: LLM_TIMEOUT_MS });
    return normalizeLegSuggestions(result);
  },
  suggestEntryRules: (strategy: Record<string, unknown>) =>
    apiPost<{ text: string }>("/llm/entry-rules", {
      family: strategy.family || "SHORT_STRADDLE",
      market: strategy.market || "NIFTY",
      legs: strategy.legs || [],
    }, { headers: llmHeaders(), timeout: LLM_TIMEOUT_MS }),
  suggestRiskRules: (strategy: Record<string, unknown>) =>
    apiPost<{ text: string }>("/llm/risk-rules", { strategy }, { headers: llmHeaders(), timeout: LLM_TIMEOUT_MS }),
};

export type { FamilySuggestion, LegSuggestion, Suggestion };
