import { Injectable, Logger } from '@nestjs/common';
import {
  AiLanguage,
  AiStrategyConfiguration,
  AiValidationReport,
  Interpretation,
  InterpretInput,
} from './ai-strategy.types';
import { LocalStrategyInterpreter } from './local-strategy-interpreter';
import { InterpreterMode, LlmStrategyInterpreter } from './llm-strategy-interpreter';

export interface InterpretOutcome {
  interpretation: Interpretation;
  interpreter: InterpreterMode;
}

/**
 * Sprint 24 — chooses the interpreter and never hides a fallback.
 *
 * When `LLM_API_KEY` is a real key the LLM interprets the message. Otherwise —
 * or if the LLM call fails — the deterministic local parser runs and the API
 * response tells the UI which one handled the turn, so a local parse is never
 * presented as an LLM response.
 */
@Injectable()
export class StrategyInterpreterService {
  private readonly logger = new Logger(StrategyInterpreterService.name);

  constructor(
    private readonly llm: LlmStrategyInterpreter,
    private readonly local: LocalStrategyInterpreter,
  ) {}

  mode(): InterpreterMode {
    return this.llm.isConfigured() ? 'llm' : 'local';
  }

  async interpret(input: InterpretInput): Promise<InterpretOutcome> {
    if (this.llm.isConfigured()) {
      try {
        const interpretation = await this.llm.interpret(input);
        return { interpretation, interpreter: 'llm' };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'AI request failed';
        this.logger.warn(`LLM interpreter failed, falling back to local parser: ${message}`);
        const interpretation = this.local.interpret(input);
        return {
          interpreter: 'local',
          interpretation: {
            ...interpretation,
            assumptions: [
              ...interpretation.assumptions,
              `AI service was unavailable (${message.slice(0, 160)}); the local requirement parser handled this turn.`,
            ],
          },
        };
      }
    }
    return { interpretation: this.local.interpret(input), interpreter: 'local' };
  }

  async explain(
    config: AiStrategyConfiguration,
    validation: AiValidationReport,
    language: AiLanguage,
  ): Promise<{ explanation: string; interpreter: InterpreterMode }> {
    if (this.llm.isConfigured()) {
      try {
        const explanation = await this.llm.explain(config, validation, language);
        return { explanation, interpreter: 'llm' };
      } catch (error) {
        this.logger.warn(
          `LLM explanation failed, using deterministic explanation: ${
            error instanceof Error ? error.message : 'unknown'
          }`,
        );
      }
    }
    return {
      explanation: this.local.explain(config, validation, language),
      interpreter: 'local',
    };
  }
}
