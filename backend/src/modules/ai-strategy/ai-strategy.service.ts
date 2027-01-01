import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  AIStrategyConversation,
  AIStrategyGenerationRecord,
  AiApprovalDecision,
  AiConversationStatus,
  Prisma,
} from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import { PrismaService } from '../../common/prisma.service';
import { validateRiskConfig } from '../external-source/risk-config';
import { StrategyTestingService } from '../strategy-testing/strategy-testing.service';
import {
  AiChatMessage,
  AiLanguage,
  AiPreview,
  AiQuestion,
  AiStrategyConfiguration,
  AiStrategyDraft,
  AiValidationReport,
  FieldSource,
  Interpretation,
  MandatoryField,
} from './ai-strategy.types';
import {
  buildExplanation,
  buildAiStrategyConfig,
  toStrategyBuilderPayload,
} from './ai-config-builder';
import { validateAiConfiguration } from './ai-validation';
import {
  buildQuestions,
  computeMissingFields,
  finalizeSources,
  mergeInterpretation,
} from './ai-field-registry';
import { detectLanguage, LocalStrategyInterpreter } from './local-strategy-interpreter';
import { StrategyInterpreterService, InterpretOutcome } from './strategy-interpreter.service';
import { AiAttachmentService } from './ai-attachment.service';

/**
 * Sprint 24 â€” Mode 3 orchestration (Part 6 / Part 11).
 *
 * The lifecycle is deliberately explicit:
 *
 *   message â†’ merge (user beats suggestion) â†’ questions OR structured generation
 *   generation â†’ deterministic validation â†’ explanation
 *   approval â†’ recorded, no write to Strategy / RuleTemplate
 *   save (only after APPROVED) â†’ Strategy + StrategyVersion + RuleTemplate +
 *          RuleTemplateVersion, strategy DRAFT, no instance, no execution
 */

const GREETING: Record<AiLanguage, string> = {
  en: "Describe the trading idea you want to build. I'll ask for anything missing, then show the full configuration for your approval before anything is saved.",
  hi: 'à¤œà¤¿à¤¸ trading idea à¤•à¥‹ à¤¬à¤¨à¤¾à¤¨à¤¾ à¤šà¤¾à¤¹à¤¤à¥‡ à¤¹à¥ˆà¤‚ à¤‰à¤¸à¥‡ à¤¬à¤¤à¤¾à¤‡à¤à¥¤ à¤œà¥‹ à¤œà¤¾à¤¨à¤•à¤¾à¤°à¥€ à¤•à¤® à¤¹à¥‹à¤—à¥€ à¤®à¥ˆà¤‚ à¤ªà¥‚à¤›à¥‚à¤à¤—à¤¾, à¤«à¤¿à¤° save à¤•à¤°à¤¨à¥‡ à¤¸à¥‡ à¤ªà¤¹à¤²à¥‡ à¤ªà¥‚à¤°à¤¾ configuration approval à¤•à¥‡ à¤²à¤¿à¤ à¤¦à¤¿à¤–à¤¾à¤Šà¤à¤—à¤¾à¥¤',
  gu: 'àªœà«‡ trading idea àª¬àª¨àª¾àªµàªµà«€ àª¹à«‹àª¯ àª¤à«‡ àªœàª£àª¾àªµà«‹. àª–à«‚àªŸàª¤à«€ àª®àª¾àª¹àª¿àª¤à«€ àª¹à«àª‚ àªªà«‚àª›à«€àª¶, àªªàª›à«€ save àª•àª°àª¤àª¾àª‚ àªªàª¹à«‡àª²àª¾àª‚ àª†àª–à«àª‚ configuration approval àª®àª¾àªŸà«‡ àª¦à«‡àª–àª¾àª¡à«€àª¶.',
};

const READY_LINE: Record<AiLanguage, string> = {
  en: 'The configuration is ready for review and approval.',
  hi: 'Configuration review à¤”à¤° approval à¤•à¥‡ à¤²à¤¿à¤ à¤¤à¥ˆà¤¯à¤¾à¤° à¤¹à¥ˆà¥¤',
  gu: 'Configuration review àª…àª¨à«‡ approval àª®àª¾àªŸà«‡ àª¤à«ˆàª¯àª¾àª° àª›à«‡.',
};

const SAVED_LINE: Record<AiLanguage, string> = {
  en: 'Saved as a draft strategy. Live trading is not activated â€” deploy it through the normal authorisation workflow.',
  hi: 'Draft strategy à¤•à¥‡ à¤°à¥‚à¤ª à¤®à¥‡à¤‚ save à¤¹à¥‹ à¤—à¤ˆà¥¤ Live trading activate à¤¨à¤¹à¥€à¤‚ à¤¹à¥à¤ˆ â€” à¤¸à¤¾à¤®à¤¾à¤¨à¥à¤¯ authorisation workflow à¤¸à¥‡ deploy à¤•à¤°à¥‡à¤‚à¥¤',
  gu: 'Draft strategy àª¤àª°à«€àª•à«‡ save àª¥àªˆ àª—àªˆ. Live trading activate àª¥àªˆ àª¨àª¥à«€ â€” àª¸àª¾àª®àª¾àª¨à«àª¯ authorisation workflow àª¥à«€ deploy àª•àª°à«‹.',
};

export interface SessionSummary {
  id: string;
  title: string;
  language: AiLanguage;
  status: AiConversationStatus;
  createdAt: Date;
  updatedAt: Date;
  savedStrategyId: string | null;
  savedTemplateId: string | null;
  messageCount: number;
}

