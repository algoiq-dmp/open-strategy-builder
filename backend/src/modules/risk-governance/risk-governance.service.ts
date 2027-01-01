import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import { TtlCache, envPositiveInt } from '../../common/ttl-cache';
import { canonicalJson, sha256Hex } from '../strategies/canonical-json';
import { StrategySyncService, buildKuberAlphaServiceHeaders } from '../strategy-sync/strategy-sync.service';
import {
  AUTHORIZED_APPROVER_ROLES,
  RISK_GOVERNANCE_FIELDS,
  RISK_GOVERNANCE_SCHEMA_VERSION,
  UserRiskPolicyDocument,
  MasterRiskPolicyDocument,
  RiskGovernanceContract,
  RiskGovernanceEvaluationContext,
  RiskGovernanceGoNoGoReport,
  RiskGovernancePolicyReference,
  computeStandardRiskAmount,
  createDefaultExceptionCeiling,
  createDefaultMasterPolicy,
  createDefaultUserPolicy,
  evaluateRiskGovernance,
  normalizeRiskGovernanceContract,
  resolveServerManagedExceptionCeiling,
} from './contract';

type RoleContext = { actorId: string; actorName?: string; role: string };

function isObject(value: unknown): value is Record<string, any> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function finite(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

@Injectable()
export class RiskGovernanceService {
  private readonly logger = new Logger(RiskGovernanceService.name);
  private defaultsReady = false;
  private suppressPolicySync = false;
  private readonly policyCache = new TtlCache<any>(envPositiveInt('RISK_POLICY_CACHE_TTL_MS', 5000), 200);
  private lastPolicySyncAttemptMs = 0;
  private policySyncInFlight = false;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly sync?: StrategySyncService,
  ) {}

  private get db(): any {
    return this.prisma as any;
  }

  // ------------------------------------------------------------ policy bootstrap & hashing

  private policyHash(policy: Record<string, any>): string {
    const clone = { ...policy };
    delete clone.policyHash;
    return `sha256:${sha256Hex(canonicalJson(clone))}`;
  }

  async ensurePolicyDefaults(): Promise<void> {
    if (this.defaultsReady) return;
    try {
      const activeMaster = await this.db.riskGovernancePolicy.findFirst({
        where: { policyType: 'MASTER', active: true },
        orderBy: { version: 'desc' },
      });
      if (!activeMaster) {
        const doc = createDefaultMasterPolicy() as unknown as Record<string, any>;
        await this.db.riskGovernancePolicy.create({
          data: {
            policyId: doc.policyId,
            version: doc.version,
            policyType: 'MASTER',
            active: true,
            document: doc,
            updatedBy: 'system',
          },
        });
      }
      const defaultUser = await this.db.riskGovernancePolicy.findFirst({
        where: { policyType: 'USER', policyId: 'USER-DEFAULT', active: true },
        orderBy: { version: 'desc' },
      });
      if (!defaultUser) {
        const doc = createDefaultUserPolicy() as unknown as Record<string, any>;
        await this.db.riskGovernancePolicy.create({
          data: {
            policyId: doc.policyId,
            version: doc.version,
            policyType: 'USER',
            ownerUserId: doc.ownerUserId,
            clientId: doc.clientId,
            active: true,
            document: doc,
            updatedBy: 'system',
          },
        });
      }
      this.policyCache.clear();
      this.defaultsReady = true;
    } catch (error) {
      this.logger.warn(`Risk governance policy bootstrap skipped: ${(error as Error)?.message || error}`);
    }
  }

  /**
   * Keeps the Strategy Factory Master Risk Policy aligned with Kuber Alpha, which is authoritative for
   * Master Risk Policy versions. When Kuber Alpha publishes a newer master policy version (e.g. updated
   * fund capital / max portfolio loss %), the newer version is mirrored here (audited) so defaults,
   * validation rules and policy references stay consistent across both applications. Best effort:
   * never blocks policy/strategy operations when Kuber Alpha is unreachable or auth is not configured.
   */
  async syncMasterPolicyFromKuberAlpha(reason = 'Kuber Alpha master risk policy sync'): Promise<{
    synced: boolean; reason: string; localVersion?: number; kuberAlphaVersion?: number;
  }> {
    await this.ensurePolicyDefaults();
    const baseUrlRaw = process.env.KUBER_ALPHA_BASE_URL?.trim();
    if (!baseUrlRaw || !/^https?:\/\//i.test(baseUrlRaw)) {
      return { synced: false, reason: 'KUBER_ALPHA_BASE_URL_NOT_CONFIGURED' };
    }
    const baseUrl = baseUrlRaw.replace(/\/+$/, '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    timer.unref?.();
    try {
      const path = '/api/v1/risk-governance/master-policy';
      let res: Response | null = null;
      const serviceHeaders = buildKuberAlphaServiceHeaders(process.env, 'GET', path, '');
      if (serviceHeaders) {
        res = await fetch(`${baseUrl}${path}`, { headers: serviceHeaders, signal: controller.signal });
        if (res.status === 401 || res.status === 403) res = null;
      }
      if (!res) {
        const username = process.env.KUBER_ALPHA_USERNAME?.trim();
        const password = process.env.KUBER_ALPHA_PASSWORD?.trim();
        if (!username || !password) return { synced: false, reason: 'KUBER_ALPHA_AUTH_NOT_CONFIGURED' };
        const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ Username: username, Password: password }), signal: controller.signal,
        });
        const loginBody: any = await loginRes.json().catch(() => null);
        const token = loginBody?.token || loginBody?.Token;
        if (!loginRes.ok || !token) return { synced: false, reason: `KUBER_ALPHA_LOGIN_HTTP_${loginRes.status}` };
        res = await fetch(`${baseUrl}${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
      }
      if (!res.ok) return { synced: false, reason: `KUBER_ALPHA_HTTP_${res.status}` };
      const payload: any = await res.json().catch(() => null);
      const ka = payload?.policy ?? payload;
      const kaVersion = Math.trunc(finite(ka?.version, 0));
      if (!(kaVersion > 0) || !(finite(ka?.totalFundCapital) > 0)) return { synced: false, reason: 'KUBER_ALPHA_POLICY_INVALID' };
      const local = await this.getActiveMasterPolicy();
      if (kaVersion <= local.document.version) {
        return { synced: false, reason: 'UP_TO_DATE', localVersion: local.document.version, kuberAlphaVersion: kaVersion };
      }
      const candidate: Record<string, any> = {
        ...local.document,
        policyId: 'MASTER', policyType: 'MASTER', version: kaVersion, active: true,
        totalFundCapital: finite(ka.totalFundCapital),
        maxPortfolioLossAmount: finite(ka.maxPortfolioLossAmount),
        maxPortfolioLossPercent: finite(ka.maxPortfolioLossPercent),
        globalDailyLossLimitAmount: finite(ka.globalDailyLossLimitAmount, finite(local.document.globalDailyLossLimitAmount)),
        globalDailyLossLimitPercent: finite(ka.globalDailyLossLimitPercent, finite(local.document.globalDailyLossLimitPercent)),
        maxPortfolioExposureAmount: finite(ka.maxPortfolioExposureAmount, finite(local.document.maxPortfolioExposureAmount)),
        maxExposurePercentOfFund: finite(ka.maxExposurePercentOfFund, finite(local.document.maxExposurePercentOfFund)),
        maxMarginUtilizationPercent: finite(ka.maxMarginUtilizationPercent, finite(local.document.maxMarginUtilizationPercent)),
        maxRiskPercentPerStrategy: finite(ka.maxRiskPercentPerStrategy),
        maxStrategyLossAmountCap: finite(ka.maxStrategyLossAmountCap),
        updatedBy: 'kuber-alpha-sync', updatedAt: new Date().toISOString(),
        reason: `${reason}: Kuber Alpha Master Risk Policy v${kaVersion}${ka.reason ? ` (${String(ka.reason).slice(0, 160)})` : ''}`,
      };
      delete candidate.policyHash;
      const errors = this.validateMasterPolicy(candidate);
      if (errors.length) return { synced: false, reason: `MASTER_POLICY_INVALID:${errors.join(',')}` };
      await this.db.$transaction(async (tx: any) => {
        await tx.riskGovernancePolicy.updateMany({ where: { policyType: 'MASTER', active: true }, data: { active: false } });
        await tx.riskGovernancePolicy.create({
          data: { policyId: 'MASTER', version: kaVersion, policyType: 'MASTER', active: true, document: candidate, updatedBy: 'kuber-alpha-sync' },
        });
        await tx.riskGovernanceAudit.create({
          data: {
            action: 'MASTER_POLICY_SYNCED_FROM_KUBER_ALPHA', field: 'masterPolicy',
            previousValue: local.document as any, newValue: candidate as any,
            actorId: 'kuber-alpha-sync', actorRole: 'service', policyId: 'MASTER', policyVersion: kaVersion,
            details: { reason, kuberAlphaVersion: kaVersion } as any,
          },
        });
      });
      this.policyCache.clear();
      this.logger.log(`Master Risk Policy synced from Kuber Alpha v${kaVersion} (previous local v${local.document.version})`);
      return { synced: true, reason: 'SYNCED', localVersion: kaVersion, kuberAlphaVersion: kaVersion };
    } catch (error) {
      return { synced: false, reason: (error as Error)?.name === 'AbortError' ? 'KUBER_ALPHA_TIMEOUT' : 'KUBER_ALPHA_UNREACHABLE' };
    } finally {
      clearTimeout(timer);
    }
  }

  async getActiveMasterPolicy(): Promise<{ document: MasterRiskPolicyDocument; hash: string }> {
    await this.ensurePolicyDefaults();
    const row = await this.db.riskGovernancePolicy.findFirst({
      where: { policyType: 'MASTER', active: true },
      orderBy: { version: 'desc' },
    });
    const document = (row?.document ?? createDefaultMasterPolicy()) as MasterRiskPolicyDocument;
    return { document, hash: this.policyHash(document as unknown as Record<string, any>) };
  }

  async listUserPolicies(): Promise<UserRiskPolicyDocument[]> {
    await this.ensurePolicyDefaults();
    const rows: any[] = await this.db.riskGovernancePolicy.findMany({
      where: { policyType: 'USER', active: true },
      orderBy: [{ updatedAt: 'desc' }],
    });
    return rows.map((r) => r.document as UserRiskPolicyDocument);
  }

  async resolveUserPolicy(ownerUserId: string, clientId: string): Promise<UserRiskPolicyDocument> {
    const all = await this.listUserPolicies();
    const normOwner = str(ownerUserId).toLowerCase();
    const normClient = str(clientId).toLowerCase();
    const exact = all.find(
      (p) =>
        p.ownerUserId.toLowerCase() === normOwner &&
        normOwner !== '*' &&
        (p.clientId || '').toLowerCase() === normClient,
    );
    if (exact) return exact;
    const byOwner = all.find((p) => p.ownerUserId.toLowerCase() === normOwner && normOwner !== '*');
    if (byOwner) return byOwner;
    if (normClient) {
      const byClient = all.find((p) => (p.clientId || '').toLowerCase() === normClient);
      if (byClient) return byClient;
    }
    return all.find((p) => p.ownerUserId === '*') ?? createDefaultUserPolicy();
  }

  private validateMasterPolicy(doc: Record<string, any>): string[] {
    const errors: string[] = [];
    const positive = [
      'totalFundCapital',
      'maxPortfolioLossAmount',
      'maxPortfolioLossPercent',
      'maxRiskPercentPerStrategy',
      'maxStrategyLossAmountCap',
      'maxPortfolioExposureAmount',
      'maxExposurePercentOfFund',
      'maxMarginUtilizationPercent',
    ];
    for (const key of positive) {
      if (!(finite(doc[key]) > 0)) errors.push(`${key}_MUST_BE_POSITIVE`);
    }
    if (finite(doc.maxRiskPercentPerStrategy) > 100) errors.push('MAX_RISK_PERCENT_PER_STRATEGY_OUT_OF_RANGE');
    if (finite(doc.maxPortfolioLossPercent) > 100) errors.push('MAX_PORTFOLIO_LOSS_PERCENT_OUT_OF_RANGE');
    if (finite(doc.maxStrategyLossAmountCap) > finite(doc.totalFundCapital)) {
      errors.push('MAX_STRATEGY_LOSS_CAP_EXCEEDS_FUND_CAPITAL');
    }
    if (finite(doc.maxPortfolioLossAmount) > finite(doc.totalFundCapital)) {
      errors.push('MAX_PORTFOLIO_LOSS_EXCEEDS_FUND_CAPITAL');
    }
    return errors;
  }

  private validateUserPolicy(doc: Record<string, any>, master: MasterRiskPolicyDocument): string[] {
    const errors: string[] = [];
    if (!(finite(doc.maxRiskPercentPerStrategy) > 0)) errors.push('MAX_RISK_PERCENT_PER_STRATEGY_MUST_BE_POSITIVE');
    if (finite(doc.maxRiskPercentPerStrategy) > master.maxRiskPercentPerStrategy + 0.0001) {
      errors.push('USER_STANDARD_RISK_EXCEEDS_MASTER_CAP');
    }
    if (!(finite(doc.maxStrategyLossAmount) > 0)) errors.push('MAX_STRATEGY_LOSS_MUST_BE_POSITIVE');
    if (finite(doc.maxStrategyLossAmount) > master.maxStrategyLossAmountCap + 0.01) {
      errors.push('USER_MAX_LOSS_EXCEEDS_MASTER_CAP');
    }
    if (!(finite(doc.maxAggregateRiskAmount) > 0)) errors.push('MAX_AGGREGATE_RISK_MUST_BE_POSITIVE');
    if (finite(doc.maxAggregateRiskAmount) > master.maxPortfolioLossAmount + 0.01) {
      errors.push('USER_AGGREGATE_RISK_EXCEEDS_MASTER_CAP');
    }
    if (!(finite(doc.maxCapitalAllocated) > 0)) errors.push('MAX_CAPITAL_MUST_BE_POSITIVE');
    if (finite(doc.maxCapitalAllocated) > master.totalFundCapital + 0.01) {
      errors.push('USER_MAX_CAPITAL_EXCEEDS_FUND_CAPITAL');
    }
    if (!(Math.trunc(finite(doc.maxStrategies)) >= 1)) errors.push('MAX_STRATEGIES_INVALID');
    if (!(finite(doc.maxExceptionRiskPercent) > 0)) errors.push('MAX_EXCEPTION_RISK_MUST_BE_POSITIVE');
    if (finite(doc.maxExceptionRiskPercent) > master.maxRiskPercentPerStrategy + 0.0001) {
      errors.push('USER_EXCEPTION_RISK_EXCEEDS_MASTER_CAP');
    }
    if (finite(doc.maxExceptionRiskPercent) < finite(doc.maxRiskPercentPerStrategy) - 0.0001) {
      errors.push('USER_EXCEPTION_RISK_BELOW_STANDARD_RISK');
    }
    if (!(finite(doc.maxExceptionLossAmount) > 0)) errors.push('MAX_EXCEPTION_LOSS_MUST_BE_POSITIVE');
    if (finite(doc.maxExceptionLossAmount) > master.maxStrategyLossAmountCap + 0.01) {
      errors.push('USER_EXCEPTION_LOSS_EXCEEDS_MASTER_CAP');
    }
    if (finite(doc.maxExceptionLossAmount) < finite(doc.maxStrategyLossAmount) - 0.01) {
      errors.push('USER_EXCEPTION_LOSS_BELOW_STANDARD_LOSS');
    }
    return errors;
  }

  async saveMasterPolicy(body: Record<string, any>, actor: RoleContext, reason = '') {
    await this.ensurePolicyDefaults();
    const current = await this.getActiveMasterPolicy();
    const candidate: Record<string, any> = {
      ...current.document,
      ...(isObject(body) ? body : {}),
      policyId: 'MASTER',
      policyType: 'MASTER',
      version: current.document.version + 1,
      active: true,
      updatedBy: actor.actorId,
      updatedAt: new Date().toISOString(),
      reason: str(reason),
    };
    delete candidate.policyHash;
    const errors = this.validateMasterPolicy(candidate);
    if (errors.length) {
      throw new BadRequestException({ error: 'MASTER_POLICY_INVALID', message: 'Master risk policy failed validation', details: errors });
    }
    await this.db.$transaction(async (tx: any) => {
      await tx.riskGovernancePolicy.updateMany({ where: { policyType: 'MASTER', active: true }, data: { active: false } });
      await tx.riskGovernancePolicy.create({
        data: {
          policyId: 'MASTER',
          version: candidate.version,
          policyType: 'MASTER',
          active: true,
          document: candidate,
          updatedBy: actor.actorId,
        },
      });
      await tx.riskGovernanceAudit.create({
        data: {
          action: 'MASTER_POLICY_UPDATED',
          field: 'masterPolicy',
          previousValue: current.document as any,
          newValue: candidate as any,
          actorId: actor.actorId,
          actorRole: actor.role,
          policyId: 'MASTER',
          policyVersion: candidate.version,
          details: { reason } as any,
        },
      });
    });
    this.policyCache.clear();
    this.suppressPolicySync = true;
    try { return await this.getPolicyBundle(actor.actorId); } finally { this.suppressPolicySync = false; }
  }

  async saveUserPolicy(body: Record<string, any>, actor: RoleContext, reason = '') {
    await this.ensurePolicyDefaults();
    const master = (await this.getActiveMasterPolicy()).document;
    const ownerUserId = str(body?.ownerUserId) || str(body?.userId) || '*';
    const clientId = str(body?.clientId);
    const existing = (await this.listUserPolicies()).find(
      (p) => p.ownerUserId.toLowerCase() === ownerUserId.toLowerCase() && (p.clientId || '').toLowerCase() === clientId.toLowerCase(),
    );
    const policyId =
      str(body?.policyId) ||
      existing?.policyId ||
      (ownerUserId === '*' ? 'USER-DEFAULT' : `USER-${ownerUserId}${clientId ? `-${clientId}` : ''}`);
    const candidate: Record<string, any> = {
      ...(existing || createDefaultUserPolicy(ownerUserId, clientId)),
      ...(isObject(body) ? body : {}),
      policyId,
      policyType: 'USER',
      ownerUserId,
      clientId,
      version: (existing?.version ?? 0) + 1,
      active: true,
      updatedBy: actor.actorId,
      updatedAt: new Date().toISOString(),
      reason: str(reason),
    };
    const errors = this.validateUserPolicy(candidate, master);
    if (errors.length) {
      throw new BadRequestException({ error: 'USER_POLICY_INVALID', message: 'User/client risk policy failed validation', details: errors });
    }
    await this.db.$transaction(async (tx: any) => {
      await tx.riskGovernancePolicy.updateMany({ where: { policyType: 'USER', policyId, active: true }, data: { active: false } });
      await tx.riskGovernancePolicy.create({
        data: {
          policyId,
          version: candidate.version,
          policyType: 'USER',
          ownerUserId,
          clientId,
          active: true,
          document: candidate,
          updatedBy: actor.actorId,
        },
      });
      await tx.riskGovernanceAudit.create({
        data: {
          action: 'USER_POLICY_UPDATED',
          field: 'userPolicy',
          previousValue: (existing ?? null) as any,
          newValue: candidate as any,
          actorId: actor.actorId,
          actorRole: actor.role,
          policyId,
          policyVersion: candidate.version,
          details: { reason } as any,
        },
      });
    });
    this.policyCache.clear();
    return this.getPolicyBundle(actor.actorId);
  }

  /** Fire-and-forget, throttled Kuber Alpha master-policy refresh (never blocks GET). */
  private scheduleBackgroundPolicySync(): void {
    if (process.env.VITEST || this.suppressPolicySync || this.policySyncInFlight) return;
    const intervalMs = envPositiveInt('RISK_POLICY_SYNC_INTERVAL_MS', 300000);
    const now = Date.now();
    if (now - this.lastPolicySyncAttemptMs < intervalMs) return;
    this.lastPolicySyncAttemptMs = now;
    this.policySyncInFlight = true;
    void this.syncMasterPolicyFromKuberAlpha('background-policy-refresh')
      .catch(() => undefined)
      .finally(() => {
        this.policySyncInFlight = false;
      });
  }

  async getPolicyBundle(userId: string, ownerUserId?: string, clientId?: string, strategyId?: string) {
    await this.ensurePolicyDefaults();
    this.scheduleBackgroundPolicySync();
    const cacheKey = `${userId}|${ownerUserId || ''}|${clientId || ''}|${strategyId || ''}`;
    const cached = this.policyCache.get(cacheKey);
    if (cached) return cached;
    const master = await this.getActiveMasterPolicy();
    const userPolicies = await this.listUserPolicies();
    let user = await this.db.user?.findUnique({ where: { id: ownerUserId || userId } }).catch(() => null);
    if (!user && ownerUserId) user = await this.db.user?.findUnique({ where: { id: ownerUserId } }).catch(() => null);
    let resolvedOwner = ownerUserId || user?.id || userId;
    let resolvedClient = clientId || user?.clientId || '';
    if (!resolvedClient) {
      // Deterministic derived client mapping for users created before clientId existed.
      // Read-path GET must not mutate the user row; persistence happens through explicit writes.
      resolvedClient = `CLIENT-${String(resolvedOwner).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase()}`;
    }
    const userPolicy = await this.resolveUserPolicy(resolvedOwner, resolvedClient);
    let strategy: any = null;
    if (strategyId) {
      strategy = await this.db.strategy?.findUnique({ where: { id: strategyId } }).catch(() => null);
    }
    const existing = normalizeRiskGovernanceContract(strategy?.riskGovernance ?? null);
    const capitalBasis = Math.min(1_000_000, userPolicy.maxCapitalAllocated);
    const standardRiskPercent = userPolicy.maxRiskPercentPerStrategy;
    const standardRiskAmount = computeStandardRiskAmount(capitalBasis, standardRiskPercent);
    const defaults: RiskGovernanceContract = {
      schemaVersion: RISK_GOVERNANCE_SCHEMA_VERSION,
      riskConfigId: existing?.riskConfigId || strategy?.riskConfigId || '',
      riskConfigVersion: existing?.riskConfigVersion || strategy?.riskConfigVersion || 0,
      ownerUserId: resolvedOwner,
      clientId: resolvedClient,
      standardRiskPercent,
      capitalBasis,
      standardRiskAmount,
      maximumLoss: standardRiskAmount,
      maximumCapital: capitalBasis,
      maximumStrategies: userPolicy.maxStrategies,
      aggregateRisk: {
        maxAggregateRiskAmount: Math.min(userPolicy.maxAggregateRiskAmount, master.document.maxPortfolioLossAmount),
        maxAggregateRiskPercent: master.document.maxPortfolioLossPercent,
        policyReference: `${master.document.policyId}:${master.document.version}`,
      },
      exceptionCeiling: existing?.exceptionCeiling || createDefaultExceptionCeiling(standardRiskPercent),
      policyReference: {
        policyId: master.document.policyId,
        policyVersion: master.document.version,
        masterPolicyVersion: master.document.version,
        policyHash: master.hash,
      },
      approvalStatus: existing?.approvalStatus || 'DRAFT',
      approvedBy: existing?.approvedBy || null,
      approvedAt: existing?.approvedAt || null,
      effectiveDate: existing?.effectiveDate || null,
      lastUpdatedAt: new Date().toISOString(),
    };
    const bundle = {
      masterPolicy: { ...master.document, policyHash: master.hash },
      userPolicies,
      applicableUserPolicy: userPolicy,
      defaults,
      existing: existing || null,
      strategy: strategy
        ? {
            id: strategy.id,
            status: strategy.status,
            riskConfigId: strategy.riskConfigId,
            riskConfigVersion: strategy.riskConfigVersion,
            riskGovernanceStatus: strategy.riskGovernanceStatus,
            riskGovernanceReport: strategy.riskGovernanceReport,
            riskGovernanceValidatedAt: strategy.riskGovernanceValidatedAt,
            riskGovernanceApprovedBy: strategy.riskGovernanceApprovedBy,
            riskGovernanceApprovedAt: strategy.riskGovernanceApprovedAt,
            kuberAlphaRiskValidation: strategy.kuberAlphaRiskValidation,
            kuberAlphaRiskValidatedAt: strategy.kuberAlphaRiskValidatedAt,
          }
        : null,
    };
    this.policyCache.set(cacheKey, bundle);
    return bundle;
  }

  // ------------------------------------------------------------ evaluation

  private async loadStrategyOrThrow(strategyId: string) {
    const strategy = await this.db.strategy.findUnique({
      where: { id: strategyId },
      include: { legs: { orderBy: { legNumber: 'asc' } } },
    });
    if (!strategy) throw new NotFoundException('Strategy not found');
    return strategy;
  }

  private governanceNumbers(row: Record<string, any>): { maxLoss: number; maxCapital: number } {
    const gov = isObject(row.riskGovernance) ? row.riskGovernance : {};
    const riskPolicy = isObject(row.riskPolicy) ? row.riskPolicy : {};
    const stop = isObject(riskPolicy.stopLoss) ? riskPolicy.stopLoss : {};
    const stopLossConfig = isObject(row.stopLossConfig) ? row.stopLossConfig : {};
    const portfolio = isObject(row.portfolioRules) ? row.portfolioRules : {};
    const maxLoss =
      finite(gov.maximumLoss) ||
      finite(stop.maxLossAmount) ||
      finite(stop.pnlThreshold ? Math.abs(stop.pnlThreshold) : 0) ||
      finite(stopLossConfig.value) ||
      0;
    const maxCapital = finite(gov.maximumCapital) || finite(portfolio.maxCapital) || 0;
    return { maxLoss: Math.max(0, maxLoss), maxCapital: Math.max(0, maxCapital) };
  }

  private async buildEvaluationContext(
    strategy: Record<string, any>,
    contract: RiskGovernanceContract | null,
    options: { overrideOwnerUserId?: string; overrideClientId?: string; nowUtc?: Date } = {},
  ): Promise<{ report: RiskGovernanceGoNoGoReport; master: { document: MasterRiskPolicyDocument; hash: string }; userPolicy: UserRiskPolicyDocument }> {
    const master = await this.getActiveMasterPolicy();
    const ownerUserId = str(contract?.ownerUserId) || options.overrideOwnerUserId || str(strategy.ownerId);
    const clientId = str(contract?.clientId) || options.overrideClientId || '';
    const userPolicy = await this.resolveUserPolicy(ownerUserId, clientId);
    const ownerUser = ownerUserId
      ? await this.db.user?.findUnique({ where: { id: ownerUserId } }).catch(() => null)
      : null;
    let existingActiveRiskAmount = 0;
    let existingAllocatedCapital = 0;
    let activeStrategyCount = 0;
    let pendingStrategyCount = 0;
    try {
      const rows: any[] = await this.db.strategy.findMany({
        where: {
          id: { not: strategy.id },
          ...(ownerUserId ? { ownerId: ownerUserId } : {}),
        },
      });
      for (const row of rows) {
        const gov = isObject(row.riskGovernance) ? row.riskGovernance : {};
        const govClient = str(gov.clientId);
        if (clientId && govClient && govClient.toLowerCase() !== clientId.toLowerCase()) continue;
        const status = String(row.status || '').toUpperCase();
        const govStatus = String(row.riskGovernanceStatus || '').toUpperCase();
        const active = status === 'ACTIVE';
        const readyOrApproved =
          status === 'READY' || govStatus === 'APPROVED' || govStatus === 'READY_FOR_KUBER_ALPHA';
        if (!active && !readyOrApproved) continue;
        const nums = this.governanceNumbers(row);
        existingActiveRiskAmount += nums.maxLoss;
        existingAllocatedCapital += nums.maxCapital;
        if (active) activeStrategyCount += 1;
        else pendingStrategyCount += 1;
      }
    } catch {
      /* aggregate context is best-effort; evaluation still fails closed via policy checks */
    }
    const ctx: RiskGovernanceEvaluationContext = {
      contract,
      strategyId: strategy.id,
      strategyOwnerId: str(strategy.ownerId) || null,
      ownerUserExists: ownerUserId ? ownerUser !== null : false,
      ownerUserActive: ownerUser ? ownerUser.isActive !== false : false,
      currentMasterPolicy: master.document,
      masterPolicyVersion: master.document.version,
      masterPolicyHash: master.hash,
      userPolicy,
      existingActiveRiskAmount,
      openPositionsRiskAmount: 0,
      existingAllocatedCapital,
      activeStrategyCount,
      pendingStrategyCount,
      nowUtc: options.nowUtc ?? new Date(),
    };
    return { report: evaluateRiskGovernance(ctx), master, userPolicy };
  }

  private derivePersistedStatus(
    strategy: Record<string, any>,
    contract: RiskGovernanceContract | null,
    report: RiskGovernanceGoNoGoReport,
  ): string {
    if (!contract) return 'RISK_CONFIGURATION_PENDING';
    if (!report.fieldChecksPassed) return 'RISK_VALIDATION_FAILED';
    if (contract.approvalStatus !== 'APPROVED' || report.decision !== 'GO') return 'RISK_CONFIGURATION_PENDING';
    const kaStatus = String((strategy.kuberAlphaRiskValidation as any)?.status || '').toUpperCase();
    if (String(strategy.status || '').toUpperCase() === 'READY' || kaStatus === 'APPROVED_FOR_LIVE_ACTIVATION') {
      return 'READY_FOR_KUBER_ALPHA';
    }
    return 'APPROVED';
  }

  private async recordAudit(entries: Array<Record<string, any>>) {
    if (!entries.length) return;
    try {
      await this.db.riskGovernanceAudit.createMany({ data: entries });
    } catch (error) {
      this.logger.warn(`Risk governance audit write failed: ${(error as Error)?.message || error}`);
    }
  }

  private shallowDiff(previous: Record<string, any> | null, next: Record<string, any>): Array<{ field: string; previous: any; next: any }> {
    const keys = new Set([...Object.keys(previous || {}), ...Object.keys(next || {})]);
    const diffs: Array<{ field: string; previous: any; next: any }> = [];
    for (const key of keys) {
      const a = previous ? (previous as any)[key] : undefined;
      const b = (next as any)[key];
      if (canonicalJson(a ?? null) !== canonicalJson(b ?? null)) {
        diffs.push({ field: key, previous: a ?? null, next: b ?? null });
      }
    }
    return diffs;
  }

  /**
   * Called after Strategy create/update when a riskGovernance payload was saved.
   * Normalizes the contract, assigns/increments configuration identity/version,
   * records field-level changes, re-evaluates and persists status/report.
   */
  async onStrategySaved(
    strategyId: string,
    rawContract: unknown,
    actor: RoleContext,
    reason = '',
    options: { allowExceptionTransition?: boolean } = {},
  ) {
    if (rawContract === undefined) return null;
    this.policyCache.clear();
    const strategy = await this.loadStrategyOrThrow(strategyId);
    const master = await this.getActiveMasterPolicy();
    const incoming = normalizeRiskGovernanceContract(rawContract);
    if (!incoming) return null;

    const previous = normalizeRiskGovernanceContract(strategy.riskGovernance ?? null);
    const normalized: RiskGovernanceContract = {
      ...incoming,
      exceptionCeiling: resolveServerManagedExceptionCeiling(
        previous,
        incoming,
        options.allowExceptionTransition === true,
      ),
    };
    const materialChange =
      !previous ||
      canonicalJson({
        ...previous,
        riskConfigVersion: 0,
        approvalStatus: '',
        approvedBy: null,
        approvedAt: null,
        lastUpdatedAt: '',
        lastEditedBy: '',
        lastEditedByRole: '',
        lastEditedAt: '',
      }) !==
        canonicalJson({
          ...normalized,
          riskConfigVersion: 0,
          approvalStatus: '',
          approvedBy: null,
          approvedAt: null,
          lastUpdatedAt: '',
          lastEditedBy: '',
          lastEditedByRole: '',
          lastEditedAt: '',
        });

    const editedAt = new Date().toISOString();
    const next: RiskGovernanceContract = {
      ...normalized,
      riskConfigId: normalized.riskConfigId || strategy.riskConfigId || `RG-${randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase()}`,
      riskConfigVersion: !previous
        ? Math.max(1, strategy.riskConfigVersion || 1)
        : materialChange
          ? Math.max(strategy.riskConfigVersion || previous.riskConfigVersion || 0, previous.riskConfigVersion || 0) + 1
          : strategy.riskConfigVersion || previous.riskConfigVersion || 1,
      // Any material edit invalidates prior approval; approval is granted only by approveStrategyGovernance.
      approvalStatus: materialChange ? 'DRAFT' : previous?.approvalStatus || 'DRAFT',
      approvedBy: materialChange ? null : previous?.approvedBy || null,
      approvedAt: materialChange ? null : previous?.approvedAt || null,
      effectiveDate: materialChange ? null : previous?.effectiveDate || null,
      lastUpdatedAt: editedAt,
      // Sprint 6: persist last editor on the strategy row's governance contract (maker-checker).
      lastEditedBy: actor.actorId,
      lastEditedByRole: actor.role,
      lastEditedAt: editedAt,
    };
    if (!next.policyReference?.policyId || !next.policyReference?.policyVersion) {
      next.policyReference = {
        policyId: master.document.policyId,
        policyVersion: master.document.version,
        masterPolicyVersion: master.document.version,
        policyHash: master.hash,
      };
    }
    if (!next.aggregateRisk.policyReference) {
      next.aggregateRisk = {
        ...next.aggregateRisk,
        policyReference: `${master.document.policyId}:${master.document.version}`,
      };
    }
    if (!next.exceptionCeiling) {
      next.exceptionCeiling = createDefaultExceptionCeiling(next.standardRiskPercent);
    }
    if (next.exceptionCeiling.standardRiskPercent <= 0) {
      next.exceptionCeiling = { ...next.exceptionCeiling, standardRiskPercent: next.standardRiskPercent };
    }

    const { report } = await this.buildEvaluationContext(strategy, next, {
      overrideOwnerUserId: next.ownerUserId,
      overrideClientId: next.clientId,
    });
    const fieldOnly = await this.buildEvaluationContext(strategy, { ...next, approvalStatus: 'APPROVED', approvedBy: 'evaluation', approvedAt: new Date().toISOString() }, {
      overrideOwnerUserId: next.ownerUserId,
      overrideClientId: next.clientId,
    });
    const status = this.derivePersistedStatus(strategy, next, report).replace('RISK_VALIDATION_FAILED', fieldOnly.report.fieldChecksPassed ? 'RISK_CONFIGURATION_PENDING' : 'RISK_VALIDATION_FAILED');
    const diffs = this.shallowDiff(previous as unknown as Record<string, any> | null, next as unknown as Record<string, any>);
    // Every material governance change is published as a NEW immutable strategy version so Kuber Alpha
    // accepts it (same strategyId+version with different content is rejected as STRATEGY_VERSION_CONFLICT)
    // and re-validates / revokes live readiness instead of evaluating stale configuration.
    const nextStrategyVersion = materialChange ? this.bumpStrategyPatchVersion(strategy.version) : String(strategy.version || '1.0.0');
    await this.db.strategy.update({
      where: { id: strategyId },
      data: {
        riskGovernance: next as any,
        riskConfigId: next.riskConfigId,
        riskConfigVersion: next.riskConfigVersion,
        riskGovernanceStatus: status,
        riskGovernanceReport: report as any,
        riskGovernanceValidatedAt: new Date(),
        riskGovernanceApprovedBy: next.approvedBy,
        riskGovernanceApprovedAt: next.approvedAt ? new Date(next.approvedAt) : null,
        ...(materialChange ? { version: nextStrategyVersion } : {}),
      },
    });
    await this.recordAudit([
      ...diffs.map((d) => ({
        strategyId,
        riskConfigId: next.riskConfigId,
        action: 'FIELD_UPDATED',
        field: d.field,
        previousValue: d.previous as any,
        newValue: d.next as any,
        actorId: actor.actorId,
        actorRole: actor.role,
        policyId: master.document.policyId,
        policyVersion: master.document.version,
        details: { reason, riskConfigVersion: next.riskConfigVersion } as any,
      })),
      {
        strategyId,
        riskConfigId: next.riskConfigId,
        action: 'STRATEGY_GOVERNANCE_SAVED',
        field: null,
        previousValue: (previous ?? null) as any,
        newValue: next as any,
        actorId: actor.actorId,
        actorRole: actor.role,
        policyId: master.document.policyId,
        policyVersion: master.document.version,
        details: { reason, riskConfigVersion: next.riskConfigVersion, status } as any,
      },
    ]);
    return this.getStrategyGovernance(strategyId);
  }

  /**
   * Risk-affecting strategy edits invalidate an earlier governance approval.
   * Preserves the contract (and any separately approved exception) but resets
   * approval, bumps the risk configuration/strategy version, clears stored
   * GO/KA validation and downgrades READY/ACTIVE to DRAFT until re-approved.
   */
  async invalidateApprovalForConfigurationChange(
    strategyId: string,
    actor: RoleContext,
    changedFields: string[],
    reason = 'Strategy risk-affecting configuration changed',
  ): Promise<{ invalidated: boolean; reason?: string }> {
    const strategy = await this.loadStrategyOrThrow(strategyId);
    const contract = normalizeRiskGovernanceContract(strategy.riskGovernance ?? null);
    if (!contract) return { invalidated: false, reason: 'NO_GOVERNANCE_CONTRACT' };
    const approvalStatus = String(contract.approvalStatus || '').toUpperCase();
    const governanceStatus = String(strategy.riskGovernanceStatus || '').toUpperCase();
    const hadApproval =
      approvalStatus === 'APPROVED' ||
      ['APPROVED', 'READY_FOR_KUBER_ALPHA'].includes(governanceStatus) ||
      Boolean(contract.approvedBy || contract.approvedAt);
    if (!hadApproval) return { invalidated: false, reason: 'NOT_APPROVED' };

    const master = await this.getActiveMasterPolicy();
    const now = new Date().toISOString();
    const next: RiskGovernanceContract = {
      ...contract,
      riskConfigId:
        contract.riskConfigId ||
        strategy.riskConfigId ||
        `RG-${randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase()}`,
      riskConfigVersion:
        Math.max(Number(strategy.riskConfigVersion || 0), Number(contract.riskConfigVersion || 0)) + 1,
      approvalStatus: 'DRAFT',
      approvedBy: null,
      approvedAt: null,
      effectiveDate: null,
      lastUpdatedAt: now,
    };
    const currentStatus = String(strategy.status || 'DRAFT').toUpperCase();
    const nextStatus = currentStatus === 'READY' || currentStatus === 'ACTIVE' ? 'DRAFT' : strategy.status;
    await this.db.strategy.update({
      where: { id: strategyId },
      data: {
        riskGovernance: next as any,
        riskConfigId: next.riskConfigId,
        riskConfigVersion: next.riskConfigVersion,
        riskGovernanceStatus: 'RISK_CONFIGURATION_PENDING',
        riskGovernanceApprovedBy: null,
        riskGovernanceApprovedAt: null,
        riskGovernanceValidatedAt: null,
        riskGovernanceReport: Prisma.DbNull,
        kuberAlphaRiskValidation: Prisma.DbNull,
        kuberAlphaRiskValidatedAt: null,
        version: this.bumpStrategyPatchVersion(strategy.version),
        ...(nextStatus && nextStatus !== strategy.status ? { status: nextStatus } : {}),
      },
    });
    await this.recordAudit([
      {
        strategyId,
        riskConfigId: next.riskConfigId,
        action: 'STRATEGY_GOVERNANCE_INVALIDATED',
        field: null,
        previousValue: { approvalStatus: contract.approvalStatus, approvedBy: contract.approvedBy, riskConfigVersion: contract.riskConfigVersion } as any,
        newValue: { approvalStatus: 'DRAFT', approvedBy: null, riskConfigVersion: next.riskConfigVersion, changedFields } as any,
        actorId: actor.actorId,
        actorRole: actor.role,
        policyId: master.document.policyId,
        policyVersion: master.document.version,
        details: { reason, changedFields } as any,
      },
    ]);
    await this.enqueueSyncSafe(strategyId, 'RISK_GOVERNANCE_INVALIDATED', actor.actorId);
    return { invalidated: true };
  }

  async saveStrategyGovernance(strategyId: string, body: Record<string, any>, actor: RoleContext, reason = '') {
    const strategy = await this.loadStrategyOrThrow(strategyId);
    if (strategy.ownerId && strategy.ownerId !== actor.actorId && actor.role !== 'admin') {
      throw new ForbiddenException('You can only modify risk governance for your own strategies');
    }
    const raw = isObject(body) && 'riskGovernance' in body ? body.riskGovernance : body;
    const result = await this.onStrategySaved(strategyId, raw, actor, reason);
    // Push the new immutable strategy version to Kuber Alpha for independent validation / two-way status.
    await this.enqueueSyncSafe(strategyId, 'RISK_GOVERNANCE_SAVED', actor.actorId);
    return result;
  }

  /** Best-effort outbox enqueue so governance changes reach Kuber Alpha without waiting for another save. */
  private async enqueueSyncSafe(strategyId: string, eventType: string, actorId?: string) {
    try {
      await this.sync?.enqueueStrategy(strategyId, eventType, actorId);
    } catch (error) {
      this.logger.warn(`Risk governance sync enqueue (${eventType}) failed for ${strategyId}: ${(error as Error)?.message || error}`);
    }
  }

  async validateStrategyGovernance(strategyId: string, actor: RoleContext, requireApproval = true) {
    const strategy = await this.loadStrategyOrThrow(strategyId);
    const contract = normalizeRiskGovernanceContract(strategy.riskGovernance ?? null);
    const { report } = await this.buildEvaluationContext(strategy, contract, {
      overrideOwnerUserId: contract?.ownerUserId || strategy.ownerId || '',
      overrideClientId: contract?.clientId || '',
    });
    // Persist report + status (validation itself never grants approval).
    const effectiveReport = requireApproval ? report : report;
    const status = !contract
      ? 'RISK_CONFIGURATION_PENDING'
      : !report.fieldChecksPassed
        ? 'RISK_VALIDATION_FAILED'
        : contract.approvalStatus === 'APPROVED' && report.goNoGo
          ? this.derivePersistedStatus(strategy, contract, report)
          : 'RISK_CONFIGURATION_PENDING';
    await this.db.strategy.update({
      where: { id: strategyId },
      data: {
        riskGovernanceReport: effectiveReport as any,
        riskGovernanceValidatedAt: new Date(),
        riskGovernanceStatus: status,
      },
    });
    await this.recordAudit([
      {
        strategyId,
        riskConfigId: contract?.riskConfigId || strategy.riskConfigId || null,
        action: 'STRATEGY_GOVERNANCE_VALIDATED',
        field: null,
        previousValue: (strategy.riskGovernanceReport ?? null) as any,
        newValue: effectiveReport as any,
        actorId: actor.actorId,
        actorRole: actor.role,
        policyId: effectiveReport.policyReference?.policyId || 'MASTER',
        policyVersion: effectiveReport.masterPolicyVersion,
        details: { decision: effectiveReport.decision, reasons: effectiveReport.reasons } as any,
      },
    ]);
    return { strategyId, riskGovernanceStatus: status, report: effectiveReport };
  }

  async approveStrategyGovernance(strategyId: string, actor: RoleContext, comment = '') {
    const allowed = ['admin', 'risk_approver', 'risk_admin', 'super_admin', 'approver'];
    if (!allowed.includes(actor.role.toLowerCase())) {
      throw new ForbiddenException('Only an authorized approver (admin/risk_approver) can approve strategy risk governance');
    }
    const strategy = await this.loadStrategyOrThrow(strategyId);
    const contract = normalizeRiskGovernanceContract(strategy.riskGovernance ?? null);
    if (!contract) {
      throw new BadRequestException({ error: 'RISK_GOVERNANCE_MISSING', message: 'Strategy risk governance configuration is missing' });
    }
    const latestEdit: any = await this.db.riskGovernanceAudit.findFirst({
      where: { strategyId, action: { in: ['STRATEGY_GOVERNANCE_SAVED', 'FIELD_UPDATED'] } },
      orderBy: { createdAt: 'desc' },
    });
    if ((contract.lastEditedBy && contract.lastEditedBy === actor.actorId) ||
        (latestEdit?.actorId && latestEdit.actorId === actor.actorId)) {
      throw new ForbiddenException('Maker-checker violation: the last editor cannot approve the same risk configuration');
    }
    // Sprint 6: separation of duties has no admin owner self-approval exemption.
    if (strategy.ownerId && strategy.ownerId === actor.actorId) {
      throw new ForbiddenException('Maker-checker violation: strategy owner cannot approve their own risk configuration');
    }
    const master = await this.getActiveMasterPolicy();
    const fieldCheck = await this.buildEvaluationContext(
      strategy,
      { ...contract, approvalStatus: 'APPROVED', approvedBy: 'evaluation', approvedAt: new Date().toISOString() },
      { overrideOwnerUserId: contract.ownerUserId, overrideClientId: contract.clientId },
    );
    if (!fieldCheck.report.fieldChecksPassed || !fieldCheck.report.goNoGo) {
      throw new BadRequestException({
        error: 'RISK_VALIDATION_FAILED',
        message: 'Risk governance validation failed; approval rejected',
        details: fieldCheck.report.reasons,
        report: fieldCheck.report,
      });
    }
    const now = new Date().toISOString();
    const approved: RiskGovernanceContract = {
      ...contract,
      approvalStatus: 'APPROVED',
      approvedBy: actor.actorName || actor.actorId,
      approvedAt: now,
      effectiveDate: now,
      lastUpdatedAt: now,
      policyReference: {
        policyId: master.document.policyId,
        policyVersion: master.document.version,
        masterPolicyVersion: master.document.version,
        policyHash: master.hash,
      },
    };
    const { report } = await this.buildEvaluationContext(strategy, approved, {
      overrideOwnerUserId: approved.ownerUserId,
      overrideClientId: approved.clientId,
    });
    const status = this.derivePersistedStatus(strategy, approved, report);
    // Material risk governance approval creates a new publishable strategy version so Kuber Alpha
    // accepts the approved risk configuration as an immutable new version (existing imports stay intact).
    const nextVersion = this.bumpStrategyPatchVersion(strategy.version);
    await this.db.strategy.update({
      where: { id: strategyId },
      data: {
        riskGovernance: approved as any,
        riskGovernanceReport: report as any,
        riskGovernanceValidatedAt: new Date(),
        riskGovernanceStatus: status,
        riskGovernanceApprovedBy: approved.approvedBy,
        riskGovernanceApprovedAt: new Date(now),
        version: nextVersion,
      },
    });
    await this.recordAudit([
      {
        strategyId,
        riskConfigId: approved.riskConfigId,
        action: 'STRATEGY_GOVERNANCE_APPROVED',
        field: 'approvalStatus',
        previousValue: { approvalStatus: contract.approvalStatus } as any,
        newValue: { approvalStatus: 'APPROVED', approvedBy: approved.approvedBy, comment } as any,
        actorId: actor.actorId,
        actorRole: actor.role,
        policyId: master.document.policyId,
        policyVersion: master.document.version,
        details: { comment, decision: report.decision, riskConfigVersion: approved.riskConfigVersion, strategyVersion: nextVersion } as any,
      },
    ]);
    // Push the approved risk configuration to Kuber Alpha so it can independently validate and
    // return the two-way status (Accepted / Rejected / Pending Approval / Validation Failed /
    // Approved for Live Activation). Best effort; readiness visible through sync outbox status.
    try {
      await this.sync?.enqueueStrategy(strategyId, "RISK_GOVERNANCE_APPROVED", actor.actorId);
    } catch (error) {
      this.logger.warn(`Governance approval sync enqueue failed for ${strategyId}: ${(error as Error)?.message || error}`);
    }
    return this.getStrategyGovernance(strategyId);
  }

  async rejectStrategyGovernance(strategyId: string, actor: RoleContext, reason = '') {
    const allowed = ['admin', 'risk_approver', 'risk_admin', 'super_admin', 'approver'];
    if (!allowed.includes(actor.role.toLowerCase())) {
      throw new ForbiddenException('Only an authorized approver can reject strategy risk governance');
    }
    const strategy = await this.loadStrategyOrThrow(strategyId);
    const contract = normalizeRiskGovernanceContract(strategy.riskGovernance ?? null);
    if (!contract) throw new BadRequestException({ error: 'RISK_GOVERNANCE_MISSING', message: 'Strategy risk governance configuration is missing' });
    const rejected: RiskGovernanceContract = {
      ...contract,
      approvalStatus: 'REJECTED',
      approvedBy: null,
      approvedAt: null,
      lastUpdatedAt: new Date().toISOString(),
    };
    const fieldCheck = await this.buildEvaluationContext(strategy, rejected, {
      overrideOwnerUserId: rejected.ownerUserId,
      overrideClientId: rejected.clientId,
    });
    await this.db.strategy.update({
      where: { id: strategyId },
      data: {
        riskGovernance: rejected as any,
        riskGovernanceReport: fieldCheck.report as any,
        riskGovernanceValidatedAt: new Date(),
        riskGovernanceStatus: 'RISK_VALIDATION_FAILED',
        riskGovernanceApprovedBy: null,
        riskGovernanceApprovedAt: null,
        // Rejection changes the published payload; use a new immutable strategy version so Kuber Alpha re-validates it.
        version: this.bumpStrategyPatchVersion(strategy.version),
      },
    });
    await this.recordAudit([
      {
        strategyId,
        riskConfigId: rejected.riskConfigId,
        action: 'STRATEGY_GOVERNANCE_REJECTED',
        field: 'approvalStatus',
        previousValue: { approvalStatus: contract.approvalStatus } as any,
        newValue: { approvalStatus: 'REJECTED', reason } as any,
        actorId: actor.actorId,
        actorRole: actor.role,
        policyId: fieldCheck.master.document.policyId,
        policyVersion: fieldCheck.master.document.version,
        details: { reason } as any,
      },
    ]);
    await this.enqueueSyncSafe(strategyId, 'RISK_GOVERNANCE_REJECTED', actor.actorId);
    return this.getStrategyGovernance(strategyId);
  }

  async requestException(strategyId: string, body: Record<string, any>, actor: RoleContext) {
    const strategy = await this.loadStrategyOrThrow(strategyId);
    if (strategy.ownerId && strategy.ownerId !== actor.actorId && actor.role !== 'admin') {
      throw new ForbiddenException('You can only request an exception for your own strategy');
    }
    const contract = normalizeRiskGovernanceContract(strategy.riskGovernance ?? null);
    if (!contract) throw new BadRequestException({ error: 'RISK_GOVERNANCE_MISSING', message: 'Save the seven mandatory fields before requesting an exception ceiling' });
    const userPolicy = await this.resolveUserPolicy(contract.ownerUserId, contract.clientId);
    if (!userPolicy.canRequestExceptions) {
      throw new ForbiddenException('User/client policy does not permit exception requests');
    }
    const requestedRisk = finite(body?.requestedExceptionRiskPercent, 0);
    const requestedLoss = finite(body?.maxExceptionLossAmount, 0);
    if (!(requestedRisk > 0) && !(requestedLoss > 0)) {
      throw new BadRequestException({ error: 'EXCEPTION_LIMIT_REQUIRED', message: 'requestedExceptionRiskPercent or maxExceptionLossAmount must be positive' });
    }
    const next: RiskGovernanceContract = {
      ...contract,
      exceptionCeiling: {
        ...contract.exceptionCeiling,
        standardRiskPercent: contract.standardRiskPercent,
        requestedExceptionRiskPercent: requestedRisk || contract.standardRiskPercent,
        maxApprovedExceptionPercent: 0,
        maxExceptionLossAmount: requestedLoss || contract.maximumLoss,
        justification: str(body?.justification),
        requestedBy: actor.actorId,
        authorizedApprover: '',
        authorizedApproverRole: '',
        approvedAt: null,
        effectiveDate: str(body?.effectiveDate) || null,
        expiryDate: str(body?.expiryDate) || null,
        status: 'PENDING_APPROVAL',
      },
    };
    const result = await this.onStrategySaved(strategyId, next, actor, 'Exception ceiling requested', {
      allowExceptionTransition: true,
    });
    await this.enqueueSyncSafe(strategyId, 'RISK_GOVERNANCE_EXCEPTION_REQUESTED', actor.actorId);
    return result;
  }

  async decideException(strategyId: string, body: Record<string, any>, actor: RoleContext) {
    if (!AUTHORIZED_APPROVER_ROLES.includes(actor.role.toLowerCase() as any)) {
      throw new ForbiddenException('Role is not an authorized exception approver');
    }
    const strategy = await this.loadStrategyOrThrow(strategyId);
    const contract = normalizeRiskGovernanceContract(strategy.riskGovernance ?? null);
    if (!contract) throw new BadRequestException({ error: 'RISK_GOVERNANCE_MISSING', message: 'Strategy risk governance configuration is missing' });
    const exc = contract.exceptionCeiling;
    if (exc.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException({ error: 'EXCEPTION_NOT_PENDING', message: `Exception ceiling is ${exc.status}, not PENDING_APPROVAL` });
    }
    if (exc.requestedBy && exc.requestedBy === actor.actorId) {
      throw new ForbiddenException('Maker-checker violation: requester cannot decide their own exception request');
    }
    // Sprint 6: no admin owner self-approval exemption for exception decisions either.
    if (contract.ownerUserId && contract.ownerUserId === actor.actorId) {
      throw new ForbiddenException('Maker-checker violation: strategy owner cannot approve their own exception request');
    }
    const approve = body?.approve === true;
    const now = new Date().toISOString();
    const next: RiskGovernanceContract = {
      ...contract,
      exceptionCeiling: {
        ...exc,
        status: approve ? 'APPROVED' : 'REJECTED',
        maxApprovedExceptionPercent: approve
          ? finite(body?.maxApprovedExceptionPercent, exc.requestedExceptionRiskPercent || contract.standardRiskPercent)
          : 0,
        maxExceptionLossAmount: approve
          ? finite(body?.maxExceptionLossAmount, exc.maxExceptionLossAmount || contract.maximumLoss)
          : exc.maxExceptionLossAmount,
        authorizedApprover: approve ? actor.actorName || actor.actorId : '',
        authorizedApproverRole: approve ? actor.role : '',
        approvedAt: approve ? now : null,
      },
    };
    const result = await this.onStrategySaved(strategyId, next, actor, approve ? 'Exception ceiling approved' : 'Exception ceiling rejected', {
      allowExceptionTransition: true,
    });
    await this.recordAudit([
      {
        strategyId,
        riskConfigId: contract.riskConfigId,
        action: approve ? 'EXCEPTION_APPROVED' : 'EXCEPTION_REJECTED',
        field: 'exceptionCeiling',
        previousValue: exc as any,
        newValue: next.exceptionCeiling as any,
        actorId: actor.actorId,
        actorRole: actor.role,
        policyId: contract.policyReference.policyId,
        policyVersion: contract.policyReference.policyVersion,
        details: { comment: str(body?.comment) } as any,
      },
    ]);
    await this.enqueueSyncSafe(strategyId, 'RISK_GOVERNANCE_EXCEPTION_DECIDED', actor.actorId);
    return result;
  }

  async getStrategyGovernance(strategyId: string) {
    const strategy = await this.loadStrategyOrThrow(strategyId);
    const master = await this.getActiveMasterPolicy();
    const contract = normalizeRiskGovernanceContract(strategy.riskGovernance ?? null);
    const evaluation = await this.buildEvaluationContext(strategy, contract, {
      overrideOwnerUserId: contract?.ownerUserId || strategy.ownerId || '',
      overrideClientId: contract?.clientId || '',
    });
    const [history, policyVersions] = await Promise.all([
      this.db.riskGovernanceAudit
        .findMany({ where: { strategyId }, orderBy: { createdAt: 'desc' }, take: 100 })
        .catch(() => []),
      this.db.riskGovernancePolicy
        .findMany({
          where: { OR: [{ policyType: 'MASTER' }, { policyType: 'USER' }] },
          orderBy: [{ policyId: 'asc' }, { version: 'desc' }],
          take: 100,
        })
        .catch(() => []),
    ]);
    return {
      strategyId,
      strategyStatus: strategy.status,
      riskGovernanceStatus: strategy.riskGovernanceStatus,
      riskConfigId: strategy.riskConfigId,
      riskConfigVersion: strategy.riskConfigVersion,
      contract,
      report: evaluation.report,
      storedReport: strategy.riskGovernanceReport ?? null,
      approvedBy: strategy.riskGovernanceApprovedBy ?? contract?.approvedBy ?? null,
      approvedAt: strategy.riskGovernanceApprovedAt ?? contract?.approvedAt ?? null,
      validatedAt: strategy.riskGovernanceValidatedAt ?? null,
      applicablePolicy: {
        master: { ...master.document, policyHash: master.hash },
        user: evaluation.userPolicy,
      },
      kuberAlpha: {
        validation: strategy.kuberAlphaRiskValidation ?? null,
        validatedAt: strategy.kuberAlphaRiskValidatedAt ?? null,
      },
      history,
      policyVersions: policyVersions.map((p: any) => ({
        policyId: p.policyId,
        version: p.version,
        policyType: p.policyType,
        ownerUserId: p.ownerUserId,
        clientId: p.clientId,
        active: p.active,
        updatedBy: p.updatedBy,
        updatedAt: p.updatedAt,
        document: p.document,
      })),
    };
  }

  /** Throws when a strategy is not publishable as READY / ready for Kuber Alpha. */
  async assertPublishable(strategyId: string): Promise<void> {
    const strategy = await this.loadStrategyOrThrow(strategyId);
    const contract = normalizeRiskGovernanceContract(strategy.riskGovernance ?? null);
    const { report } = await this.buildEvaluationContext(strategy, contract, {
      overrideOwnerUserId: contract?.ownerUserId || strategy.ownerId || '',
      overrideClientId: contract?.clientId || '',
    });
    if (!contract || report.decision !== 'GO' || contract.approvalStatus !== 'APPROVED') {
      throw new BadRequestException({
        statusCode: 400,
        error: 'RISK_GOVERNANCE_NO_GO',
        message: 'Strategy cannot be marked READY FOR KUBER ALPHA: risk governance is incomplete, invalid or not approved',
        details: report.reasons.length ? report.reasons : ['Risk configuration has not been approved'],
        report,
      });
    }
    const master = await this.getActiveMasterPolicy();
    if (
      report.policyReference &&
      (report.policyReference.masterPolicyVersion !== master.document.version ||
        report.policyReference.policyVersion !== master.document.version)
    ) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'RISK_GOVERNANCE_NO_GO',
        message: 'Master Risk Policy changed after strategy publication; revalidate and reapprove before marking READY FOR KUBER ALPHA',
        details: report.reasons,
        report,
      });
    }
  }

  // ------------------------------------------------------------ two-way sync with Kuber Alpha

  async processKuberAlphaImportResult(strategyId: string, importBody: Record<string, any> | null | undefined) {
    const validation = importBody?.riskGovernance ?? importBody?.report ?? null;
    if (!validation || !this.db.strategy?.update) return;
    try {
      const strategy = await this.db.strategy.findUnique({ where: { id: strategyId } }).catch(() => null);
      if (!strategy) return;
      const now = new Date();
      const status = String(validation.status || validation.decision || '').toUpperCase();
      let governanceStatus = strategy.riskGovernanceStatus;
      let report = strategy.riskGovernanceReport;
      if (status === 'APPROVED_FOR_LIVE_ACTIVATION') governanceStatus = 'READY_FOR_KUBER_ALPHA';
      else if (
        governanceStatus === 'READY_FOR_KUBER_ALPHA' &&
        ['REJECTED', 'VALIDATION_FAILED', 'PENDING_APPROVAL', 'ACCEPTED'].includes(status)
      ) {
        // Kuber Alpha no longer reports live readiness: revoke READY_FOR_KUBER_ALPHA (Strategy Factory
        // approval is retained) so the two applications cannot silently show inconsistent statuses.
        governanceStatus = 'APPROVED';
      }
      if (validation.checks && Array.isArray(validation.checks)) {
        report = { ...(isObject(strategy.riskGovernanceReport) ? strategy.riskGovernanceReport : {}), kuberAlpha: validation };
      }
      await this.db.strategy.update({
        where: { id: strategyId },
        data: {
          kuberAlphaRiskValidation: validation as any,
          kuberAlphaRiskValidatedAt: now,
          ...(governanceStatus !== strategy.riskGovernanceStatus ? { riskGovernanceStatus: governanceStatus } : {}),
          ...(report ? { riskGovernanceReport: report as any } : {}),
        },
      });
      await this.recordAudit([
        {
          strategyId,
          riskConfigId: strategy.riskConfigId,
          action: 'KUBER_ALPHA_VALIDATION_RECEIVED',
          field: null,
          previousValue: (strategy.kuberAlphaRiskValidation ?? null) as any,
          newValue: validation as any,
          actorId: 'kuber-alpha',
          actorRole: 'service',
          details: { status: validation.status, decision: validation.decision, reasons: validation.reasons } as any,
        },
      ]);
    } catch (error) {
      this.logger.warn(`Storing Kuber Alpha risk validation failed for ${strategyId}: ${(error as Error)?.message || error}`);
    }
  }

  /**
   * Pulls Kuber Alpha's independent validation result for this strategy
   * (two-way status sync: SF pushes config → KA evaluates → SF receives result).
   */
  async refreshKuberAlphaStatus(strategyId: string) {
    const strategy = await this.loadStrategyOrThrow(strategyId);
    // Pull a newer Kuber Alpha Master Risk Policy first so local validation uses the same policy version.
    if (!process.env.VITEST) await this.syncMasterPolicyFromKuberAlpha('kuber-alpha-refresh').catch(() => undefined);
    const baseUrlRaw = process.env.KUBER_ALPHA_BASE_URL?.trim();
    if (!baseUrlRaw || !/^https?:\/\//i.test(baseUrlRaw)) {
      return { available: false, reason: 'KUBER_ALPHA_BASE_URL_NOT_CONFIGURED' };
    }
    const baseUrl = baseUrlRaw.replace(/\/+$/, '');
    const link = await this.db.strategyImportLink?.findUnique({ where: { strategyId } }).catch(() => null);
    const kaStrategyId = link?.kuberAlphaStrategyId || strategy.id;
    const path = `/api/v1/risk-governance/strategy-factory/${encodeURIComponent(String(kaStrategyId))}/evaluate`;
    const timeoutMs = 15000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    timer.unref?.();
    try {
      // Always refresh against the CURRENT Strategy Factory version (a material governance edit bumps
      // the strategy version); evaluating an older linked version would return stale governance status.
      const body = JSON.stringify({ version: strategy.version || link?.kuberAlphaVersion || '1.0.0' });
      let res: Response | null = null;
      const serviceHeaders = buildKuberAlphaServiceHeaders(process.env, 'POST', path, body);
      if (serviceHeaders) {
        res = await fetch(`${baseUrl}${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...serviceHeaders },
          body,
          signal: controller.signal,
        });
        // Fall back to the saved operator login when service HMAC is rejected (401) or the service
        // principal lacks permission for the endpoint (403).
        if (res.status === 401 || res.status === 403) res = null;
      }
      if (!res) {
        const username = process.env.KUBER_ALPHA_USERNAME?.trim();
        const password = process.env.KUBER_ALPHA_PASSWORD?.trim();
        if (!username || !password) return { available: false, reason: 'KUBER_ALPHA_AUTH_NOT_CONFIGURED' };
        const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ Username: username, Password: password }),
          signal: controller.signal,
        });
        const loginText = await loginRes.text();
        let loginBody: any = null;
        try { loginBody = loginText ? JSON.parse(loginText) : null; } catch { loginBody = null; }
        const token = loginBody?.token || loginBody?.Token;
        if (!loginRes.ok || !token) return { available: false, reason: `KUBER_ALPHA_LOGIN_HTTP_${loginRes.status}` };
        res = await fetch(`${baseUrl}${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body,
          signal: controller.signal,
        });
      }
      const text = await res.text();
      let payload: any = null;
      try { payload = text ? JSON.parse(text) : null; } catch { payload = null; }
      if (!res.ok) {
        return { available: false, reason: `KUBER_ALPHA_HTTP_${res.status}`, detail: payload?.message || payload?.error?.message || null };
      }
      const validation = payload?.report ?? payload?.riskGovernance ?? payload ?? null;
      await this.processKuberAlphaImportResult(strategyId, { riskGovernance: validation });
      return { available: true, riskGovernance: validation };
    } catch (error) {
      return { available: false, reason: 'KUBER_ALPHA_UNREACHABLE', detail: (error as Error)?.message || String(error) };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Used by tests and internal callers to evaluate an in-memory contract without persistence. */
  async evaluateContractForStrategy(strategyId: string, rawContract: unknown, requireApproval = true) {
    const strategy = await this.loadStrategyOrThrow(strategyId);
    const contract = normalizeRiskGovernanceContract(rawContract);
    const { report } = await this.buildEvaluationContext(strategy, contract, {
      overrideOwnerUserId: contract?.ownerUserId || strategy.ownerId || '',
      overrideClientId: contract?.clientId || '',
    });
    return { ...report, fieldChecksPassed: report.fieldChecksPassed };
  }

  /** Evaluates a saved strategy without contact with Kuber Alpha; used by readiness/status API. */
  async evaluateSavedStrategy(strategyId: string, requireApproval = true) {
    const strategy = await this.loadStrategyOrThrow(strategyId);
    const contract = normalizeRiskGovernanceContract(strategy.riskGovernance ?? null);
    const { report } = await this.buildEvaluationContext(strategy, contract, {
      overrideOwnerUserId: contract?.ownerUserId || strategy.ownerId || '',
      overrideClientId: contract?.clientId || '',
    });
    return report;
  }

  /** Increments the patch component of the immutable strategy version (e.g. 1.0.0 → 1.0.1). */
  private bumpStrategyPatchVersion(raw: unknown): string {
    const text = String(raw || '1.0.0').trim();
    const m = text.match(/^(\d+)\.(\d+)\.(\d+)$/);
    if (!m) return `${text}.1`;
    return `${m[1]}.${m[2]}.${Number(m[3]) + 1}`;
  }

  fieldLabels(): Record<string, string> {
    return {
      OWNER_USER_ID_CLIENT_ID: 'Owner User ID / Client ID',
      STANDARD_RISK_PERCENT: 'Standard Risk %',
      MAXIMUM_LOSS: 'Maximum Loss',
      AGGREGATE_RISK: 'Aggregate Risk',
      MAXIMUM_CAPITAL: 'Maximum Capital',
      MAXIMUM_STRATEGIES: 'Maximum Strategies',
      EXCEPTION_CEILING: 'Exception Ceiling',
    };
  }
}
