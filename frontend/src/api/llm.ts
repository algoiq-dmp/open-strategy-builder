import { apiPost } from "./client";

export function generateText(prompt: string, system?: string) {
  return apiPost<{ text: string }>("/llm/generate", { prompt, system });
}

export function generateStrategyDefinition(data: {
  family: string;
  market?: string;
  riskProfile?: string;
  objective?: string;
  legs: any[];
}) {
  return apiPost<{ text: string }>("/llm/strategy", data);
}

export function adjustStrategy(state: any, type: string) {
  return apiPost<{ text: string }>("/llm/adjust", { state, type });
}

export function generateEntryRules(family: string, market: string, legs: any[]) {
  return apiPost<{ text: string }>("/llm/entry-rules", { family, market, legs });
}

export function generateRiskRules(strategy: any) {
  return apiPost<{ text: string }>("/llm/risk-rules", { strategy });
}