export interface SessionDetail {
  id: string;
  title: string;
  language: AiLanguage;
  status: AiConversationStatus;
  messages: AiChatMessage[];
  draft: AiStrategyDraft;
  fieldSources: Record<string, FieldSource>;
  pendingQuestions: AiQuestion[];
  assumptions: string[];
  warnings: string[];
  interpreter: 'llm' | 'local';
  preview: AiPreview;
  approvals: Array<{
    id: string;
    decision: AiApprovalDecision;
    notes: string | null;
    configHash: string;
    decidedById: string | null;
    createdAt: Date;
    strategyId: string | null;
    ruleTemplateId: string | null;
  }>;
  savedStrategyId: string | null;
  savedTemplateId: string | null;
  savedTemplateCode: string | null;
  attachments: Array<{
    id: string;
    filename: string;
    mimeType: string;
    size: number;
    kind: string;
    charCount: number;
    preview: string;
    createdAt: Date;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

function hashConfig(config: unknown): string {
  const normalise = (value: unknown): unknown => {
    if (value === null || value === undefined) return null;
    if (Array.isArray(value)) return value.map(normalise);
    if (typeof value === 'object') {
      const record = value as Record<string, unknown>;
      const sorted: Record<string, unknown> = {};
      for (const key of Object.keys(record).sort()) {
        if (record[key] === undefined) continue;
        sorted[key] = normalise(record[key]);
      }
      return sorted;
    }
    return value;
  };
  return createHash('sha256').update(JSON.stringify(normalise(config))).digest('hex');
}

const SUGGESTED_FIELD_LABELS: Record<string, string> = {
  name: 'Strategy name',
  description: 'Description',
  underlying: 'Underlying',
  exchange: 'Exchange',
  segment: 'Segment',
  strategyType: 'Strategy type',
  expiry: 'Expiry',
  marketConditions: 'Market conditions',
  entryConditions: 'Entry conditions',
  exitConditions: 'Exit conditions',
  ivConditions: 'IV conditions',
  deltaConditions: 'Delta conditions',
  strikeSelection: 'Strike selection',
  legs: 'Leg structure',
  quantity: 'Quantity',
  risk: 'Risk limits',
  executionPreferences: 'Execution preferences',
};

/** Human-readable warning for every value that came from the AI, not the user. */
function sourceWarnings(fieldSources: Record<string, FieldSource>): string[] {
  const suggested = Object.entries(fieldSources)
    .filter(([, source]) => source === 'AI_SUGGESTED')
    .map(([key]) => SUGGESTED_FIELD_LABELS[key] ?? key);
  if (suggested.length === 0) return [];
  return [
    `AI-suggested values (confirm or change them before approval): ${suggested.join(', ')}.`,
  ];
}

@Injectable()
export class AiStrategyService {
  private readonly logger = new Logger(AiStrategyService.name);
  private readonly conversationLocks = new Map<string, Promise<unknown>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly interpreters: StrategyInterpreterService,
    private readonly localInterpreter: LocalStrategyInterpreter,
    @Optional() private readonly attachmentExtractor?: AiAttachmentService,
    @Optional() private readonly strategyTesting?: StrategyTestingService,
  ) {}

  /** Automatic affected-suite regression after an AI-authored strategy is saved/changed. */
  private scheduleStrategyTesting(strategyId?: string | null, userId?: string): void {
    if (!strategyId || !this.strategyTesting) return;
    if (process.env.STRATEGY_TESTING_AUTO_REGRESSION === 'false') return;
    if (process.env.NODE_ENV === 'test' && process.env.STRATEGY_TESTING_FORCE_AUTO !== 'true') return;
    try {
      void this.strategyTesting
        .afterStrategyChange(
          strategyId,
          ['entryRules', 'exitConfig', 'stopLossConfig', 'riskPolicy', 'adjustmentPlan', 'legs', 'positionSizing', 'portfolioRules', 'reentryConditions'],
          { userId: userId ?? null },
        )
        .catch((err) => this.logger.warn(`Post-save AI strategy regression failed for ${strategyId}: ${err?.message ?? err}`));
    } catch (err: any) {
      this.logger.warn(`Post-save AI strategy regression could not start for ${strategyId}: ${err?.message ?? err}`);
    }
  }

  /** Serializes mutations of one conversation inside this process. */
  private async withConversationLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.conversationLocks.get(id) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const queued = previous.catch(() => undefined).then(() => gate);
    this.conversationLocks.set(id, queued);
    await previous.catch(() => undefined);
    try {
      return await fn();
    } finally {
      release();
      if (this.conversationLocks.get(id) === queued) this.conversationLocks.delete(id);
    }
  }

  // ---------------------------------------------------------------- sessions

  async createSession(
    userId: string,
    input: { title?: string; language?: AiLanguage | 'auto' } = {},
  ): Promise<SessionDetail> {
    const language: AiLanguage =
      input.language === 'hi' || input.language === 'gu' ? input.language : 'en';
    const now = new Date().toISOString();
    const messages: AiChatMessage[] = [
      { role: 'assistant', content: GREETING[language], at: now, kind: 'text' },
    ];
    const fieldSources = finalizeSources({}, {});
    const pendingQuestions = buildQuestions(computeMissingFields({}), language);

    const conversation = await this.prisma.aIStrategyConversation.create({
      data: {
        userId,
        title: (input.title?.trim() || 'New AI strategy').slice(0, 120),
        language,
        status: AiConversationStatus.ACTIVE,
        messages: messages as unknown as Prisma.InputJsonValue,
        requirements: {} as Prisma.InputJsonValue,
        fieldSources: fieldSources as unknown as Prisma.InputJsonValue,
        pendingQuestions: pendingQuestions as unknown as Prisma.InputJsonValue,
        assumptions: [] as unknown as Prisma.InputJsonValue,
        warnings: [] as unknown as Prisma.InputJsonValue,
      },
    });

    return this.toDetail(conversation);
  }

  async listSessions(userId: string, isAdmin: boolean): Promise<SessionSummary[]> {
    const conversations = await this.prisma.aIStrategyConversation.findMany({
      where: isAdmin ? undefined : { userId },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });

    return conversations.map((conversation) => {
      const messages = this.asMessages(conversation.messages);
      return {
        id: conversation.id,
        title: conversation.title,
        language: conversation.language as AiLanguage,
        status: conversation.status,
        createdAt: conversation.createdAt,
        updatedAt: conversation.updatedAt,
        savedStrategyId: conversation.savedStrategyId,
        savedTemplateId: conversation.savedTemplateId,
        messageCount: messages.length,
      };
    });
  }

