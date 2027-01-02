import { Injectable, Logger, NotFoundException, ForbiddenException, BadRequestException, ConflictException, Optional } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { parseClampedInt } from '../../common/query-params';
import { CreateStrategyDto, UpdateStrategyDto, CreateLegDto, UpdateLegDto, ValidateAdjustmentPlanDto } from './dto/strategy.dto';
import { StrategySyncService, buildKuberAlphaServiceHeaders } from '../strategy-sync/strategy-sync.service';
import { adjustmentPlanContentEqual, validateAdjustmentPlan } from './adjustment-plan.validation';
import { StrategyTestingService } from '../strategy-testing/strategy-testing.service';
import { RiskGovernanceService } from '../risk-governance/risk-governance.service';
import { RouteACanonicalPushService } from '../route-a/route-a-canonical-push.service';
import { loadRouteAConfig } from '../route-a/route-a.config';
import { canonicalJson } from './canonical-json';

const FAMILY_TEMPLATES = [
  { id: 'SHORT_STRADDLE', label: 'Short Straddle', description: 'Sell ATM Call + Sell ATM Put', defaultLegs: [{ action: 'SELL', side: 'CE', strikeMethod: 'ATM', strikeDistance: 0 }, { action: 'SELL', side: 'PE', strikeMethod: 'ATM', strikeDistance: 0 }] },
  { id: 'LONG_STRADDLE', label: 'Long Straddle', description: 'Buy ATM Call + Buy ATM Put', defaultLegs: [{ action: 'BUY', side: 'CE', strikeMethod: 'ATM', strikeDistance: 0 }, { action: 'BUY', side: 'PE', strikeMethod: 'ATM', strikeDistance: 0 }] },
  { id: 'SHORT_STRANGLE', label: 'Short Strangle', description: 'Sell OTM Call + Sell OTM Put', defaultLegs: [{ action: 'SELL', side: 'CE', strikeMethod: 'OTM', strikeDistance: 1 }, { action: 'SELL', side: 'PE', strikeMethod: 'OTM', strikeDistance: 1 }] },
  { id: 'LONG_STRANGLE', label: 'Long Strangle', description: 'Buy OTM Call + Buy OTM Put', defaultLegs: [{ action: 'BUY', side: 'CE', strikeMethod: 'OTM', strikeDistance: 1 }, { action: 'BUY', side: 'PE', strikeMethod: 'OTM', strikeDistance: 1 }] },
  { id: 'CUSTOM', label: 'Custom Strategy', description: 'Start from scratch', defaultLegs: [] },
];

@Injectable()
export class StrategiesService {
  private readonly logger = new Logger(StrategiesService.name);

  constructor(
    private prisma: PrismaService,
    @Optional() private readonly sync?: StrategySyncService,
    @Optional() private readonly testing?: StrategyTestingService,
    @Optional() private readonly riskGovernance?: RiskGovernanceService,
    @Optional() private readonly routeA?: RouteACanonicalPushService,
  ) {}

  /**
   * Automatic regression trigger after logic/risk/safety configuration changes.
   * Fire-and-forget so saving remains responsive; only critical fields trigger
   * the affected testing suite. Test environments opt out by default unless
   * STRATEGY_TESTING_FORCE_AUTO=true (tests invoke the service explicitly).
   */
  private scheduleTestingAfterChange(strategyId: string | undefined, changedFields: string[], userId?: string): void {
    if (!strategyId || !this.testing) return;
    (this.testing as any).invalidateOverviewCache?.();
    if (process.env.STRATEGY_TESTING_AUTO_REGRESSION === 'false') return;
    if (process.env.NODE_ENV === 'test' && process.env.STRATEGY_TESTING_FORCE_AUTO !== 'true') return;
    const fields = changedFields.filter(Boolean);
    if (fields.length === 0) return;
    try {
      void this.testing
        .afterStrategyChange(strategyId, fields, { userId: userId ?? null })
        .catch((err) => this.logger.warn(`Post-change strategy regression failed for ${strategyId}: ${err?.message ?? err}`));
    } catch (err: any) {
      this.logger.warn(`Post-change strategy regression could not start for ${strategyId}: ${err?.message ?? err}`);
    }
  }

