import { Injectable, Logger } from '@nestjs/common';
import { LlmGatewayService } from '../llm/llm-gateway.service';
import {
  AiLanguage,
  AiStrategyConfiguration,
  AiValidationReport,
  Interpretation,
  InterpretInput,
} from './ai-strategy.types';
import { LocalStrategyInterpreter, detectLanguage } from './local-strategy-interpreter';
import { sanitizeDraftPatch } from './ai-sanitize';
import { buildExplanation } from './ai-config-builder';

export type InterpreterMode = 'llm' | 'local';

const LANGUAGE_NAME: Record<AiLanguage, string> = {
  en: 'English',
  hi: 'Hindi (Devanagari script)',
  gu: 'Gujarati script',
};

export const SYSTEM_PROMPT = `You are the requirement interpreter for Algo IQ's options strategy builder.
Return ONLY a JSON object with this exact shape:
{
  "reply": "short conversational reply in the requested language",
  "updates": { ...only values the user explicitly stated or changed in THIS message... },
  "suggested": { ...optional AI suggestions for fields that are still missing... },
  "assumptions": ["..."],
  "unresolved": ["..."],
  "language": "en|hi|gu"
}

Draft schema (all fields optional):
{
  "name": string, "description": string,
  "underlying": string (uppercase symbol, e.g. NIFTY, BANKNIFTY, ASIANPAINT),
  "exchange": "NSE"|"BSE", "segment": "FNO",
  "strategyType": "IRON_CONDOR"|"IRON_FLY"|"SHORT_STRADDLE"|"LONG_STRADDLE"|"SHORT_STRANGLE"|"LONG_STRANGLE"|"BULL_CALL_SPREAD"|"BEAR_PUT_SPREAD"|"COVERED_CALL"|"PROTECTIVE_PUT"|"BUTTERFLY"|"CALENDAR"|"DIAGONAL"|"RATIO_SPREAD"|"CUSTOM_MULTI_LEG",
  "expiry": "WEEKLY"|"MONTHLY"|"QUARTERLY",
  "marketConditions": string[],
  "entryConditions": [
    { "field": "days_to_expiry", "operator": "==", "value": 0, "label": "On expiry day", "category": "TIME" },
    { "field": "price", "operator": "<", "value": "open", "label": "Spot below opening price", "category": "PRICE" }
  ],
  "exitConditions": [{ "field": "...", "operator": "...", "value": ... }],
  "ivConditions": { "minPercentile": 70 }, "deltaConditions": { "targetDelta": 20 },
  "strikeSelection": { "method": "ATM"|"ITM"|"OTM"|"DELTA"|"PREMIUM"|"FIXED", "value": number },
  "legs": [{ "action": "BUY"|"SELL", "side": "CE"|"PE", "strikeMethod": "ATM"|"ITM"|"OTM"|"DELTA"|"PREMIUM"|"FIXED", "strikeDistance": number, "delta": number, "premium": number, "lots": number, "quantity": number }],
  "quantity": { "lots": number, "quantity": number, "lotSize": number },
  "risk": { "overallStopLoss": number, "overallTarget": number, "legStopLoss": number, "legTarget": number, "trailingStopLoss": number, "maxCapital": number, "maxDailyLoss": number, "maxOpenPositions": number, "maxLots": number, "maxQuantityPerLeg": number, "quantityMultiplier": number, "capitalAllocation": number, "reEntryRules": {}, "exitRules": {}, "timeBasedExit": {}, "squareOffRules": {} },
  "executionPreferences": {}
}

CANONICAL RULE VOCABULARY for entryConditions/exitConditions (use ONLY these exact field names, operators and matching categories):
- PRICE: price (> < >= <= == CROSSES_ABOVE CROSSES_BELOW), open/high/low/close (> < >= <=)
- TIME: time (> < >= <=), day_of_week (== !=, integer 0-6), days_to_expiry (> < >= <= ==, non-negative number)
- PREMIUM: option_premium/premium_pct/iv_percentile (> < >= <=)
- GREEKS: delta/gamma/theta/vega (> < >= <=)
- INDICATOR: rsi, ema, sma, macd (> < >= <= CROSSES_ABOVE CROSSES_BELOW); bb_upper, bb_lower (> < >= <=)
- VOLATILITY: iv, hv, iv_hv_ratio, atr (> < >= <=)
A condition's "category" MUST match its field's category above. A comparison "value" may be a number or one of these field references (as a string): "open", "high", "low", "close", "price", "ema", "sma".
Mapping examples (use these instead of inventing fields like spot/expiry_day/opening_price):
- "on expiry day" / "days to expiry 0" / "0 DTE" => {"field":"days_to_expiry","operator":"==","value":0,"category":"TIME"}
- "spot is below opening price" => {"field":"price","operator":"<","value":"open","category":"PRICE"}
- "spot is above opening price" => {"field":"price","operator":">","value":"open","category":"PRICE"}
- "IV percentile above 70" => {"field":"iv_percentile","operator":">=","value":70,"category":"PREMIUM"}
Single-leg example: "SELL ATM CE" => "strategyType":"CUSTOM_MULTI_LEG", "legs":[{"action":"SELL","side":"CE","strikeMethod":"ATM"}].

Rules you MUST follow:
1. Put a value in "updates" ONLY if the user explicitly stated or changed it in this message (or answered the pending question). Never move a previously suggested value into updates.
2. Put everything you propose for still-missing fields in "suggested". Critical parameters (expiry cycle, maximum loss / stop loss) must NOT be suggested — leave them missing so the system asks the user.
3. Never invent an underlying, expiry, stop loss or quantity that the user did not give. Distinguish "user-specified" from "AI suggestion" honestly.
4. You are a configuration assistant, not an adviser. Never claim profitability, guarantee returns, or place orders. Do not give buy/sell recommendations for real money.
5. Reply in the requested language (${Object.values(LANGUAGE_NAME).join(', ')}). If the user writes Hindi or Gujarati, reply in that language.
6. If the message answers the pending question, map the answer to that field (for example a bare number when asked for maximum loss becomes risk.overallStopLoss).
7. Compound conditions: when the user states multiple clauses (for example "on expiry spot is below opening price" or "spot below open AND IV above 70"), emit ONE condition object per clause in updates.entryConditions. Never silently drop a clause. If a clause cannot be mapped to a canonical field above, list it in "unresolved" and ask a clarification question instead of omitting it.
8. Do not put "on expiry day" into the "expiry" field: "expiry" is the weekly/monthly/quarterly expiry cycle. Expiry-day timing is the entry condition days_to_expiry == 0. Do not claim an entry condition was split unless every condition object is present in updates.entryConditions.
9. Do not use unsupported fields/categories (for example spot, opening_price, expiry_day, PROBABILITY, AI); map them to the canonical fields/references above, or report them in "unresolved".
10. Output valid JSON only — no markdown fences, no extra text.`;