  async getSession(id: string, userId: string, role?: string): Promise<SessionDetail> {
    const conversation = await this.loadOwned(id, userId, role);
    return this.toDetail(conversation);
  }

  // ---------------------------------------------------------------- messages

  /** Part 11 "Submit Requirement" and "Ask Clarification" share one pipeline. */
  async submitMessage(
    id: string,
    userId: string,
    role: string | undefined,
    input: {
      message: string;
      /** Internal display override (attachment extraction shows a concise message). */
      displayMessage?: string;
      messageKind?: AiChatMessage['kind'];
      attachmentId?: string;
      attachmentName?: string;
    },
  ): Promise<SessionDetail & { reply: string }> {
    return this.withConversationLock(`conversation:${id}`, () =>
      this.submitMessageLocked(id, userId, role, input),
    );
  }

  private async submitMessageLocked(
    id: string,
    userId: string,
    role: string | undefined,
    input: {
      message: string;
      displayMessage?: string;
      messageKind?: AiChatMessage['kind'];
      attachmentId?: string;
      attachmentName?: string;
    },
  ): Promise<SessionDetail & { reply: string }> {
    const message = (input.message ?? '').trim();
    if (!message) throw new BadRequestException('message is required');
    const isAttachmentTurn = input.messageKind === 'attachment';
    if (message.length > (isAttachmentTurn ? 20000 : 4000)) {
      throw new BadRequestException(
        `message is too long (max ${isAttachmentTurn ? 20000 : 4000} characters)`,
      );
    }

    const conversation = await this.loadOwned(id, userId, role);
    if (conversation.status === AiConversationStatus.SAVED) {
      throw new ConflictException(
        'This conversation is already saved. Start a new session or edit the saved strategy in the manual builder.',
      );
    }

    const draft = this.asDraft(conversation.requirements);
    const fieldSources = this.asSources(conversation.fieldSources);
    const messages = this.asMessages(conversation.messages);
    const pendingQuestions = this.asQuestions(conversation.pendingQuestions);
    const language = (conversation.language as AiLanguage) ?? 'en';
    const pendingField: MandatoryField | null = pendingQuestions[0]?.field ?? null;
    const defaultTitle = !conversation.title?.trim() || conversation.title.trim() === 'New AI strategy';
    const derivedTitle = (input.displayMessage ?? message).replace(/\s+/g, ' ').trim().slice(0, 80) || 'New AI strategy';
    const titlePatch = defaultTitle ? { title: derivedTitle } : {};

    const outcome: InterpretOutcome = await this.interpreters.interpret({
      message,
      history: messages,
      draft,
      fieldSources,
      pendingField,
      language,
    });
    const interpretation: Interpretation = outcome.interpretation;

    const languageOut =
      interpretation.language ??
      detectLanguage(message) ??
      language;

    const merged = mergeInterpretation(draft, fieldSources, interpretation);
    const nextSources = finalizeSources(merged.draft, merged.fieldSources);

    const assumptions = dedupe([
      ...this.asStringArray(conversation.assumptions),
      ...interpretation.assumptions,
    ]).slice(0, 20);
    const unresolved = dedupe(interpretation.unresolved).slice(0, 10);

    const now = new Date().toISOString();
    const nextMessages: AiChatMessage[] = [
      ...messages,
      {
        role: 'user',
        content: input.displayMessage ?? message,
        at: now,
        ...(isAttachmentTurn
          ? {
              kind: 'attachment' as const,
              attachmentId: input.attachmentId,
              attachmentName: input.attachmentName,
            }
          : {}),
      },
    ];

    const missing = computeMissingFields(merged.draft);

    if (missing.length > 0) {
      const questions = buildQuestions(missing, languageOut);
      // Ask ALL pending mandatory questions before any strategy is built.
      const questionList = questions
        .map((question, index) => (questions.length === 1 ? question.text : `${index + 1}. ${question.text}`))
        .join('\n');
      const reply = [interpretation.reply, questionList].filter(Boolean).join('\n\n');
      nextMessages.push({ role: 'assistant', content: reply, at: new Date().toISOString(), kind: 'question' });

      const updated = await this.prisma.aIStrategyConversation.update({
        where: { id: conversation.id },
        data: {
          ...titlePatch,
          language: languageOut,
          status: AiConversationStatus.ACTIVE,
          messages: nextMessages as unknown as Prisma.InputJsonValue,
          requirements: merged.draft as unknown as Prisma.InputJsonValue,
          fieldSources: nextSources as unknown as Prisma.InputJsonValue,
          pendingQuestions: questions as unknown as Prisma.InputJsonValue,
          assumptions: assumptions as unknown as Prisma.InputJsonValue,
          warnings: unresolved as unknown as Prisma.InputJsonValue,
          latestGenerationId: null,
          approvedGenerationId: null,
        },
      });

      const detail = await this.toDetail(updated);
      return { ...detail, reply };
    }

    // Complete â†’ build the canonical config, validate, store a generation.
    const unresolvedForConfig = unresolved;
    const config = buildAiStrategyConfig(merged.draft, nextSources, {
      assumptions,
      warnings: duplicateWarnings(nextSources),
      unresolved: unresolvedForConfig,
    });
    const validation = validateAiConfiguration(config);
    const explanation = buildExplanation(config, validation, languageOut);

    const generation = await this.createGeneration(
      conversation.id,
      config,
      validation,
      nextSources,
      explanation,
      userId,
    );

    const status = validation.ok
      ? AiConversationStatus.CONFIGURATION_READY
      : AiConversationStatus.ACTIVE;
    const tail = validation.ok
      ? READY_LINE[languageOut]
      : `Validation found ${validation.errors.length} issue(s): ${validation.errors
          .map((issue) => issue.message)
          .join('; ')}`;
    const reply = [interpretation.reply, tail].filter(Boolean).join('\n\n');
    nextMessages.push({ role: 'assistant', content: reply, at: new Date().toISOString(), kind: 'config' });

    const updated = await this.prisma.aIStrategyConversation.update({
      where: { id: conversation.id },
      data: {
        ...titlePatch,
        language: languageOut,
        status,
        messages: nextMessages as unknown as Prisma.InputJsonValue,
        requirements: merged.draft as unknown as Prisma.InputJsonValue,
        fieldSources: nextSources as unknown as Prisma.InputJsonValue,
        pendingQuestions: [] as unknown as Prisma.InputJsonValue,
        assumptions: assumptions as unknown as Prisma.InputJsonValue,
        warnings: validation.warnings.map((warning) => warning.message) as unknown as Prisma.InputJsonValue,
        latestGenerationId: generation.id,
        approvedGenerationId: null,
      },
    });

    const detail = await this.toDetail(updated);
    return { ...detail, reply };
  }

