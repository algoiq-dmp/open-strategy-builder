import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { AiStrategyService } from '../modules/ai-strategy/ai-strategy.service';
import { LocalStrategyInterpreter } from '../modules/ai-strategy/local-strategy-interpreter';
import { LlmStrategyInterpreter } from '../modules/ai-strategy/llm-strategy-interpreter';
import { StrategyInterpreterService } from '../modules/ai-strategy/strategy-interpreter.service';

/**
 * Sprint 24 acceptance tests (Part 13 §C AI mode), against real PostgreSQL.
 *
 * Exercises the local interpreter (no LLM key configured) through the real
 * conversation/approval/save pipeline and verifies the database outcome:
 * a DRAFT AI_ASSISTED Strategy + StrategyVersion + APPROVED RuleTemplate +
 * RuleTemplateVersion + approval record, with zero StrategyInstances and no
 * execution handoff.
 */

const TEST_DB = process.env.TEST_DATABASE_URL;
const suite = TEST_DB ? describe : describe.skip;

if (TEST_DB) process.env.DATABASE_URL = TEST_DB;
process.env.LLM_API_KEY = '';

const RUN = `s24_${Date.now().toString(36)}`;

suite('Sprint 24 AI strategy builder (real database)', () => {
  let prisma: PrismaClient;
  let service: AiStrategyService;

  let userAId = '';
  let userBId = '';
  const userIds: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaClient();
    const local = new LocalStrategyInterpreter();
    const llm = new LlmStrategyInterpreter(null as any, local);
    const interpreters = new StrategyInterpreterService(llm, local);
    service = new AiStrategyService(prisma as any, interpreters, local);

    const userA = await prisma.user.create({
      data: { email: `ai-a-${RUN}@test.local`, name: 'AI Tester A', password: 'x', role: 'trader' },
    });
    const userB = await prisma.user.create({
      data: { email: `ai-b-${RUN}@test.local`, name: 'AI Tester B', password: 'x', role: 'trader' },
    });
    userAId = userA.id;
    userBId = userB.id;
    userIds.push(userAId, userBId);
  }, 60000);

  afterAll(async () => {
    if (!prisma) return;
    await prisma.strategyApprovalRecord.deleteMany({ where: { decidedById: { in: userIds } } });
    await prisma.strategyRuleTemplate.deleteMany({ where: { createdById: { in: userIds } } });
    await prisma.strategy.deleteMany({ where: { ownerId: { in: userIds } } });
    await prisma.aIStrategyConversation.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  }, 60000);

  let sessionId = '';
  let generationOneId = '';
  let generationTwoId = '';
  let savedStrategyId = '';
  let savedTemplateId = '';

  it('starts a session with a greeting and all mandatory requirements missing', async () => {
    const session = await service.createSession(userAId, { language: 'en' });

    expect(session.status).toBe('ACTIVE');
    expect(session.messages).toHaveLength(1);
    expect(session.messages[0].role).toBe('assistant');
    expect(session.interpreter).toBe('local');
    expect(session.preview.missingFields).toEqual(
      expect.arrayContaining(['underlying', 'strategyType', 'expiry', 'legs', 'entryConditions', 'risk']),
    );
    expect(session.preview.ready).toBe(false);
    sessionId = session.id;
  });

  it('collects the requirement, records provenance, and asks only for expiry', async () => {
    const result = await service.submitMessage(sessionId, userAId, 'trader', {
      message:
        'I want to create a NIFTY IV-based Iron Condor strategy. Entry should happen when IV percentile is above 70. Maximum acceptable loss should be ₹25,000.',
    });

    expect(result.status).toBe('ACTIVE');
    expect(result.reply).toMatch(/weekly or monthly expiry/i);
    expect(result.preview.missingFields).toEqual(['expiry']);
    expect(result.preview.generationId).toBeNull();
    expect(result.preview.ready).toBe(false);

    expect(result.draft.underlying).toBe('NIFTY');
    expect(result.draft.strategyType).toBe('IRON_CONDOR');
    expect(result.draft.risk?.overallStopLoss).toBe(25000);
    expect(result.draft.legs).toHaveLength(4);
    expect(result.draft.entryConditions?.[0]).toMatchObject({
      field: 'iv_percentile',
      operator: '>=',
      value: 70,
    });

    // Provenance is stored per field.
    expect(result.fieldSources.underlying).toBe('USER');
    expect(result.fieldSources.risk).toBe('USER');
    expect(result.fieldSources.legs).toBe('AI_SUGGESTED');
    expect(result.fieldSources.exchange).toBe('DEFAULT');
    expect(result.fieldSources.expiry).toBe('MISSING');

    // Nothing is saved yet.
    expect(await prisma.strategy.count({ where: { ownerId: userAId } })).toBe(0);
    expect(await prisma.strategyRuleTemplate.count({ where: { createdById: userAId } })).toBe(0);
  }, 30000);

  it('remembers the answer and generates a validated structured configuration', async () => {
    const result = await service.submitMessage(sessionId, userAId, 'trader', { message: 'Weekly.' });

    expect(result.status).toBe('CONFIGURATION_READY');
    expect(result.preview.ready).toBe(true);
    expect(result.preview.missingFields).toEqual([]);
    expect(result.preview.generationNumber).toBe(1);
    expect(result.preview.config?.legs).toHaveLength(4);
    expect(result.preview.config?.expiry).toBe('WEEKLY');
    expect(result.preview.config?.risk.overallStopLoss).toBe(25000);
    expect(result.preview.validation?.ok).toBe(true);
    expect(result.preview.validation?.backtest.executed).toBe(false);
    expect(result.preview.explanation).toMatch(/profitability was not evaluated/);
    expect(result.fieldSources.expiry).toBe('USER');

    // The earlier answers and suggestions were not lost when the answer arrived.
    expect(result.draft.underlying).toBe('NIFTY');
    expect(result.draft.legs).toHaveLength(4);
    expect(result.messages).toHaveLength(5);
    expect(result.messages[result.messages.length - 1].kind).toBe('config');

    generationOneId = result.preview.generationId!;
    expect(generationOneId).toBeTruthy();
  }, 30000);

  it('applies a parameter change as a new configuration version and keeps the rest', async () => {
    const result = await service.submitMessage(sessionId, userAId, 'trader', {
      message: 'Change stop loss to 15000 and target 30000',
    });

    expect(result.status).toBe('CONFIGURATION_READY');
    expect(result.preview.generationNumber).toBe(2);
    expect(result.preview.generationId).not.toBe(generationOneId);
    expect(result.preview.config?.risk).toMatchObject({
      overallStopLoss: 15000,
      overallTarget: 30000,
    });
    expect(result.preview.config?.expiry).toBe('WEEKLY');
    expect(result.preview.config?.legs).toHaveLength(4);

    generationTwoId = result.preview.generationId!;
    const generations = await prisma.aIStrategyGenerationRecord.findMany({
      where: { conversationId: sessionId },
      orderBy: { generationNumber: 'asc' },
    });
    expect(generations.map((g) => g.generationNumber)).toEqual([1, 2]);
  }, 30000);

  it('explains the configuration without claiming profitability', async () => {
    const result = await service.explainSession(sessionId, userAId, 'trader');

    expect(result.interpreter).toBe('local');
    expect(result.explanation).toContain('NIFTY');
    expect(result.explanation).toMatch(/does not activate live trading/);
    expect(result.explanation.toLowerCase()).not.toContain('guaranteed');

    const generation = await prisma.aIStrategyGenerationRecord.findUniqueOrThrow({
      where: { id: generationTwoId },
    });
    expect(generation.explanation).toBe(result.explanation);
  }, 30000);

  it('records approval decisions and creates nothing before save', async () => {
    const changes = await service.submitApproval(sessionId, { id: userAId, role: 'trader' }, {
      generationId: generationTwoId,
      decision: 'CHANGES_REQUESTED',
      notes: 'Tighten later',
    });
    expect(changes.session.status).toBe('ACTIVE');
    expect(changes.approval.decision).toBe('CHANGES_REQUESTED');

    const approved = await service.submitApproval(sessionId, { id: userAId, role: 'trader' }, {
      generationId: generationTwoId,
      decision: 'APPROVED',
      acknowledgeWarnings: true,
    });
    expect(approved.session.status).toBe('APPROVED');
    expect(approved.session.preview.pendingApproval).toBe(true);
    expect(approved.approval.configHash).toHaveLength(64);
    expect(approved.approval.decision).toBe('APPROVED');

    // Approval is a human record, not a save.
    expect(await prisma.strategy.count({ where: { ownerId: userAId } })).toBe(0);
    expect(await prisma.strategyRuleTemplate.count({ where: { createdById: userAId } })).toBe(0);

    // Repeating the same approval is idempotent.
    const again = await service.submitApproval(sessionId, { id: userAId, role: 'trader' }, {
      generationId: generationTwoId,
      decision: 'APPROVED',
      acknowledgeWarnings: true,
    });
    const approvals = await prisma.strategyApprovalRecord.findMany({
      where: { conversationId: sessionId, decision: 'APPROVED' },
    });
    expect(approvals).toHaveLength(1);
    expect(again.session.status).toBe('APPROVED');
  }, 30000);

  it('refuses to save a rejected configuration and requires explicit approval', async () => {
    const other = await service.createSession(userBId, { language: 'en' });
    const complete = await service.submitMessage(other.id, userBId, 'trader', {
      message:
        'Create NIFTY Short Straddle weekly, max loss 5000, entry when IV percentile above 60',
    });
    expect(complete.status).toBe('CONFIGURATION_READY');
    const generationId = complete.preview.generationId!;

    await expect(
      service.saveStrategy(other.id, { id: userBId, role: 'trader' }, {}),
    ).rejects.toThrowError(/Explicit approval is required/);

    const rejected = await service.submitApproval(other.id, { id: userBId, role: 'trader' }, {
      generationId,
      decision: 'REJECTED',
      notes: 'Not needed',
    });
    expect(rejected.session.status).toBe('CANCELLED');

    await expect(
      service.saveStrategy(other.id, { id: userBId, role: 'trader' }, { generationId }),
    ).rejects.toThrowError(/Explicit approval is required/);

    expect(await prisma.strategy.count({ where: { ownerId: userBId } })).toBe(0);
  }, 30000);

  it('saves an approved configuration as a DRAFT AI_ASSISTED strategy + template and never activates live trading', async () => {
    const before = await prisma.strategy.count({ where: { ownerId: userAId } });
    const result = await service.saveStrategy(sessionId, { id: userAId, role: 'trader' }, {
      generationId: generationTwoId,
    });

    expect(result.saved).toBe(true);
    expect(result.idempotent).toBe(false);
    savedStrategyId = result.strategyId!;
    savedTemplateId = result.templateId!;
    expect(result.templateCode).toMatch(/^AI-NIFTY-IRON-CONDOR-\d{3}$/);

    const strategy = await prisma.strategy.findUniqueOrThrow({
      where: { id: savedStrategyId },
      include: { legs: { orderBy: { legNumber: 'asc' } }, versions: true },
    });
    expect(strategy.status).toBe('DRAFT');
    expect(strategy.creationMode).toBe('AI_ASSISTED');
    expect(strategy.family).toBe('IRON_CONDOR');
    expect(strategy.ownerId).toBe(userAId);
    expect(strategy.legs).toHaveLength(4);
    expect(strategy.legs[0]).toMatchObject({ action: 'SELL', side: 'CE', strikeMethod: 'DELTA', delta: 20 });
    expect(strategy.versions).toHaveLength(1);
    expect(strategy.versions[0].version).toBe(1);
    expect(strategy.stopLossConfig).toMatchObject({ enabled: true, value: 15000 });
    expect(strategy.exitConfig).toMatchObject({ enabled: true, value: 30000 });
    expect(strategy.riskPolicy).toMatchObject({
      version: '1.0',
      stopLoss: { enabled: true, maxLossAmount: 15000, exitAllPositions: true },
      adjustment: { enabled: false },
    });
    expect(strategy.adjustmentPlan).toMatchObject({
      version: '1.0',
      underlying: 'NIFTY',
      kavachMonitoringEnabled: false,
      adjustmentRulesEnabled: false,
      stages: [],
    });

    const template = await prisma.strategyRuleTemplate.findUniqueOrThrow({
      where: { id: savedTemplateId },
      include: { versions: true },
    });
    expect(template.status).toBe('APPROVED');
    expect(template.creationMode).toBe('AI_ASSISTED');
    expect(template.baseStrategyId).toBe(savedStrategyId);
    expect(template.isActive).toBe(true);
    expect(template.configVersion).toBe(1);
    expect(template.versions).toHaveLength(1);
    expect(template.riskConfig).toMatchObject({ overallStopLoss: 15000, overallTarget: 30000 });

    const approval = await prisma.strategyApprovalRecord.findFirstOrThrow({
      where: { conversationId: sessionId, decision: 'APPROVED' },
    });
    expect(approval.strategyId).toBe(savedStrategyId);
    expect(approval.ruleTemplateId).toBe(savedTemplateId);
    expect(approval.configHash).toHaveLength(64);

    const conversation = await prisma.aIStrategyConversation.findUniqueOrThrow({
      where: { id: sessionId },
    });
    expect(conversation.status).toBe('SAVED');
    expect(conversation.savedStrategyId).toBe(savedStrategyId);
    expect(conversation.savedTemplateId).toBe(savedTemplateId);

    // Creation must not activate live trading: no instances, no open positions.
    // Stage 2 retired/dropped the legacy StrategyInstance ledger; if a restored
    // database still has the table, verify no instance references this template.
    const legacyInstanceTable = await prisma.$queryRawUnsafe<any[]>(
      'SELECT to_regclass($1)::text AS reg',
      'public."StrategyInstance"',
    );
    if (legacyInstanceTable?.[0]?.reg) {
      const rows = await prisma.$queryRawUnsafe<any[]>(
        'SELECT count(*)::int AS c FROM "StrategyInstance" WHERE "ruleTemplateId" = $1',
        savedTemplateId,
      );
      expect(rows[0].c).toBe(0);
    }
    // And the template is APPROVED, not ACTIVE.
    expect(template.status).not.toBe('ACTIVE');

    // Saving twice is idempotent and creates no second strategy.
    const repeat = await service.saveStrategy(sessionId, { id: userAId, role: 'trader' }, {});
    expect(repeat.idempotent).toBe(true);
    expect(repeat.strategyId).toBe(savedStrategyId);
    expect(await prisma.strategy.count({ where: { ownerId: userAId } })).toBe(before + 1);
  }, 30000);

  it('keeps saved sessions immutable and enforces ownership', async () => {
    await expect(
      service.submitMessage(sessionId, userAId, 'trader', { message: 'change stop loss to 1' }),
    ).rejects.toThrowError(/already saved/);

    await expect(service.getSession(sessionId, userBId, 'trader')).rejects.toThrowError(
      /own AI strategy sessions/,
    );
    await expect(
      service.submitMessage(sessionId, userBId, 'trader', { message: 'hi' }),
    ).rejects.toThrowError(/own AI strategy sessions/);

    // Admin can read any session.
    const asAdmin = await service.getSession(sessionId, userBId, 'admin');
    expect(asAdmin.id).toBe(sessionId);
  }, 30000);

  it('stores a builder-compatible strategy so it reopens in the manual builder', async () => {
    const strategy = await prisma.strategy.findUniqueOrThrow({
      where: { id: savedStrategyId },
      include: { legs: { orderBy: { legNumber: 'asc' } } },
    });

    expect(strategy.marketSelection).toMatchObject({ indices: ['NIFTY'], expiry: ['WEEKLY'] });
    expect((strategy.entryRules as any).groups[0].rules[0]).toMatchObject({
      field: 'iv_percentile',
      operator: '>=',
      value: 70,
      category: 'PREMIUM',
    });
    expect(strategy.positionSizing).toMatchObject({ unit: 'LOTS', value: 1 });
    expect(strategy.strikeConfig).toMatchObject({ type: 'DELTA', delta: 20 });
    expect(strategy.tags).toEqual(expect.arrayContaining(['AI_ASSISTED', 'IRON_CONDOR']));
    expect(strategy.legs[1]).toMatchObject({ action: 'SELL', side: 'PE', strikeMethod: 'DELTA', delta: 20 });
  });

  it('generates and saves the expiry-day spot-below-open SELL ATM CE strategy from the exact audited prompt (local mode)', async () => {
    const session = await service.createSession(userBId, { language: 'en' });
    const first = await service.submitMessage(session.id, userBId, 'trader', {
      message: 'SELL ATM CE WHEN ON EXPIRY SPOT IS BELOW OPENING PRICE',
    });
    // First user message gives the default session a meaningful title.
    expect(first.title).toBe('SELL ATM CE WHEN ON EXPIRY SPOT IS BELOW OPENING PRICE');
    expect(first.preview.missingFields).toEqual(['underlying', 'strategyType', 'expiry', 'risk']);
    expect(first.draft.underlying).toBeUndefined();
    expect(first.draft.legs).toEqual([{ action: 'SELL', side: 'CE', strikeMethod: 'ATM' }]);
    expect(first.draft.entryConditions).toEqual([
      expect.objectContaining({ field: 'days_to_expiry', operator: '==', value: 0, category: 'TIME' }),
      expect.objectContaining({ field: 'price', operator: '<', value: 'open', category: 'PRICE' }),
    ]);
    expect(first.fieldSources.legs).toBe('USER');
    expect(first.fieldSources.entryConditions).toBe('USER');

    await service.submitMessage(session.id, userBId, 'trader', { message: 'NIFTY' });
    await service.submitMessage(session.id, userBId, 'trader', { message: 'CUSTOM_MULTI_LEG' });
    await service.submitMessage(session.id, userBId, 'trader', { message: 'Weekly' });
    const complete = await service.submitMessage(session.id, userBId, 'trader', { message: '25000' });

    expect(complete.status).toBe('CONFIGURATION_READY');
    expect(complete.preview.validation?.ok).toBe(true);
    expect(complete.preview.config).toMatchObject({
      family: 'CUSTOM_MULTI_LEG',
      underlying: 'NIFTY',
      expiry: 'WEEKLY',
    });
    expect(complete.preview.config?.legs).toHaveLength(1);
    expect(complete.preview.config?.legs[0]).toMatchObject({
      action: 'SELL',
      side: 'CE',
      strikeMethod: 'ATM',
    });
    expect(complete.preview.config?.entryConditions).toEqual([
      expect.objectContaining({ field: 'days_to_expiry', operator: '==', value: 0, category: 'TIME' }),
      expect.objectContaining({ field: 'price', operator: '<', value: 'open', category: 'PRICE' }),
    ]);

    const generationId = complete.preview.generationId!;
    await service.submitApproval(session.id, { id: userBId, role: 'trader' }, {
      generationId,
      decision: 'APPROVED',
      acknowledgeWarnings: true,
    });
    const saved = await service.saveStrategy(session.id, { id: userBId, role: 'trader' }, { generationId });
    expect(saved.saved).toBe(true);
    const strategy = await prisma.strategy.findUniqueOrThrow({
      where: { id: saved.strategyId! },
      include: { legs: { orderBy: { legNumber: 'asc' } } },
    });
    expect(strategy.status).toBe('DRAFT');
    expect(strategy.family).toBe('CUSTOM_MULTI_LEG');
    expect(strategy.legs).toHaveLength(1);
    expect(strategy.legs[0]).toMatchObject({ action: 'SELL', side: 'CE', strikeMethod: 'ATM' });
    const rules = (strategy.entryRules as any).groups[0].rules;
    expect(rules).toHaveLength(2);
    expect(rules).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'days_to_expiry', operator: '==', value: 0, category: 'TIME' }),
        expect.objectContaining({ field: 'price', operator: '<', value: 'open', category: 'PRICE' }),
      ]),
    );
  }, 30000);
});
