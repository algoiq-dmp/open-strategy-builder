import { Injectable, HttpException } from '@nestjs/common';
import OpenAI from 'openai';

interface LlmRequest {
  prompt: string;
  system?: string;
  temperature?: number;
  maxTokens?: number;
}

interface StrategyGenerationRequest {
  family: string;
  market?: string;
  riskProfile?: string;
  objective?: string;
  legs: any[];
}

@Injectable()
export class LlmService {
  private openai: OpenAI | null = null;

  constructor() {
    const apiKey = process.env.LLM_API_KEY;
    if (apiKey) {
      this.openai = new OpenAI({ apiKey });
    }
  }

  private ensureClient() {
    if (!this.openai) {
      throw new HttpException('LLM_API_KEY not configured. AI features are unavailable.', 503);
    }
  }

  async generateText(req: LlmRequest) {
    this.ensureClient();
    const response = await this.openai!.chat.completions.create({
      model: process.env.LLM_MODEL || 'gpt-4o-mini',
      messages: [
        { role: 'system', content: req.system || 'You are an expert options trading strategist.' },
        { role: 'user', content: req.prompt },
      ],
      temperature: req.temperature ?? 0.7,
      max_tokens: req.maxTokens ?? 2048,
    });
    return { text: response.choices[0]?.message?.content || '' };
  }

  async generateStrategyDefinition(req: StrategyGenerationRequest) {
    const legDescriptions = req.legs
      .map((leg: any, i: number) => `Leg ${i + 1}: ${leg.action} ${leg.side} ${leg.strikeMethod} ${leg.quantity} lot(s)`)
      .join('\n');

    const prompt = `Generate a detailed options strategy definition for a ${req.family} strategy.
Market: ${req.market || 'NIFTY'}
Risk Profile: ${req.riskProfile || 'MODERATE'}
Objective: ${req.objective || 'Theta decay capture'}

Legs:
${legDescriptions}

Provide:
1. Strategy overview and rationale
2. Entry conditions
3. Exit conditions  
4. Risk management rules
5. Greeks analysis
6. Adjustment scenarios`;

    return this.generateText({
      prompt,
      system: 'You are a quantitative options strategist. Generate precise, actionable strategy definitions.',
      temperature: 0.3,
      maxTokens: 3096,
    });
  }

  async adjustStrategy(currentState: any, adjustmentType: string) {
    const prompt = `Current strategy state:
${JSON.stringify(currentState, null, 2)}

Adjustment type: ${adjustmentType}

Provide specific adjustment recommendations with:
1. Which legs to adjust
2. New strikes or expiry
3. Quantity changes
4. Expected impact on risk profile`;

    return this.generateText({
      prompt,
      system: 'You are an options adjustment specialist. Recommend precise adjustments.',
      temperature: 0.4,
      maxTokens: 2048,
    });
  }

  async generateEntryRules(family: string, market: string, legs: any[]) {
    const prompt = `Generate entry rules for a ${family} strategy on ${market} with ${legs.length} legs.
Rules should include IV conditions, price action, technical indicators, and timing preferences.

Return as a structured JSON object with rule groups.`;

    return this.generateText({
      prompt,
      system: 'You are an expert trading system designer. Generate rules in a structured format.',
      temperature: 0.2,
      maxTokens: 2048,
    });
  }

  async generateRiskRules(strategy: any) {
    const prompt = `Given this options strategy:
${JSON.stringify(strategy, null, 2)}

Generate comprehensive risk management rules including:
1. Position sizing recommendations
2. Stop loss levels (per leg and portfolio)
3. Maximum drawdown limits
4. Hedging recommendations
5. Circuit breaker conditions

Return as structured JSON.`;

    return this.generateText({
      prompt,
      system: 'You are a risk management expert. Generate precise risk parameters.',
      temperature: 0.2,
      maxTokens: 2048,
    });
  }
}