  // ---------------------------------------------------------------- attachments

  /**
   * Uploads a file/image as user-provided strategy details. Text/PDF/DOCX/image
   * OCR is extracted server-side, stored with the conversation, then processed
   * through the same interpretation pipeline (so missing mandatory fields still
   * produce pending questions before any configuration is built).
   */
  async addAttachment(
    id: string,
    userId: string,
    role: string | undefined,
    file: { buffer: Buffer; filename: string; mimetype?: string; size?: number },
  ) {
    const conversation = await this.loadOwned(id, userId, role);
    if (
      conversation.status === AiConversationStatus.SAVED ||
      conversation.status === AiConversationStatus.CANCELLED
    ) {
      throw new ConflictException('This conversation is read-only; start a new session to add files.');
    }
    const extractor = this.attachmentExtractor ?? new AiAttachmentService();
    const extracted = await extractor.extract({
      buffer: file.buffer,
      filename: file.filename,
      mimetype: file.mimetype,
    });
    const saved = await this.prisma.aiStrategyAttachment.create({
      data: {
        conversationId: conversation.id,
        filename: file.filename,
        mimeType: file.mimetype || 'application/octet-stream',
        size: file.size ?? file.buffer.length,
        kind: extracted.kind,
        extractedText: extracted.text,
        charCount: extracted.charCount,
      },
    });

    const aiMessage =
      `Attached file "${saved.filename}" (${saved.kind}) contains the following strategy details provided by the user:\n` +
      extracted.text;
    const previewLimit = 1200;
    const preview =
      extracted.text.length > previewLimit
        ? `${extracted.text.slice(0, previewLimit)}\nâ€¦ [${extracted.charCount} characters total; full extracted text stored]`
        : extracted.text;
    const displayMessage =
      `ðŸ“Ž ${saved.filename} Â· ${saved.kind} Â· ${Math.max(1, Math.ceil(saved.size / 1024))} KB\n${preview}`;

    const result = await this.submitMessage(id, userId, role, {
      message: aiMessage,
      displayMessage,
      messageKind: 'attachment',
      attachmentId: saved.id,
      attachmentName: saved.filename,
    });
    return {
      ...result,
      attachment: {
        id: saved.id,
        filename: saved.filename,
        mimeType: saved.mimeType,
        size: saved.size,
        kind: saved.kind,
        charCount: saved.charCount,
        createdAt: saved.createdAt,
      },
    };
  }

  async removeAttachment(
    id: string,
    attachmentId: string,
    userId: string,
    role?: string,
  ): Promise<SessionDetail> {
    const conversation = await this.loadOwned(id, userId, role);
    if (conversation.status === AiConversationStatus.SAVED) {
      throw new ConflictException('This conversation is already saved.');
    }
    const row = await this.prisma.aiStrategyAttachment.findFirst({
      where: { id: attachmentId, conversationId: conversation.id },
    });
    if (!row) throw new NotFoundException('attachment not found');
    await this.prisma.aiStrategyAttachment.delete({ where: { id: row.id } });
    return this.toDetail(conversation);
  }

  // ---------------------------------------------------------------- generate / validate / explain

  /** Part 11 "Generate Structured Configuration". Idempotent for an unchanged draft. */
  async generateConfiguration(id: string, userId: string, role?: string): Promise<SessionDetail> {
    return this.withConversationLock(`conversation:${id}`, () =>
      this.generateConfigurationLocked(id, userId, role),
    );
  }

  private async generateConfigurationLocked(id: string, userId: string, role?: string): Promise<SessionDetail> {
    const conversation = await this.loadOwned(id, userId, role);
    if (conversation.status === AiConversationStatus.SAVED) {
      return this.toDetail(conversation);
    }

    const draft = this.asDraft(conversation.requirements);
    const fieldSources = this.asSources(conversation.fieldSources);
    const missing = computeMissingFields(draft);
    const language = (conversation.language as AiLanguage) ?? 'en';

    if (missing.length > 0) {
      const questions = buildQuestions(missing, language);
      return this.toDetail(
        await this.prisma.aIStrategyConversation.update({
          where: { id: conversation.id },
          data: {
            status: AiConversationStatus.ACTIVE,
            pendingQuestions: questions as unknown as Prisma.InputJsonValue,
            latestGenerationId: null,
          },
        }),
      );
    }

    const assumptions = this.asStringArray(conversation.assumptions);
    const config = buildAiStrategyConfig(draft, fieldSources, {
      assumptions,
      warnings: duplicateWarnings(fieldSources),
      unresolved: this.asStringArray(conversation.warnings).slice(0, 5),
    });
    const validation = validateAiConfiguration(config);

    const existing = conversation.latestGenerationId
      ? await this.prisma.aIStrategyGenerationRecord.findUnique({
          where: { id: conversation.latestGenerationId },
        })
      : null;

    if (
      existing &&
      hashConfig(existing.config) === hashConfig(config as unknown) &&
      existing.validation &&
      hashConfig(existing.validation) === hashConfig(validation as unknown)
    ) {
      return this.toDetail(conversation);
    }

    const explanation = buildExplanation(config, validation, language);
    const generation = await this.createGeneration(
      conversation.id,
      config,
      validation,
      fieldSources,
      explanation,
      userId,
    );
    const status = validation.ok
      ? AiConversationStatus.CONFIGURATION_READY
      : AiConversationStatus.ACTIVE;
    const updated = await this.prisma.aIStrategyConversation.update({
      where: { id: conversation.id },
      data: {
        status,
        pendingQuestions: [] as unknown as Prisma.InputJsonValue,
        latestGenerationId: generation.id,
        approvedGenerationId: null,
        warnings: validation.warnings.map((warning) => warning.message) as unknown as Prisma.InputJsonValue,
      },
    });
    return this.toDetail(updated);
  }