function parseJsonObject(text: string): Record<string, unknown> {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '');
  if (!cleaned) {
    throw new Error('LLM returned empty content (reasoning models may need a higher max_tokens)');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    // Tolerate prose around a JSON object (some models wrap the JSON even when
    // response_format=json_object is requested).
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end <= start) throw new Error('LLM response contained no JSON object');
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('LLM did not return a JSON object');
  }
  return parsed as Record<string, unknown>;
}

function conditionSignature(condition: any): string {
  return `${String(condition?.field ?? '').toLowerCase()}|${String(condition?.operator ?? '').toUpperCase()}|${String(condition?.value ?? '').trim().toLowerCase()}`;
}

function mergeMissingLocalUpdates(
  updates: Record<string, any>,
  localUpdates: Record<string, any> | undefined,
): void {
  if (!localUpdates) return;
  const objectKeys = ['risk', 'quantity', 'strikeSelection', 'ivConditions', 'deltaConditions', 'executionPreferences'];
  for (const [key, value] of Object.entries(localUpdates)) {
    if (value === undefined) continue;
    if (key === 'entryConditions' || key === 'exitConditions') {
      const existing: any[] = Array.isArray(updates[key]) ? updates[key] : [];
      const seen = new Set(existing.map(conditionSignature));
      const merged = [...existing];
      for (const condition of Array.isArray(value) ? value : []) {
        const sig = conditionSignature(condition);
        if (!seen.has(sig)) {
          seen.add(sig);
          merged.push(condition);
        }
      }
      if (merged.length > 0) updates[key] = merged;
      continue;
    }
    if (objectKeys.includes(key) && value && typeof value === 'object' && !Array.isArray(value)) {
      const existing =
        updates[key] && typeof updates[key] === 'object' && !Array.isArray(updates[key]) ? { ...updates[key] } : {};
      for (const [subKey, subValue] of Object.entries(value)) {
        if (existing[subKey] === undefined || existing[subKey] === null) existing[subKey] = subValue;
      }
      if (Object.keys(existing).length > 0) updates[key] = existing;
      continue;
    }
    if (updates[key] === undefined || updates[key] === null) {
      updates[key] = value;
    }
  }
}