  private async assertOwnerOrAdmin(strategy: { ownerId?: string | null; id?: string }, userId?: string) {
    if (!userId || strategy.ownerId === userId) return;
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.role !== 'admin') {
      throw new ForbiddenException('You can only modify your own strategies');
    }
  }

  private readonly riskAffectingFields = [
    'marketSelection',
    'eligibility',
    'entryRules',
    'strikeConfig',
    'hedgeConfig',
    'adjustments',
    'stopLossConfig',
    'riskPolicy',
    'exitConfig',
    'portfolioRules',
    'positionSizing',
    'adjustmentPlan',
    'legs',
    'legRelationship',
    'widthConfig',
    'family',
    'riskProfile',
  ];

  private async invalidateGovernanceForRiskFields(
    strategyId: string | undefined,
    changedFields: string[],
    userId?: string,
  ): Promise<boolean> {
    if (!strategyId || !this.riskGovernance) return false;
    const service = this.riskGovernance as unknown as {
      invalidateApprovalForConfigurationChange?: (
        id: string,
        actor: { actorId: string; actorName: string; role: string },
        fields: string[],
        reason?: string,
      ) => Promise<{ invalidated?: boolean }>;
    };
    if (typeof service.invalidateApprovalForConfigurationChange !== 'function') return false;
    const result = await service.invalidateApprovalForConfigurationChange(
      strategyId,
      { actorId: userId || 'system', actorName: userId || 'system', role: 'trader' },
      changedFields,
    );
    return result?.invalidated === true;
  }

  private async invalidateGovernanceIfRiskFieldsChanged(
    strategyId: string | undefined,
    existing: Record<string, any>,
    dto: Record<string, any>,
    userId?: string,
  ): Promise<boolean> {
    if (!strategyId || dto.riskGovernance !== undefined) return false; // explicit governance save handled by onStrategySaved
    const normalizeLegs = (legs: any[]) =>
      (Array.isArray(legs) ? legs : []).map((leg) => {
        const { id: _id, strategyId: _strategyId, createdAt: _createdAt, updatedAt: _updatedAt, ...rest } = leg || {};
        return rest;
      });
    const changed = this.riskAffectingFields.filter((field) => {
      if (dto[field] === undefined) return false;
      if (field === 'legs') {
        return canonicalJson(normalizeLegs(dto.legs)) !== canonicalJson(normalizeLegs(existing.legs || []));
      }
      return canonicalJson(dto[field]) !== canonicalJson(existing[field]);
    });
    if (changed.length === 0) return false;
    return this.invalidateGovernanceForRiskFields(strategyId, changed, userId);
  }

  private async lockStrategyRow(tx: any, strategyId: string): Promise<void> {
    if (typeof tx?.$queryRaw === 'function') {
      await tx.$queryRaw`SELECT "id" FROM "Strategy" WHERE "id" = ${strategyId} FOR UPDATE`;
    }
  }

  /**
   * Validate + normalize an adjustmentPlan before persistence. Enforces the
   * Kavach schema and D-U11 riskPolicy consistency rules. When plan content
   * changes, configVersion increments; unchanged content preserves it.
   */
  private prepareAdjustmentPlan(rawPlan: unknown, riskPolicy: unknown, existingPlan: unknown): Record<string, any> {
    const result = validateAdjustmentPlan(rawPlan, { riskPolicy, enforceRiskPolicy: true });
    if (!result.valid || !result.normalized) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'INVALID_ADJUSTMENT_PLAN',
        message: 'adjustmentPlan failed validation',
        details: result.errors,
      });
    }
    const normalized: Record<string, any> = { ...result.normalized };
    if (existingPlan && typeof existingPlan === 'object' && !Array.isArray(existingPlan)) {
      const existing = existingPlan as Record<string, any>;
      const existingVersion =
        typeof existing.configVersion === 'number' && Number.isInteger(existing.configVersion) && existing.configVersion >= 1
          ? existing.configVersion
          : 0;
      if (adjustmentPlanContentEqual(existing, normalized)) {
        if (existingVersion >= 1) normalized.configVersion = existingVersion;
      } else {
        normalized.configVersion = Math.max(Number(normalized.configVersion) || 1, existingVersion + 1);
      }
    }
    return normalized;
  }

  private strategyUnderlying(strategy: Record<string, any>): string | null {
    const marketSelection = strategy?.marketSelection;
    if (marketSelection && typeof marketSelection === 'object' && !Array.isArray(marketSelection)) {
      const indices = Array.isArray(marketSelection.indices) ? marketSelection.indices : [];
      const stocks = Array.isArray(marketSelection.stocks) ? marketSelection.stocks : [];
      const candidate =
        (typeof marketSelection.underlying === 'string' && marketSelection.underlying.trim()) ||
        (typeof indices[0] === 'string' && indices[0].trim()) ||
        (typeof stocks[0] === 'string' && stocks[0].trim());
      if (candidate) return String(candidate).trim();
    }
    return null;
  }

  private kavachTimeoutMs(): number {
    const configured = Number(process.env.STRATEGY_SYNC_TIMEOUT_MS ?? 15000);
    return Number.isFinite(configured) && configured > 0 ? Math.min(configured, 120000) : 15000;
  }

  private async kavachTimedFetch(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    timer.unref?.();
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  private async kuberAlphaLogin(baseUrl: string, username: string, password: string, timeoutMs: number): Promise<string> {
    const res = await this.kavachTimedFetch(
      `${baseUrl}/api/auth/login`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ Username: username, Password: password }),
      },
      timeoutMs,
    );
    const text = await res.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    const token = body?.token || body?.Token;
    if (!res.ok || !token) throw new Error(`Kuber Alpha login failed (HTTP ${res.status})`);
    return String(token);
  }

  /** Wave 3 R-11: best-effort transactional-outbox enqueue after a strategy mutation. */
  private async tryEnqueueSync(strategyId: string | undefined, eventType = 'STRATEGY_SAVED') {
    if (!strategyId) return;
    if (this.sync) {
      try {
        await this.sync.enqueueStrategy(strategyId, eventType);
      } catch (error) {
        this.logger.warn(
          `Strategy sync enqueue skipped for ${strategyId}: ${(error as Error)?.message || error}`,
        );
      }
    }
    // Route A (Sprint 1): when canonical push is explicitly enabled, enqueue an
    // approved+mapped strategy for S6 push. Never blocks or fails a save.
    if (this.routeA && loadRouteAConfig(process.env).canonicalPushEnabled) {
      try {
        await this.routeA.enqueueStrategy(strategyId);
      } catch (error) {
        this.logger.warn(
          `Route A canonical push enqueue skipped for ${strategyId}: ${(error as Error)?.message || error}`,
        );
      }
    }
  }

  /**
   * Integration Phase 1: every definition mutation records an append-only
   * version with its legs so rollback/export can reproduce the full strategy.
   * The snapshot is written inside the same transaction as the mutation.
   */
  private async recordVersionWithTx(tx: any, strategy: any, changes: string) {
    if (!strategy) return null;
    if (strategy.id) await this.lockStrategyRow(tx, strategy.id);
    const latest = await tx.strategyVersion.findFirst({
      where: { strategyId: strategy.id },
      orderBy: { version: 'desc' },
    });
    const version = (latest?.version || 0) + 1;
    const { versions: _versions, ...rest } = strategy as Record<string, any>;
    const snapshot = {
      ...rest,
      snapshotSchemaVersion: 2,
      snapshottedAt: new Date().toISOString(),
    };
    return tx.strategyVersion.create({
      data: {
        strategyId: strategy.id,
        version,
        snapshot: snapshot as any,
        changes,
        createdBy: 'system',
      },
    });
  }

  async findAll(params: { status?: string; search?: string; market?: string; page?: string | number; limit?: string | number }) {
    const where: any = {};
    if (params.status) where.status = params.status;
    if (params.search) {
      where.OR = [
        { name: { contains: params.search, mode: 'insensitive' } },
        { description: { contains: params.search, mode: 'insensitive' } },
        { tags: { has: params.search } },
      ];
    }

    const paginated = params.page !== undefined || params.limit !== undefined;
    const page = parseClampedInt(params.page, { name: 'page', defaultValue: 1, min: 1, max: 1_000_000 });
    const limit = parseClampedInt(params.limit, { name: 'limit', defaultValue: 25, min: 1, max: 200 });

    if (!paginated) {
      return this.prisma.strategy.findMany({
        where,
        include: { dna: true, legs: true },
        orderBy: { updatedAt: 'desc' },
      });
    }

    const [data, total] = await Promise.all([
      this.prisma.strategy.findMany({
        where,
        include: { dna: true, legs: true },
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.strategy.count({ where }),
    ]);
    return { data, total, page, limit };
  }

  async getStats() {
    const [total, active, ready, draft, validating, disabled] = await Promise.all([
      this.prisma.strategy.count(),
      this.prisma.strategy.count({ where: { status: 'ACTIVE' } }),
      this.prisma.strategy.count({ where: { status: 'READY' } }),
      this.prisma.strategy.count({ where: { status: 'DRAFT' } }),
      this.prisma.strategy.count({ where: { status: 'VALIDATING' } }),
      this.prisma.strategy.count({ where: { status: 'DISABLED' } }),
    ]);
    return {
      totalStrategies: total,
      activeStrategies: active,
      readyToDeploy: ready,
      drafts: draft,
      validating,
      disabled,
      changeTotal: '',
      changeActive: '',
      changeDrafts: '',
    };
  }

  async getActivity(limit = 10) {
    const logs = await this.prisma.auditLog.findMany({
      orderBy: { timestamp: 'desc' },
      take: limit,
      include: { strategy: { select: { name: true } } },
    });
    if (logs.length > 0) {
      return logs.map((log) => ({
        action: log.action.split('.').pop()?.toUpperCase() || log.action.toUpperCase(),
        name: log.strategy?.name || log.strategyId || 'System',
        time: log.timestamp.toISOString(),
        type: log.action.includes('delete')
          ? 'delete'
          : log.action.includes('create') || log.action.includes('duplicate')
            ? 'create'
            : log.action.includes('valid')
              ? 'validate'
              : 'update',
      }));
    }
    const recent = await this.prisma.strategy.findMany({
      orderBy: { updatedAt: 'desc' },
      take: limit,
      select: { name: true, updatedAt: true },
    });
    return recent.map((s) => ({
      action: 'UPDATED',
      name: s.name,
      time: s.updatedAt.toISOString(),
      type: 'update',
    }));
  }

  async findOne(id: string) {
    const strategy = await this.prisma.strategy.findUnique({
      where: { id },
      include: {
        versions: { orderBy: { version: 'desc' }, take: 5 },
        dna: true,
        legs: { orderBy: { legNumber: 'asc' } },
      },
    });
    if (!strategy) throw new NotFoundException('Strategy not found');
    return strategy;
  }

  async create(dto: CreateStrategyDto) {
    // Never persist the client-supplied riskGovernance payload verbatim: onStrategySaved
    // must compare against the previously stored server-managed contract (null on create)
    // so forged exceptions/approvals cannot become the "previous" state.
    const { ownerId, legs, adjustmentPlan, riskGovernance, ...strategyData } = dto as any;
    const preparedPlan =
      adjustmentPlan !== undefined
        ? this.prepareAdjustmentPlan(adjustmentPlan, (dto as any).riskPolicy, null)
        : undefined;
    const created = await this.prisma.$transaction(async (tx) => {
      const createdRow = await tx.strategy.create({
        data: {
          ...strategyData,
          ...(preparedPlan !== undefined ? { adjustmentPlan: preparedPlan } : {}),
          ...(ownerId ? { ownerId } : {}),
          ...(legs?.length
            ? {
                legs: {
                  create: legs.map((leg: any, index: number) => {
                    const { strategyId: _strategyId, ...legData } = leg;
                    return { ...legData, legNumber: leg.legNumber ?? index + 1 };
                  }),
                },
              }
            : {}),
          status: 'DRAFT',
        },
        include: { legs: { orderBy: { legNumber: 'asc' } } },
      });
      await this.recordVersionWithTx(tx, createdRow, 'Strategy created');
      return createdRow;
    }, { timeout: 30_000 });
    let createdResult = created;
    if (riskGovernance !== undefined && this.riskGovernance && created?.id) {
      await this.riskGovernance.onStrategySaved(created.id, riskGovernance, {
        actorId: ownerId || 'system',
        actorName: ownerId || 'system',
        role: 'trader',
      });
      const refreshed = await this.prisma.strategy.findUnique({
        where: { id: created.id },
        include: { legs: { orderBy: { legNumber: 'asc' } } },
      }).catch(() => null);
      if (refreshed) createdResult = refreshed as any;
    }
    await this.tryEnqueueSync(created?.id, 'STRATEGY_SAVED');
    this.scheduleTestingAfterChange(
      created?.id,
      [
        'family', 'riskProfile', 'marketSelection', 'eligibility', 'entryRules', 'strikeConfig', 'hedgeConfig',
        'positionSizing', 'adjustments', 'stopLossConfig', 'riskPolicy', 'riskGovernance', 'adjustmentPlan',
        'exitConfig', 'portfolioRules', 'reentryConditions', 'journalConfig', 'legRelationship', 'widthConfig', 'legs',
      ],
      ownerId,
    );
    return createdResult;
  }

  async update(id: string, dto: UpdateStrategyDto, userId?: string) {
    const strategy = await this.findOne(id);
    await this.assertOwnerOrAdmin(strategy, userId);
    // Keep riskGovernance out of the raw row write; onStrategySaved applies the
    // server-managed exception state against the previously stored contract.
    const { ownerId, legs, adjustmentPlan, riskGovernance, ...strategyData } = dto as any;
    const preparedPlan =
      adjustmentPlan !== undefined
        ? this.prepareAdjustmentPlan(
            adjustmentPlan,
            (dto as any).riskPolicy !== undefined ? (dto as any).riskPolicy : (strategy as any).riskPolicy,
            (strategy as any).adjustmentPlan,
          )
        : undefined;
    // Master Risk Governance: a generic update must not bypass the publication gate by writing
    // status READY/ACTIVE directly. Such a transition requires a complete, valid, approved seven-field
    // contract for the strategy's currently stored governance configuration.
    const requestedStatus = (strategyData as any).status;
    if (requestedStatus !== undefined && ['READY', 'ACTIVE'].includes(String(requestedStatus).toUpperCase())) {
      if (this.riskGovernance) await this.riskGovernance.assertPublishable(id);
      // A combined payload that also modifies riskGovernance must not transition status to READY/ACTIVE
      // in the same write (the new configuration is not approved yet). Keep the existing status and
      // require the governed PATCH /strategies/:id/status transition after save + approval.
      if ((dto as any).riskGovernance !== undefined) {
        delete (strategyData as any).status;
      }
    }
    const dataToWrite: Record<string, any> = {
      ...strategyData,
      ...(preparedPlan !== undefined ? { adjustmentPlan: preparedPlan } : {}),
      ...(ownerId ? { ownerId } : {}),
    };
    if (!Array.isArray(legs)) {
      const updated = await this.prisma.$transaction(async (tx) => {
        await this.lockStrategyRow(tx, id);
        const updatedRow = await tx.strategy.update({
          where: { id },
          data: dataToWrite,
          include: { legs: { orderBy: { legNumber: 'asc' } } },
        });
        await this.recordVersionWithTx(tx, updatedRow, 'Strategy updated');
        return updatedRow;
      }, { timeout: 30_000 });
      let updatedResult = updated;
      if ((dto as any).riskGovernance !== undefined && this.riskGovernance && updated?.id) {
        await this.riskGovernance.onStrategySaved(updated.id, (dto as any).riskGovernance, {
          actorId: userId || 'system',
          actorName: userId || 'system',
          role: 'trader',
        });
        const refreshed = await this.prisma.strategy.findUnique({
          where: { id },
          include: { legs: { orderBy: { legNumber: 'asc' } } },
        }).catch(() => null);
        if (refreshed) updatedResult = refreshed as any;
      } else {
        const invalidated = await this.invalidateGovernanceIfRiskFieldsChanged(
          updated?.id,
          strategy as any,
          dto as any,
          userId,
        );
        if (invalidated) {
          const refreshed = await this.prisma.strategy.findUnique({
            where: { id },
            include: { legs: { orderBy: { legNumber: 'asc' } } },
          }).catch(() => null);
          if (refreshed) updatedResult = refreshed as any;
        }
      }
      await this.tryEnqueueSync(updated?.id, 'STRATEGY_SAVED');
      this.scheduleTestingAfterChange(updated?.id, Object.keys(dto as any), userId);
      return updatedResult;
    }
    // Replace legs inside one transaction so client-supplied leg ids (matching
    // targeting blobs like targetLegIds/primaryLegId/referenceLegId) survive the
    // delete+recreate cycle; explicit ordering avoids nested-write conflicts.
    const updated = await this.prisma.$transaction(
      async (tx) => {
        await this.lockStrategyRow(tx, id);
        await tx.strategy.update({
          where: { id },
          data: dataToWrite,
        });
        await tx.strategyLeg.deleteMany({ where: { strategyId: id } });
        for (let index = 0; index < legs.length; index += 1) {
          const leg: any = legs[index];
          const { strategyId: _strategyId, ...legData } = leg;
          await tx.strategyLeg.create({
            data: { ...legData, strategyId: id, legNumber: leg.legNumber ?? index + 1 },
          });
        }
        const updatedRow = await tx.strategy.findUnique({
          where: { id },
          include: {
            dna: true,
            legs: { orderBy: { legNumber: 'asc' } },
          },
        });
        await this.recordVersionWithTx(tx, updatedRow, 'Strategy updated (legs replaced)');
        return updatedRow;
      },
      { timeout: 30_000 },
    );
    let updatedResult = updated;
    if ((dto as any).riskGovernance !== undefined && this.riskGovernance && updated?.id) {
      await this.riskGovernance.onStrategySaved(updated.id, (dto as any).riskGovernance, {
        actorId: userId || 'system',
        actorName: userId || 'system',
        role: 'trader',
      });
      const refreshed = await this.prisma.strategy.findUnique({
        where: { id },
        include: { legs: { orderBy: { legNumber: 'asc' } } },
      }).catch(() => null);
      if (refreshed) updatedResult = refreshed as any;
    } else {
      const invalidated = await this.invalidateGovernanceIfRiskFieldsChanged(
        updated?.id,
        strategy as any,
        dto as any,
        userId,
      );
      if (invalidated) {
        const refreshed = await this.prisma.strategy.findUnique({
          where: { id },
          include: { legs: { orderBy: { legNumber: 'asc' } } },
        }).catch(() => null);
        if (refreshed) updatedResult = refreshed as any;
      }
    }
    await this.tryEnqueueSync(updated?.id, 'STRATEGY_SAVED');
    this.scheduleTestingAfterChange(updated?.id, Object.keys(dto as any), userId);
    return updatedResult;
  }

  async remove(id: string, userId?: string) {
    const strategy = await this.findOne(id);
    await this.assertOwnerOrAdmin(strategy, userId);
    const removed = await this.prisma.strategy.delete({ where: { id } });
    (this.testing as any)?.invalidateOverviewCache?.();
    return removed;
  }

  async duplicate(id: string, userId?: string) {
    const original = await this.findOne(id);
    await this.assertOwnerOrAdmin(original, userId);
    // Master Risk Governance: a duplicate is a NEW strategy and must never inherit the original's
    // risk configuration identity/version, approval, validation report or Kuber Alpha status
    // (riskConfigId is unique and approvals are strategy-specific). It starts unconfigured/pending.
    const {
      id: _id, createdAt: _c, updatedAt: _u, versions: _v, dna: _dna, legs,
      ownerId: _ownerId,
      riskGovernance: _rg, riskConfigId: _rcid, riskConfigVersion: _rcv,
      riskGovernanceStatus: _rgStatus, riskGovernanceReport: _rgReport,
      riskGovernanceValidatedAt: _rgValidatedAt, riskGovernanceApprovedBy: _rgApprovedBy,
      riskGovernanceApprovedAt: _rgApprovedAt, kuberAlphaRiskValidation: _kaValidation,
      kuberAlphaRiskValidatedAt: _kaValidatedAt,
      ...data
    } = original as any;
    return this.prisma.$transaction(async (tx) => {
      const copy = await tx.strategy.create({
        data: {
          ...data,
          name: `${data.name} (Copy)`,
          status: 'DRAFT',
          ...(userId ? { ownerId: userId } : {}),
          legs: {
            create: (legs || []).map((leg: any) => {
              const { id: _legId, strategyId: _sid, createdAt: _lc, updatedAt: _lu, ...legData } = leg;
              return legData;
            }),
          },
        },
        include: { legs: true },
      });
      await this.recordVersionWithTx(tx, copy, 'Strategy duplicated');
      return copy;
    }, { timeout: 30_000 }).then(async (copy) => {
      await this.tryEnqueueSync((copy as any)?.id, 'STRATEGY_SAVED');
      this.scheduleTestingAfterChange(
        (copy as any)?.id,
        [
          'family', 'riskProfile', 'marketSelection', 'eligibility', 'entryRules', 'strikeConfig', 'hedgeConfig',
          'positionSizing', 'adjustments', 'stopLossConfig', 'riskPolicy', 'adjustmentPlan',
          'exitConfig', 'portfolioRules', 'reentryConditions', 'journalConfig', 'legRelationship', 'widthConfig', 'legs',
        ],
        userId,
      );
      return copy;
    });
  }

  async updateStatus(id: string, status: string, userId?: string) {
    const strategy = await this.findOne(id);
    await this.assertOwnerOrAdmin(strategy, userId);
    // Defense in depth (the controller also gates READY/ACTIVE): never mark live-trading-ready
    // without a complete, valid, approved Master Risk Governance configuration.
    if (['READY', 'ACTIVE'].includes(String(status).toUpperCase()) && this.riskGovernance) {
      await this.riskGovernance.assertPublishable(id);
    }
    const approvedGovernance =
      ['APPROVED', 'READY_FOR_KUBER_ALPHA'].includes(String((strategy as any).riskGovernanceStatus || '').toUpperCase()) ||
      String((strategy as any).riskGovernance?.approvalStatus || '').toUpperCase() === 'APPROVED';
    const updated = await this.prisma.strategy.update({
      where: { id },
      data: {
        status,
        ...(String(status).toUpperCase() === 'READY' && approvedGovernance
          ? { riskGovernanceStatus: 'READY_FOR_KUBER_ALPHA' }
          : {}),
      },
    });
    await this.tryEnqueueSync(updated?.id, 'STRATEGY_STATUS_CHANGED');
    (this.testing as any)?.invalidateOverviewCache?.();
    return updated;
  }

  // ---- Leg CRUD ----

  async findAllLegs(strategyId: string) {
    await this.findOne(strategyId);
    return this.prisma.strategyLeg.findMany({
      where: { strategyId },
      orderBy: { legNumber: 'asc' },
    });
  }

  async createLeg(strategyId: string, dto: CreateLegDto, userId?: string) {
    const strategy = await this.findOne(strategyId);
    await this.assertOwnerOrAdmin(strategy, userId);
    return this.prisma.$transaction(async (tx) => {
      await this.lockStrategyRow(tx, strategyId);
      const maxLeg = await tx.strategyLeg.findFirst({
        where: { strategyId },
        orderBy: { legNumber: 'desc' },
      });
      const leg = await tx.strategyLeg.create({
        data: {
          ...dto,
          strategyId,
          legNumber: (maxLeg?.legNumber || 0) + 1,
        },
      });
      const full = await tx.strategy.findUnique({
        where: { id: strategyId },
        include: { legs: { orderBy: { legNumber: 'asc' } } },
      });
      await this.recordVersionWithTx(tx, full, 'Leg added');
      return leg;
    }).then(async (leg) => {
      await this.invalidateGovernanceForRiskFields(strategyId, ['legs'], userId);
      this.scheduleTestingAfterChange(strategyId, ['legs'], userId);
      return leg;
    });
  }

  async updateLeg(strategyId: string, legId: string, dto: UpdateLegDto, userId?: string) {
    const strategy = await this.findOne(strategyId);
    await this.assertOwnerOrAdmin(strategy, userId);
    const leg = await this.prisma.strategyLeg.findFirst({
      where: { id: legId, strategyId },
    });
    if (!leg) throw new NotFoundException('Leg not found');
    if (dto.legNumber !== undefined) {
      if (!Number.isInteger(dto.legNumber) || dto.legNumber < 1) {
        throw new BadRequestException('legNumber must be a positive integer');
      }
      const clash = await this.prisma.strategyLeg.findFirst({
        where: { strategyId, legNumber: dto.legNumber, NOT: { id: legId } },
      });
      if (clash) throw new ConflictException(`legNumber ${dto.legNumber} is already used`);
    }
    return this.prisma.$transaction(async (tx) => {
      await this.lockStrategyRow(tx, strategyId);
      const updated = await tx.strategyLeg.update({
        where: { id: legId },
        data: dto,
      });
      const full = await tx.strategy.findUnique({
        where: { id: strategyId },
        include: { legs: { orderBy: { legNumber: 'asc' } } },
      });
      await this.recordVersionWithTx(tx, full, 'Leg updated');
      return updated;
    }).then(async (updated) => {
      await this.invalidateGovernanceForRiskFields(strategyId, ['legs'], userId);
      this.scheduleTestingAfterChange(strategyId, ['legs'], userId);
      return updated;
    });
  }

  async removeLeg(strategyId: string, legId: string, userId?: string) {
    const strategy = await this.findOne(strategyId);
    await this.assertOwnerOrAdmin(strategy, userId);
    const leg = await this.prisma.strategyLeg.findFirst({
      where: { id: legId, strategyId },
    });
    if (!leg) throw new NotFoundException('Leg not found');
    return this.prisma.$transaction(async (tx) => {
      await this.lockStrategyRow(tx, strategyId);
      await tx.strategyLeg.delete({ where: { id: legId } });
      // Re-number remaining legs
      const remaining = await tx.strategyLeg.findMany({
        where: { strategyId },
        orderBy: { legNumber: 'asc' },
      });
      for (let i = 0; i < remaining.length; i++) {
        if (remaining[i].legNumber !== i + 1) {
          await tx.strategyLeg.update({
            where: { id: remaining[i].id },
            data: { legNumber: i + 1 },
          });
        }
      }
      const full = await tx.strategy.findUnique({
        where: { id: strategyId },
        include: { legs: { orderBy: { legNumber: 'asc' } } },
      });
      await this.recordVersionWithTx(tx, full, 'Leg removed');
      return { success: true };
    }).then(async (result) => {
      await this.invalidateGovernanceForRiskFields(strategyId, ['legs'], userId);
      this.scheduleTestingAfterChange(strategyId, ['legs'], userId);
      return result;
    });
  }

  async replaceAllLegs(strategyId: string, legs: CreateLegDto[], userId?: string) {
    const strategy = await this.findOne(strategyId);
    await this.assertOwnerOrAdmin(strategy, userId);
    if (!Array.isArray(legs)) {
      throw new BadRequestException('legs must be an array');
    }
    return this.prisma.$transaction(async (tx) => {
      await this.lockStrategyRow(tx, strategyId);
      await tx.strategyLeg.deleteMany({ where: { strategyId } });
      const created = [];
      for (let i = 0; i < legs.length; i++) {
        const { strategyId: _sid, ...data } = legs[i];
        const leg = await tx.strategyLeg.create({
          data: { ...data, strategyId, legNumber: i + 1 },
        });
        created.push(leg);
      }
      const full = await tx.strategy.findUnique({
        where: { id: strategyId },
        include: { legs: { orderBy: { legNumber: 'asc' } } },
      });
      await this.recordVersionWithTx(tx, full, 'Legs replaced');
      return created;
    }).then(async (created) => {
      await this.invalidateGovernanceForRiskFields(strategyId, ['legs'], userId);
      this.scheduleTestingAfterChange(strategyId, ['legs'], userId);
      return created;
    });
  }

  // ---- Kavach adjustment plan / status ----

  async validateAdjustmentPlanForStrategy(id: string, dto: ValidateAdjustmentPlanDto) {
    const strategy = await this.prisma.strategy.findUnique({ where: { id } });
    if (!strategy) throw new NotFoundException('Strategy not found');
    const riskPolicy = dto.riskPolicy !== undefined ? dto.riskPolicy : (strategy as any).riskPolicy;
    const result = validateAdjustmentPlan(dto.adjustmentPlan, {
      riskPolicy,
      underlying: this.strategyUnderlying(strategy as any),
      enforceRiskPolicy: true,
    });
    return {
      strategyId: id,
      strategyVersion: (strategy as any).version ?? null,
      valid: result.valid,
      errors: result.errors,
      configId: result.configId,
      configHash: result.configHash,
      normalized: result.normalized,
    };
  }

  /**
   * Shared GET proxy for Kuber Alpha Kavach read endpoints. `signedPath` is the
   * request path WITHOUT query string (ServiceAuth signs METHOD + PATH + body
   * hash); `pathWithQuery` is the actual request target. Unconfigured or
   * unreachable upstream returns `{ available: false, reason }` honestly
   * (HTTP 200, no fabricated data). Successful upstream responses pass through
   * unchanged (including Kuber Alpha's own `{ available: false, reason }`).
   */
  private async proxyKuberAlphaKavachGet(
    signedPath: string,
    pathWithQuery: string,
  ) {
    const baseUrlRaw = process.env.KUBER_ALPHA_BASE_URL?.trim();
    if (!baseUrlRaw) return { available: false, reason: 'KUBER_ALPHA_BASE_URL_NOT_CONFIGURED' };
    if (!/^https?:\/\//i.test(baseUrlRaw)) return { available: false, reason: 'KUBER_ALPHA_BASE_URL_INVALID' };
    const baseUrl = baseUrlRaw.replace(/\/+$/, '');
    const timeoutMs = this.kavachTimeoutMs();
    const serviceHeaders = buildKuberAlphaServiceHeaders(process.env, 'GET', signedPath, '');
    const headers: Record<string, string> = { Accept: 'application/json', ...(serviceHeaders ?? {}) };
    if (!serviceHeaders) {
      const username = process.env.KUBER_ALPHA_USERNAME?.trim();
      const password = process.env.KUBER_ALPHA_PASSWORD?.trim();
      if (!username || !password) return { available: false, reason: 'KUBER_ALPHA_AUTH_NOT_CONFIGURED' };
      let token: string;
      try {
        token = await this.kuberAlphaLogin(baseUrl, username, password, timeoutMs);
      } catch (error) {
        return {
          available: false,
          reason: 'KUBER_ALPHA_LOGIN_FAILED',
          detail: (error as Error)?.message || String(error),
        };
      }
      headers.Authorization = `Bearer ${token}`;
    }
    let res: Response;
    try {
      res = await this.kavachTimedFetch(`${baseUrl}${pathWithQuery}`, { method: 'GET', headers }, timeoutMs);
    } catch (error) {
      return {
        available: false,
        reason: 'KUBER_ALPHA_UNREACHABLE',
        detail: (error as Error)?.message || String(error),
      };
    }
    const text = await res.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    if (!res.ok) {
      return {
        available: false,
        reason: `KUBER_ALPHA_HTTP_${res.status}`,
        detail:
          body?.error?.message ||
          body?.message ||
          (typeof text === 'string' && text.trim() ? text.slice(0, 300) : null),
      };
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return { available: false, reason: 'KUBER_ALPHA_INVALID_RESPONSE' };
    }
    return body;
  }

  /** Fetch strategy id/version for Kavach proxies; 404 when the strategy does not exist. */
  private async resolveStrategyForKavachProxy(id: string): Promise<{ id: string; version: string }> {
    const strategy = await this.prisma.strategy.findUnique({
      where: { id },
      select: { id: true, version: true },
    });
    if (!strategy) throw new NotFoundException('Strategy not found');
    return { id, version: String((strategy as any).version || '1.0.0') };
  }

  /**
   * Proxy Kuber Alpha's Kavach adjustment status endpoint. Unconfigured or
   * unreachable upstream returns `{ available: false, reason }` honestly
   * (HTTP 200, no fabricated data). Successful upstream responses pass through.
   */
  async getKavachAdjustmentStatus(id: string) {
    const { version } = await this.resolveStrategyForKavachProxy(id);
    const signedPath = '/api/v1/kavach/adjustment-status';
    const pathWithQuery = `${signedPath}?strategyId=${encodeURIComponent(id)}&version=${encodeURIComponent(version)}`;
    return this.proxyKuberAlphaKavachGet(signedPath, pathWithQuery);
  }

  /**
   * Proxy Kuber Alpha's Kavach monitoring status (`/api/v1/kavach/monitoring-status`),
   * which reports TalkDelta portfolio mapping/source health plus each strategy's
   * Kavach monitoring config state. Upstream failures return `{ available: false,
   * reason, detail? }` with HTTP 200; Kuber Alpha's own `{ available: false }`
   * payloads pass through unchanged.
   */
  async getKavachMonitoringHealth(id: string) {
    const { version } = await this.resolveStrategyForKavachProxy(id);
    const signedPath = '/api/v1/kavach/monitoring-status';
    const pathWithQuery = `${signedPath}?strategyId=${encodeURIComponent(id)}&version=${encodeURIComponent(version)}`;
    return this.proxyKuberAlphaKavachGet(signedPath, pathWithQuery);
  }

  // ---- Family Templates ----

  async getFamilies() {
    return FAMILY_TEMPLATES;
  }

  async getFamilyDefaults(family: string) {
    const tmpl = FAMILY_TEMPLATES.find((f) => f.id === family);
    if (!tmpl) throw new NotFoundException('Family not found');
    return tmpl;
  }
}