  async validateConfiguration(id: string, userId: string, role?: string) {
    const conversation = await this.loadOwned(id, userId, role);
    const draft = this.asDraft(conversation.requirements);
    const missing = computeMissingFields(draft);
    const language = (conversation.language as AiLanguage) ?? 'en';

    if (missing.length > 0) {
      return {
        ok: false,
        missingFields: missing,
        questions: buildQuestions(missing, language),
        validation: null as AiValidationReport | null,
      };
    }

    const sources = this.asSources(conversation.fieldSources);
    const config = buildAiStrategyConfig(draft, sources, {
      assumptions: this.asStringArray(conversation.assumptions),
      warnings: duplicateWarnings(sources),
    });
    const validation = validateAiConfiguration(config);
    return { ok: validation.ok, missingFields: [], questions: [], validation };
  }

  /** Part 11 "Generate Explanation" â€” never claims profitability. */
  async explainSession(
    id: string,
    userId: string,
    role?: string,
  ): Promise<{ explanation: string; interpreter: 'llm' | 'local'; session: SessionDetail }> {
    const conversation = await this.loadOwned(id, userId, role);
    const language = (conversation.language as AiLanguage) ?? 'en';
    const generation = conversation.latestGenerationId
      ? await this.prisma.aIStrategyGenerationRecord.findUnique({
          where: { id: conversation.latestGenerationId },
        })
      : null;

    if (!generation) {
      const missing = computeMissingFields(this.asDraft(conversation.requirements));
      throw new BadRequestException(
        missing.length > 0
          ? `Complete the requirement before asking for an explanation (missing: ${missing.join(', ')})`
          : 'Generate the structured configuration first',
      );
    }

    const config = generation.config as unknown as AiStrategyConfiguration;
    const validation = generation.validation as unknown as AiValidationReport;
    const result = await this.interpreters.explain(config, validation, language);
    await this.prisma.aIStrategyGenerationRecord.update({
      where: { id: generation.id },
      data: { explanation: result.explanation },
    });

    const fresh = await this.loadOwned(id, userId, role);
    return { ...result, session: await this.toDetail(fresh) };
  }

  // ---------------------------------------------------------------- approval & save

  async submitApproval(
    id: string,
    user: { id: string; role?: string },
    input: { generationId: string; decision: AiApprovalDecision; notes?: string; acknowledgeWarnings?: boolean },
  ) {
    return this.withConversationLock(`conversation:${id}`, () =>
      this.submitApprovalLocked(id, user, input),
    );
  }