function stringList(raw: unknown, maxItems: number): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().slice(0, 400))
    .filter(Boolean)
    .slice(0, maxItems);
}

@Injectable()
export class LlmStrategyInterpreter {
  private readonly logger = new Logger(LlmStrategyInterpreter.name);

  constructor(
    private readonly gateway: LlmGatewayService,
    private readonly local: LocalStrategyInterpreter,
  ) {}

  /** True only when a real key is configured (placeholder keys are not "configured"). */
  isConfigured(): boolean {
    const key = (process.env.LLM_API_KEY ?? '').trim();
    return key.length > 0 && !key.startsWith('sk-your');
  }

  async interpret(input: InterpretInput): Promise<Interpretation> {
    const history = input.history.slice(-12).map((message) => ({
      role: message.role,
      content: message.content,
    }));

    const payload = {
      message: input.message,
      language: LANGUAGE_NAME[input.language],
      pendingField: input.pendingField,
      draft: input.draft,
      fieldSources: input.fieldSources,
      history,
    };

    const result = await this.gateway.execute({
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: JSON.stringify(payload) },
      ],
      temperature: 0.2,
      // Reasoning models spend output tokens on hidden reasoning before the
      // JSON answer; 1800 was consumed entirely and produced empty content.
      maxTokens: 4096,
      responseFormat: 'json_object',
    });

    let parsed: Record<string, unknown>;
    try {
      parsed = parseJsonObject(result.content);
    } catch (error) {
      this.logger.warn(
        `LLM returned unparseable JSON (model=${result.model}, contentLength=${result.content.length}, ` +
          `completionTokens=${result.usage?.completionTokens ?? '?'}): ${
            error instanceof Error ? error.message : 'unknown'
          }`,
      );
      throw new Error('AI response was not valid JSON; please try again.');
    }

    const updates = sanitizeDraftPatch(parsed.updates);
    let suggested = sanitizeDraftPatch(parsed.suggested);

    // Never let the model suggest critical fields the user has not confirmed:
    // mandatory missing fields (expiry, risk) are asked, not assumed.
    delete suggested.expiry;
    if (suggested.risk) {
      delete suggested.risk.overallStopLoss;
      if (Object.keys(suggested.risk).length === 0) delete suggested.risk;
    }

    // Deterministic safety net: the local parser runs on every turn and fills
    // only keys/clauses the LLM did not supply. This protects compound
    // conditions (for example expiry day AND spot < open) from silent model
    // omissions while never overwriting an explicit model update.
    const localResult = this.local.interpret(input);
    mergeMissingLocalUpdates(updates, localResult.updates);
    for (const [key, value] of Object.entries(localResult.suggested ?? {})) {
      if (value === undefined) continue;
      if ((suggested as Record<string, unknown>)[key] === undefined) {
        (suggested as Record<string, unknown>)[key] = value;
      }
    }

    const reply =
      typeof parsed.reply === 'string' && parsed.reply.trim()
        ? parsed.reply.trim().slice(0, 4000)
        : localResult.reply;

    const language: AiLanguage =
      parsed.language === 'hi' || parsed.language === 'gu' || parsed.language === 'en'
        ? parsed.language
        : detectLanguage(input.message) ?? input.language;

    return {
      reply,
      updates,
      suggested,
      assumptions: stringList(parsed.assumptions, 8),
      unresolved: stringList(parsed.unresolved, 8),
      language,
    };
  }

  async explain(
    config: AiStrategyConfiguration,
    validation: AiValidationReport,
    language: AiLanguage,
  ): Promise<string> {
    const result = await this.gateway.execute({
      messages: [
        {
          role: 'system',
          content:
            `Explain this options strategy configuration in simple ${LANGUAGE_NAME[language]}. ` +
            'Use at most 150 words. Include strategy name, underlying/expiry, entry logic, legs, ' +
            'stop loss/target/risk limits, assumptions and any validation warnings. ' +
            'Never claim profitability, guaranteed safety or expected returns. ' +
            'End with one line: saving does not activate live trading.',
        },
        {
          role: 'user',
          content: JSON.stringify({
            config,
            validationErrors: validation.errors,
            validationWarnings: validation.warnings,
            backtest: validation.backtest,
          }),
        },
      ],
      temperature: 0.3,
      maxTokens: 2048,
    });

    const text = result.content.trim();
    return text.length > 0 ? text.slice(0, 4000) : buildExplanation(config, validation, language);
  }
}
