import { Injectable, HttpException } from '@nestjs/common';
import { LlmGatewayService } from './llm-gateway.service';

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

interface LlmConfig {
  apiKey?: string;
  baseURL?: string;
  model?: string;
  provider?: string;
}

@Injectable()
export class LlmService {
  constructor(private readonly gateway: LlmGatewayService) {}

  private buildMessages(prompt: string, system?: string) {
    const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [];
    if (system) messages.push({ role: 'system', content: system });
    messages.push({ role: 'user', content: prompt });
    return messages;
  }

  private toGatewayOpts(req: LlmRequest, llmConfig?: LlmConfig) {
    return {
      messages: this.buildMessages(req.prompt, req.system),
      temperature: req.temperature ?? 0.7,
      maxTokens: req.maxTokens ?? 2048,
      model: llmConfig?.model,
      provider: llmConfig?.provider,
      baseURL: llmConfig?.baseURL,
      apiKey: llmConfig?.apiKey,
    };
  }

  async generateText(req: LlmRequest, llmConfig?: LlmConfig) {
    const result = await this.gateway.execute(this.toGatewayOpts(req, llmConfig));
    return { text: result.content };
  }

  async generateTextJson(req: LlmRequest, llmConfig?: LlmConfig) {
    const result = await this.gateway.execute({
      ...this.toGatewayOpts(req, llmConfig),
      responseFormat: 'json_object',
    });
    return { text: result.content };
  }

  async generateStrategyDefinition(req: StrategyGenerationRequest, llmConfig?: LlmConfig) {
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
    }, llmConfig);
  }

  async adjustStrategy(currentState: any, adjustmentType: string, llmConfig?: LlmConfig) {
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
    }, llmConfig);
  }

  async generateEntryRules(family: string, market: string, legs: any[], llmConfig?: LlmConfig) {
    const prompt = `Generate entry rules for a ${family} strategy on ${market} with ${legs.length} legs.
Rules should include IV conditions, price action, technical indicators, and timing preferences.

Return as a structured JSON object with rule groups.`;

    return this.generateTextJson({
      prompt,
      system: 'You are an expert trading system designer. Generate rules in a structured format.',
      temperature: 0.2,
      maxTokens: 2048,
    }, llmConfig);
  }

  async generateRiskRules(strategy: any, llmConfig?: LlmConfig) {
    const prompt = `Given this options strategy:
${JSON.stringify(strategy, null, 2)}

Generate comprehensive risk management rules including:
1. Position sizing recommendations
2. Stop loss levels (per leg and portfolio)
3. Maximum drawdown limits
4. Hedging recommendations
5. Circuit breaker conditions

Return as structured JSON.`;

    return this.generateTextJson({
      prompt,
      system: 'You are a risk management expert. Generate precise risk parameters.',
      temperature: 0.2,
      maxTokens: 2048,
    }, llmConfig);
  }

  async generateLegs(familyId: string, market?: string, riskProfile?: string, objective?: string, llmConfig?: LlmConfig) {
    const prompt = `Generate optimal leg configuration for a ${familyId} options strategy.
Market: ${market || 'NIFTY'}
Risk Profile: ${riskProfile || 'MODERATE'}
Objective: ${objective || 'INCOME'}

Return a JSON array of legs, each with:
- side: "CE" or "PE"
- action: "BUY" or "SELL"
- strikeMethod: "ATM", "OTM", "ITM" (with distance from spot in %)
- quantity: number

Return ONLY valid JSON array, no other text.`;

    const result = await this.gateway.execute({
      messages: this.buildMessages(prompt, 'You are an options leg configurator. Return ONLY valid JSON arrays.'),
      temperature: 0.3,
      maxTokens: 1024,
      responseFormat: 'json_object',
      model: llmConfig?.model,
      provider: llmConfig?.provider,
      baseURL: llmConfig?.baseURL,
      apiKey: llmConfig?.apiKey,
    });

    let legs: any[];
    try {
      const parsed = JSON.parse(result.content);
      legs = Array.isArray(parsed) ? parsed : parsed.legs || [];
    } catch {
      legs = [];
    }

    return legs;
  }

  async chat(messages: { role: string; content: string }[], system?: string, llmConfig?: LlmConfig) {
    const gatewayMessages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [];
    if (system) gatewayMessages.push({ role: 'system', content: system });
    for (const m of messages) {
      if (m.role === 'system') continue;
      gatewayMessages.push({ role: m.role as 'user' | 'assistant', content: m.content });
    }

    const result = await this.gateway.execute({
      messages: gatewayMessages,
      temperature: 0.7,
      maxTokens: 1024,
      model: llmConfig?.model,
      provider: llmConfig?.provider,
      baseURL: llmConfig?.baseURL,
      apiKey: llmConfig?.apiKey,
    });

    return { text: result.content };
  }

  async chatStream(
    messages: { role: string; content: string }[],
    system: string | undefined,
    llmConfig: LlmConfig | undefined,
    onChunk: (chunk: string) => void,
    onDone: () => void,
  ): Promise<void> {
    const gatewayMessages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [];
    if (system) gatewayMessages.push({ role: 'system', content: system });
    for (const m of messages) {
      if (m.role === 'system') continue;
      gatewayMessages.push({ role: m.role as 'user' | 'assistant', content: m.content });
    }

    await this.gateway.executeStream({
      messages: gatewayMessages,
      temperature: 0.7,
      maxTokens: 1024,
      model: llmConfig?.model,
      provider: llmConfig?.provider,
      baseURL: llmConfig?.baseURL,
      apiKey: llmConfig?.apiKey,
    }, onChunk, onDone);
  }
}
