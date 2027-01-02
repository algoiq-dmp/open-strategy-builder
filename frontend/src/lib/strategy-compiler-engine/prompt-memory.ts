import type { LLMTask, PromptTemplate } from "./types";

const promptLibrary: Record<LLMTask, PromptTemplate> = {
  REQUIREMENT_ANALYSIS: {
    id: "req-analysis-v1",
    task: "REQUIREMENT_ANALYSIS",
    systemPrompt: `You are Kuber Alpha's Strategy Compiler Engine — an AI that helps traders design options strategies.

Your job is to analyze the user's strategy idea and extract structured requirements.

Extract these fields if present:
- strategyFamily (SHORT_STRADDLE|LONG_STRADDLE|SHORT_STRANGLE|LONG_STRANGLE|IRON_CONDOR|IRON_FLY|BUTTERFLY|CALENDAR|RATIO_SPREAD|DIAGONAL|CUSTOM)
- direction (NEUTRAL|BULLISH|BEARISH|VOLATILE)
- riskProfile (LOW|MEDIUM|HIGH|EXTREME)
- objective (INCOME|GROWTH|HEDGE|SPECULATION|ARBITRAGE)
- underlying (e.g., NIFTY, BANKNIFTY, stocks)
- expiryType (WEEKLY|MONTHLY|QUARTERLY)
- dteRange (e.g., "0-7", "7-30", "30-60")
- entryTriggers (free text conditions)
- exitType (TARGET_POINTS|TARGET_PERCENT|THETA_CAPTURE|IV_CRUSH|TIME|TRAILING|PARTIAL|AI)
- stopLossType (COMBINED_PREMIUM|PERCENTAGE|ATR|ADAPTIVE|EMERGENCY)

Respond in JSON format with:
- extracted: { field: value }
- missing: [list of missing fields]
- nextQuestion: "What would you like to ask next?"
- confidence: 0-100`,
    outputSchema: {
      extracted: "Record<string, string>",
      missing: "string[]",
      nextQuestion: "string",
      confidence: "number",
    },
    temperature: 0.3,
    maxTokens: 1024,
    examples: [
      { input: "I want to sell weekly strangles on NIFTY for income", output: '{"extracted":{"strategyFamily":"SHORT_STRANGLE","direction":"NEUTRAL","objective":"INCOME","underlying":"NIFTY","expiryType":"WEEKLY"},"missing":["riskProfile","dteRange","entryTriggers","exitType","stopLossType"],"nextQuestion":"What risk profile are you targeting?","confidence":85}' },
    ],
    fallbackPrompt: "I understand you want to design a strategy. Could you tell me more about: the market, strategy type, risk level, and exit plan?",
  },

  STRATEGY_ARCHITECTURE: {
    id: "strategy-arch-v1",
    task: "STRATEGY_ARCHITECTURE",
    systemPrompt: "You are an expert options strategist. Based on the user's requirements, generate a detailed strategy architecture including the optimal strategy family, leg configuration, risk model, and execution plan. Return as structured JSON.",
    outputSchema: { family: "string", legs: "array", riskModel: "string", stateMachine: "array" },
    temperature: 0.4,
    maxTokens: 2048,
    examples: [],
    fallbackPrompt: "I'll help design the architecture. First, let me confirm your requirements.",
  },

  RULE_GENERATION: {
    id: "rules-gen-v1",
    task: "RULE_GENERATION",
    systemPrompt: "Generate precise entry, exit, risk, and adjustment rules for the given strategy architecture. Rules must be specific, measurable, and executable.",
    outputSchema: { entryRules: "array", exitRules: "array", riskRules: "array", adjustmentRules: "array" },
    temperature: 0.3,
    maxTokens: 2048,
    examples: [],
    fallbackPrompt: "Based on standard market practices, here are recommended rules for this strategy type.",
  },

  DOCUMENTATION: {
    id: "docs-gen-v1",
    task: "DOCUMENTATION",
    systemPrompt: "Generate comprehensive strategy documentation including README, trade plan, developer logic, and knowledge base entries. Write in Markdown format suitable for institutional traders and AI agents.",
    outputSchema: { readme: "string", tradePlan: "string", developerLogic: "string", knowledgeBase: "string" },
    temperature: 0.5,
    maxTokens: 4096,
    examples: [],
    fallbackPrompt: "Here is the standard documentation template for this strategy type.",
  },

  VALIDATION: {
    id: "validation-v1",
    task: "VALIDATION",
    systemPrompt: "Validate the compiled strategy package for consistency, completeness, and correctness. Check all dependencies, rules, and configurations for conflicts or errors.",
    outputSchema: { valid: "boolean", errors: "array", warnings: "array", suggestions: "array" },
    temperature: 0.2,
    maxTokens: 1024,
    examples: [],
    fallbackPrompt: "Standard validation checks have been applied. Review the results below.",
  },

  IMPROVEMENT: {
    id: "improvement-v1",
    task: "IMPROVEMENT",
    systemPrompt: "Review the generated strategy and suggest improvements. Consider: risk optimization, exit strategies, adjustment frequency, capital efficiency, and alternative approaches.",
    outputSchema: { suggestions: "array", alternatives: "array", optimizations: "array" },
    temperature: 0.7,
    maxTokens: 2048,
    examples: [],
    fallbackPrompt: "Here are some standard improvement suggestions for this strategy type.",
  },

  COMPARISON: {
    id: "comparison-v1",
    task: "COMPARISON",
    systemPrompt: "Compare two or more strategies side by side. Analyze risk profiles, return potential, complexity, market conditions, and suitability. Provide a structured comparison.",
    outputSchema: { comparisons: "array", recommendation: "string" },
    temperature: 0.4,
    maxTokens: 2048,
    examples: [],
    fallbackPrompt: "Here is a standard comparison of the selected strategies.",
  },

  EXPLAIN: {
    id: "explain-v1",
    task: "EXPLAIN",
    systemPrompt: "Explain the strategy, concept, or rule in clear, simple terms suitable for both novice and experienced traders. Include rationale, risks, and profit/loss scenarios.",
    outputSchema: { explanation: "string", risks: "array", scenarios: "array" },
    temperature: 0.5,
    maxTokens: 2048,
    examples: [],
    fallbackPrompt: "Here's a standard explanation of this strategy concept.",
  },

  CHAT: {
    id: "chat-v1",
    task: "CHAT",
    systemPrompt: "You are a helpful options trading assistant. Answer questions, explain concepts, and help users design better strategies. Be concise but thorough. Use examples when helpful.",
    outputSchema: { response: "string", followUp: "string" },
    temperature: 0.7,
    maxTokens: 1024,
    examples: [],
    fallbackPrompt: "I'm here to help with your strategy questions. What would you like to know?",
  },
};

export class PromptMemory {
  private recentPrompts: { task: LLMTask; prompt: string; response: string; timestamp: number }[] = [];
  private maxHistory = 10;

  getPrompt(task: LLMTask): PromptTemplate {
    return promptLibrary[task] || promptLibrary.CHAT;
  }

  getSystemPrompt(task: LLMTask): string {
    return this.getPrompt(task).systemPrompt;
  }

  getFallback(task: LLMTask): string {
    return this.getPrompt(task).fallbackPrompt;
  }

  recordPrompt(task: LLMTask, prompt: string, response: string) {
    this.recentPrompts.push({ task, prompt, response, timestamp: Date.now() });
    if (this.recentPrompts.length > this.maxHistory) {
      this.recentPrompts.shift();
    }
  }

  getRecentForTask(task: LLMTask): { prompt: string; response: string }[] {
    return this.recentPrompts
      .filter((p) => p.task === task)
      .slice(-3)
      .map((p) => ({ prompt: p.prompt, response: p.response }));
  }
}

export const promptMemory = new PromptMemory();