  private async submitApprovalLocked(
    id: string,
    user: { id: string; role?: string },
    input: { generationId: string; decision: AiApprovalDecision; notes?: string; acknowledgeWarnings?: boolean },
  ) {
    const conversation = await this.loadOwned(id, user.id, user.role);
    if (conversation.status === AiConversationStatus.SAVED) {
      throw new ConflictException('This conversation is already saved.');
    }
    const pendingBeforeApproval = computeMissingFields(this.asDraft(conversation.requirements));
    if (pendingBeforeApproval.length > 0) {
      throw new ConflictException(
        `Pending details must be answered before approving or building a strategy: ${pendingBeforeApproval.join(', ')}`,
      );
    }

    const generation = await this.prisma.aIStrategyGenerationRecord.findFirst({
      where: { id: input.generationId, conversationId: conversation.id },
    });
    if (!generation) throw new NotFoundException('generation not found for this conversation');
    if (conversation.latestGenerationId !== generation.id) {
      throw new ConflictException(
        'This configuration is no longer the latest one. Review the latest configuration and approve that.',
      );
    }

    if (input.decision === AiApprovalDecision.APPROVED) {
      // Idempotent repeat of the same approval.
      if (
        conversation.status === AiConversationStatus.APPROVED &&
        conversation.approvedGenerationId === generation.id
      ) {
        return {
          session: await this.toDetail(conversation),
          approval: await this.prisma.strategyApprovalRecord.findFirstOrThrow({
            where: {
              conversationId: conversation.id,
              generationId: generation.id,
              decision: AiApprovalDecision.APPROVED,
            },
            orderBy: { createdAt: 'desc' },
          }),
          saved: false,
        };
      }

      const config = generation.config as unknown as AiStrategyConfiguration;
      const validation = validateAiConfiguration(config);
      if (!validation.ok) {
        throw new BadRequestException(
          `This configuration has validation errors and cannot be approved: ${validation.errors
            .map((issue) => issue.message)
            .join('; ')}`,
        );
      }
      const acknowledgementCodes = new Set([
        'EXIT_RULE_MISSING',
        'QUANTITY_DEFAULTED',
        'ASSUMPTION_RULE_NOT_IN_CONFIG',
      ]);
      const warningsToAcknowledge = validation.warnings.filter((issue) =>
        acknowledgementCodes.has(issue.code),
      );
      if (warningsToAcknowledge.length > 0 && input.acknowledgeWarnings !== true) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'AI_APPROVAL_WARNINGS_UNACKNOWLEDGED',
          message:
            'This configuration has warnings that require explicit operator acknowledgement before approval: ' +
            warningsToAcknowledge.map((issue) => issue.message).join('; '),
          warnings: warningsToAcknowledge,
        });
      }
    }

    const config = generation.config as unknown as AiStrategyConfiguration;
    const approval = await this.prisma.strategyApprovalRecord.create({
      data: {
        conversationId: conversation.id,
        generationId: generation.id,
        decision: input.decision,
        decidedById: user.id,
        notes: input.notes?.trim() || null,
        configHash: hashConfig(config),
        approvedConfig: generation.config as Prisma.InputJsonValue,
      },
    });

    const nextStatus =
      input.decision === AiApprovalDecision.APPROVED
        ? AiConversationStatus.APPROVED
        : input.decision === AiApprovalDecision.REJECTED
          ? AiConversationStatus.CANCELLED
          : AiConversationStatus.ACTIVE;

    const messages = this.asMessages(conversation.messages);
    const note =
      input.decision === AiApprovalDecision.APPROVED
        ? `Approved configuration (hash ${approval.configHash.slice(0, 12)}). Nothing is live yet â€” save it to create the draft strategy.`
        : input.decision === AiApprovalDecision.REJECTED
          ? 'Configuration rejected. No strategy was created.'
          : 'Changes requested. Describe what to modify and I will regenerate the configuration.';
    messages.push({ role: 'assistant', content: note, at: new Date().toISOString(), kind: 'text' });

    const updated = await this.prisma.aIStrategyConversation.update({
      where: { id: conversation.id },
      data: {
        status: nextStatus,
        approvedGenerationId:
          input.decision === AiApprovalDecision.APPROVED ? generation.id : null,
        messages: messages as unknown as Prisma.InputJsonValue,
      },
    });

    return { session: await this.toDetail(updated), approval, saved: false };
  }

  /**
   * Part 6.7 â€” saves the approved configuration. Creates the base Strategy
   * (DRAFT) and the linked AI_ASSISTED rule template (APPROVED) with version
   * rows. It never creates a StrategyInstance and never calls the execution
   * handoff: saving does not authorise live trading.
   */
  async saveStrategy(
    id: string,
    user: { id: string; role?: string },
    input: { generationId?: string } = {},
  ) {
    return this.withConversationLock(`conversation:${id}`, () =>
      this.saveStrategyLocked(id, user, input),
    );
  }

  private async saveStrategyLocked(
    id: string,
    user: { id: string; role?: string },
    input: { generationId?: string } = {},
  ) {
    const outcome = await this.prisma.$transaction(async (tx) => {
      // Serialize saves per conversation across replicas: a concurrent second
      // save waits and then observes SAVED (idempotent) instead of creating a
      // duplicate Strategy + RuleTemplate.
      if (typeof (tx as unknown as { $executeRaw?: unknown }).$executeRaw === 'function') {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ai-save:${id}`}))`;
      }
      const conversation = await tx.aIStrategyConversation.findUnique({ where: { id } });
      if (!conversation) throw new NotFoundException(`AI strategy session ${id} not found`);
      if (conversation.userId !== user.id && user.role !== 'admin') {
        throw new ForbiddenException('You can only access your own AI strategy sessions');
      }

      if (conversation.status === AiConversationStatus.SAVED && conversation.savedStrategyId) {
        return { kind: 'idempotent' as const, conversation };
      }

      if (conversation.status !== AiConversationStatus.APPROVED || !conversation.approvedGenerationId) {
        throw new ConflictException(
          'Explicit approval is required before saving. Submit an APPROVED decision for the latest configuration first.',
        );
      }
      if (input.generationId && input.generationId !== conversation.approvedGenerationId) {
        throw new ConflictException(
          'The generation being saved is not the approved generation.',
        );
      }

      const generation = await tx.aIStrategyGenerationRecord.findUnique({
        where: { id: conversation.approvedGenerationId },
      });
      if (!generation) throw new NotFoundException('approved generation not found');

      const approval = await tx.strategyApprovalRecord.findFirst({
        where: {
          conversationId: conversation.id,
          generationId: generation.id,
          decision: AiApprovalDecision.APPROVED,
        },
        orderBy: { createdAt: 'desc' },
      });
      if (!approval) {
        throw new ConflictException('No approval record exists for this configuration.');
      }

      const config = generation.config as unknown as AiStrategyConfiguration;
      if (hashConfig(config) !== approval.configHash) {
        throw new ConflictException(
          'The configuration no longer matches the approved hash; re-approve before saving.',
        );
      }
      const validation = validateAiConfiguration(config);
      if (!validation.ok) {
        throw new BadRequestException(
          `Configuration failed validation: ${validation.errors.map((issue) => issue.message).join('; ')}`,
        );
      }
      const riskValidation = validateRiskConfig(config.risk);
      if (!riskValidation.ok) {
        throw new BadRequestException(`Risk configuration is invalid: ${riskValidation.errors.join('; ')}`);
      }

      const payload = toStrategyBuilderPayload(config);
      const owner = await tx.user.findUnique({
        where: { id: user.id },
        select: { name: true },
      });

      const strategy = await tx.strategy.create({
        data: {
          name: payload.name,
          description: payload.description ?? null,
          family: payload.family,
          category: payload.category,
          objective: payload.objective ?? null,
          notes: payload.notes ?? null,
          tags: payload.tags,
          status: 'DRAFT',
          creationMode: 'AI_ASSISTED',
          version: '1.0.0',
          ownerId: user.id,
          owner: owner?.name ?? null,
          marketSelection: payload.marketSelection as Prisma.InputJsonValue,
          eligibility: payload.eligibility as Prisma.InputJsonValue,
          entryRules: payload.entryRules as Prisma.InputJsonValue,
          strikeConfig: payload.strikeConfig as Prisma.InputJsonValue,
          hedgeConfig: payload.hedgeConfig as Prisma.InputJsonValue,
          positionSizing: payload.positionSizing as Prisma.InputJsonValue,
          adjustments: payload.adjustments as Prisma.InputJsonValue,
          stopLossConfig: payload.stopLossConfig as Prisma.InputJsonValue,
          riskPolicy: payload.riskPolicy as Prisma.InputJsonValue,
          adjustmentPlan: payload.adjustmentPlan as Prisma.InputJsonValue,
          exitConfig: payload.exitConfig as Prisma.InputJsonValue,
          portfolioRules: payload.portfolioRules as Prisma.InputJsonValue,
          journalConfig: payload.journalConfig as Prisma.InputJsonValue,
          legRelationship: payload.legRelationship as Prisma.InputJsonValue,
          widthConfig: payload.widthConfig as Prisma.InputJsonValue,
          legs: {
            create: payload.legs.map((leg) => ({
              legNumber: Number(leg.legNumber),
              action: String(leg.action),
              side: String(leg.side),
              strikeMethod: String(leg.strikeMethod),
              strikeDistance: Number(leg.strikeDistance ?? 0),
              expiry: String(leg.expiry ?? config.expiry),
              quantity: Number(leg.quantity ?? 1),
              lotRatio: 1,
              hedgeEnabled: false,
              adjustmentAllowed: true,
              independentStop: false,
              independentExit: false,
              enabled: true,
              ...(typeof leg.delta === 'number' ? { delta: leg.delta } : {}),
              ...(typeof leg.premium === 'number' ? { premium: leg.premium } : {}),
            })),
          },
        },
        include: { legs: { orderBy: { legNumber: 'asc' } } },
      });

      await tx.strategyVersion.create({
        data: {
          strategyId: strategy.id,
          version: 1,
          snapshot: strategy as unknown as Prisma.InputJsonValue,
          changes: 'Created with the AI strategy builder (approved configuration)',
          createdBy: user.id,
        },
      });

      const templateCode = await this.allocateTemplateCode(tx, strategy.name);
      const template = await tx.strategyRuleTemplate.create({
        data: {
          templateCode,
          name: strategy.name,
          description: strategy.description ?? null,
          creationMode: 'AI_ASSISTED',
          baseStrategyId: strategy.id,
          baseStrategyVersion: strategy.version,
          status: 'APPROVED',
          configVersion: 1,
          riskConfig: config.risk as Prisma.InputJsonValue,
          isActive: true,
          createdById: user.id,
        },
      });

      await tx.strategyRuleTemplateVersion.create({
        data: {
          ruleTemplateId: template.id,
          version: 1,
          name: strategy.name,
          riskConfig: config.risk as Prisma.InputJsonValue,
          changeNote: `Approved AI configuration (hash ${approval.configHash.slice(0, 12)})`,
          createdById: user.id,
        },
      });

      await tx.strategyApprovalRecord.update({
        where: { id: approval.id },
        data: { strategyId: strategy.id, ruleTemplateId: template.id },
      });

      const messages = this.asMessages(conversation.messages);
      messages.push({
        role: 'assistant',
        content: `${SAVED_LINE[(conversation.language as AiLanguage) ?? 'en']} Strategy ${strategy.id} Â· template ${template.templateCode}.`,
        at: new Date().toISOString(),
        kind: 'saved',
      });

      const updated = await tx.aIStrategyConversation.update({
        where: { id: conversation.id },
        data: {
          status: AiConversationStatus.SAVED,
          savedStrategyId: strategy.id,
          savedTemplateId: template.id,
          messages: messages as unknown as Prisma.InputJsonValue,
        },
      });

      return { kind: 'saved' as const, strategy, template, updated };
    }, { timeout: 30_000 });

    if (outcome.kind === 'idempotent') {
      return {
        session: await this.toDetail(outcome.conversation),
        saved: true,
        idempotent: true,
        strategyId: outcome.conversation.savedStrategyId,
        templateId: outcome.conversation.savedTemplateId,
      };
    }

    this.logger.log(
      `AI strategy saved: conversation ${id} â†’ strategy ${outcome.strategy.id}, template ${outcome.template.templateCode} (DRAFT, not live)`,
    );
    // A newly saved AI-authored strategy goes through the mandatory testing framework automatically.
    this.scheduleStrategyTesting(outcome.strategy.id, user.id);

    return {
      session: await this.toDetail(outcome.updated),
      saved: true,
      idempotent: false,
      strategyId: outcome.strategy.id,
      templateId: outcome.template.id,
      templateCode: outcome.template.templateCode,
    };
  }

  // ---------------------------------------------------------------- internals

  private async loadOwned(
    id: string,
    userId: string,
    role?: string,
  ): Promise<AIStrategyConversation> {
    const conversation = await this.prisma.aIStrategyConversation.findUnique({ where: { id } });
    if (!conversation) throw new NotFoundException(`AI strategy session ${id} not found`);
    if (conversation.userId !== userId && role !== 'admin') {
      throw new ForbiddenException('You can only access your own AI strategy sessions');
    }
    return conversation;
  }

  private async createGeneration(
    conversationId: string,
    config: AiStrategyConfiguration,
    validation: AiValidationReport,
    fieldSources: Record<string, FieldSource>,
    explanation: string,
    userId: string,
  ): Promise<AIStrategyGenerationRecord> {
    const prismaAny = this.prisma as unknown as {
      $transaction?: (fn: (tx: any) => Promise<AIStrategyGenerationRecord>) => Promise<AIStrategyGenerationRecord>;
      $executeRaw?: unknown;
    };
    // Retry on the UNIQUE(conversationId, generationNumber) race if two
    // replicas create a generation for the same conversation concurrently.
    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        const create = async (db: any) => {
          const count = await db.aIStrategyGenerationRecord.count({ where: { conversationId } });
          return db.aIStrategyGenerationRecord.create({
            data: {
              conversationId,
              generationNumber: count + 1,
              config: config as unknown as Prisma.InputJsonValue,
              validation: validation as unknown as Prisma.InputJsonValue,
              explanation,
              fieldSources: fieldSources as unknown as Prisma.InputJsonValue,
              missingFields: [] as unknown as Prisma.InputJsonValue,
              createdById: userId,
            },
          });
        };
        if (
          typeof prismaAny.$transaction === 'function' &&
          typeof prismaAny.$executeRaw === 'function'
        ) {
          return await prismaAny.$transaction(async (tx: any) => {
            if (typeof tx.$executeRaw === 'function') {
              await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ai-gen:${conversationId}`}))`;
            }
            return create(tx);
          });
        }
        return await create(this.prisma);
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002' &&
          attempt < 5
        ) {
          continue;
        }
        throw error;
      }
    }
    throw new ConflictException('Could not allocate a generation number for this conversation');
  }

  private async allocateTemplateCode(
    tx: Prisma.TransactionClient,
    name: string,
  ): Promise<string> {
    const slug = name
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 20) || 'STRATEGY';

    for (let sequence = 1; sequence <= 99; sequence++) {
      const candidate = `AI-${slug}-${String(sequence).padStart(3, '0')}`;
      const existing = await tx.strategyRuleTemplate.findUnique({
        where: { templateCode: candidate },
        select: { id: true },
      });
      if (!existing) return candidate;
    }
    return `AI-${slug}-${randomUUID().slice(0, 8).toUpperCase()}`;
  }

  private async toDetail(conversation: AIStrategyConversation): Promise<SessionDetail> {
    const generation = conversation.latestGenerationId
      ? await this.prisma.aIStrategyGenerationRecord.findUnique({
          where: { id: conversation.latestGenerationId },
        })
      : null;
    const template = conversation.savedTemplateId
      ? await this.prisma.strategyRuleTemplate.findUnique({
          where: { id: conversation.savedTemplateId },
          select: { templateCode: true },
        })
      : null;
    const approvals = await this.prisma.strategyApprovalRecord.findMany({
      where: { conversationId: conversation.id },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    const attachmentRows = await this.prisma.aiStrategyAttachment.findMany({
      where: { conversationId: conversation.id },
      orderBy: { createdAt: 'asc' },
      take: 20,
    });

    const draft = this.asDraft(conversation.requirements);
    const fieldSources = this.asSources(conversation.fieldSources);
    const missingFields = computeMissingFields(draft);
    const language = (conversation.language as AiLanguage) ?? 'en';
    const questions = this.asQuestions(conversation.pendingQuestions);
    const config = generation ? (generation.config as unknown as AiStrategyConfiguration) : null;
    const validation = generation ? (generation.validation as unknown as AiValidationReport) : null;

    const preview: AiPreview = {
      generationId: generation?.id ?? null,
      generationNumber: generation?.generationNumber ?? null,
      status: conversation.status,
      ready:
        (conversation.status === AiConversationStatus.CONFIGURATION_READY ||
          conversation.status === AiConversationStatus.APPROVED ||
          conversation.status === AiConversationStatus.SAVED) &&
        Boolean(generation),
      missingFields,
      questions,
      draft,
      fieldSources,
      config: generation ? config : null,
      validation: generation ? validation : null,
      explanation: generation?.explanation ?? null,
      pendingApproval: conversation.status === AiConversationStatus.APPROVED,
      saved:
        conversation.status === AiConversationStatus.SAVED && conversation.savedStrategyId && conversation.savedTemplateId
          ? {
              strategyId: conversation.savedStrategyId,
              templateId: conversation.savedTemplateId,
              templateCode: template?.templateCode ?? null,
            }
          : null,
    };

    return {
      id: conversation.id,
      title: conversation.title,
      language,
      status: conversation.status,
      messages: this.asMessages(conversation.messages),
      draft,
      fieldSources,
      pendingQuestions: questions.length > 0 ? questions : buildQuestions(missingFields, language),
      assumptions: this.asStringArray(conversation.assumptions),
      warnings: this.asStringArray(conversation.warnings),
      interpreter: this.interpreters.mode(),
      preview,
      approvals: approvals.map((approval) => ({
        id: approval.id,
        decision: approval.decision,
        notes: approval.notes,
        configHash: approval.configHash,
        decidedById: approval.decidedById,
        createdAt: approval.createdAt,
        strategyId: approval.strategyId,
        ruleTemplateId: approval.ruleTemplateId,
      })),
      savedStrategyId: conversation.savedStrategyId,
      savedTemplateId: conversation.savedTemplateId,
      savedTemplateCode: template?.templateCode ?? null,
      attachments: attachmentRows.map((row) => ({
        id: row.id,
        filename: row.filename,
        mimeType: row.mimeType,
        size: row.size,
        kind: row.kind,
        charCount: row.charCount,
        preview: row.extractedText.slice(0, 500),
        createdAt: row.createdAt,
      })),
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
    };
  }

  private asMessages(value: Prisma.JsonValue): AiChatMessage[] {
    return Array.isArray(value) ? (value as unknown as AiChatMessage[]) : [];
  }

  private asDraft(value: Prisma.JsonValue): AiStrategyDraft {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as unknown as AiStrategyDraft)
      : {};
  }

  private asSources(value: Prisma.JsonValue): Record<string, FieldSource> {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as unknown as Record<string, FieldSource>)
      : {};
  }

  private asQuestions(value: Prisma.JsonValue): AiQuestion[] {
    return Array.isArray(value) ? (value as unknown as AiQuestion[]) : [];
  }

  private asStringArray(value: Prisma.JsonValue): string[] {
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string')
      : [];
  }
}

function dedupe(items: string[]): string[] {
  const seen = new Set<string>();
  const output: string[] = [];
  for (const item of items) {
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    output.push(trimmed);
  }
  return output;
}

function duplicateWarnings(sources: Record<string, FieldSource>): string[] {
  return sourceWarnings(sources);
}

export { questionFor } from './ai-field-registry';
