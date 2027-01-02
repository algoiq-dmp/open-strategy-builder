import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import { PrismaService } from '../../common/prisma.service';
import { TtlCache, envPositiveInt } from '../../common/ttl-cache';
import { acquireJobLease, releaseJobLease } from '../../common/job-lease';
import {
  buildTestingAlertPayload,
  sendTestingAlertWebhook,
  testingAlertWebhookUrl,
  type TestingAlertKind,
} from '../../common/testing-alerts';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service';
import { probeKuberAlphaVegaBoundary } from './ka-vega-boundary-probe';
import { evaluateNseTradingHoliday } from './trading-holidays';
import { LakshmiLiveService } from '../market-data/lakshmi-live.service';
import { RouteACanonicalPushService } from '../route-a/route-a-canonical-push.service';
import { loadRouteAConfig } from '../route-a/route-a.config';
import {
  DEFAULT_MARKET_CLOCK_MS,
  TESTING_RUNNER_VERSION,
  calculateStrategyOrderQuantity,
  computeStrategyTestingHash,
  determineAffectedModules,
  evaluateReleaseEligibility,
  isStrategyRegressionField,
  runStrategyTestSuite,
} from './testing-engine';
import {
  computeSafetyCalibration,
  deriveDefaultSafetyConfig,
  normalizeSafetyConfig,
  validateSafetyConfig,
} from './safety-config';
import { StrategySafetyEngine } from './safety-engine';
import { evaluateBuilderReadiness } from './builder-readiness';
import {
  evaluateDailyChecklist,
  isDailyCheckBlockingApproval,
  morningCheckWindowState,
  shouldRetryFailedDailyCheck,
  strategyCheckDateIst,
} from './daily-checklist';
import { buildMarkdownReport, buildPdfReport, buildTestCasesJson } from './report-generator';
import { captureReportScreenshots } from './report-screenshots';
import type {
  DailyCheckProbes,
  ReleaseStatus,
  ReportFacts,
  SafetyConfigData,
  SafetySuiteResult,
  TestScope,
  TestTrigger,
  TestingModule,
} from './strategy-testing.types';

const OPEN_BUG_STATUSES = ['OPEN', 'IN_PROGRESS', 'IN_REVIEW'];
type StrategyTestingOverview = {
  generatedAt: string;
  totals: Record<string, number>;
  strategies: any[];
  failedStrategies: any[];
  loopDetection: any[];
  bugs: any[];
  recentReports: any[];
  approvals: any[];
  masterControl: Record<string, any>;
  builderReadinessSummary?: {
    average: number;
    min: number;
    max: number;
    byBand: Record<string, number>;
    kavachAverage: number;
    adjustmentAverage: number;
    runtimeEvidenceUnavailable: number;
    runtimeEvidenceNote: string;
  };
};
function reportRoot(): string {
  return process.env.STRATEGY_TEST_REPORTS_DIR || path.join(process.cwd(), 'storage', 'strategy-testing');
}

function strategyFolder(strategy: { id: string }): string {
  return `STR-${String(strategy.id).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase()}`;
}

function toSafetyConfigData(row: any, strategyId: string): SafetyConfigData {
  return {
    strategyId,
    maxOpenPositions: Number(row.maxOpenPositions),
    maxEntries: Number(row.maxEntries),
    maxOrdersPerDay: Number(row.maxOrdersPerDay),
    maxQuantity: Number(row.maxQuantity),
    maxLossAmount: Number(row.maxLossAmount),
    maxRetries: Number(row.maxRetries),
    cooldownSeconds: Number(row.cooldownSeconds),
    entryWindowStart: row.entryWindowStart,
    entryWindowEnd: row.entryWindowEnd,
    exitDeadline: row.exitDeadline,
    reentryRule: (row.reentryRule ?? null) as Record<string, unknown> | null,
    duplicateProtection: Boolean(row.duplicateProtection),
    maxDataAgeSeconds: Number(row.maxDataAgeSeconds),
    maxOrderFrequencyPerMinute: Number(row.maxOrderFrequencyPerMinute),
    circuitBreakerThreshold: Number(row.circuitBreakerThreshold),
    emergencyStopped: Boolean(row.emergencyStopped),
    emergencyReason: row.emergencyReason ?? null,
    emergencyBy: row.emergencyBy ?? null,
    emergencyAt: row.emergencyAt ?? null,
    updatedBy: row.updatedBy ?? null,
    updatedAt: row.updatedAt ?? null,
  };
}

export interface ActorInfo {
  userId?: string | null;
  email?: string | null;
  role?: string | null;
  name?: string | null;
}

@Injectable()
export class StrategyTestingService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StrategyTestingService.name);
  private morningTimer: NodeJS.Timeout | null = null;
  private morningRunning = false;
  private readonly activeTestRuns = new Set<string>();
  private readonly overviewCache = new TtlCache<StrategyTestingOverview>(envPositiveInt('STRATEGY_TESTING_OVERVIEW_CACHE_TTL_MS', 5000), 20);

  public invalidateOverviewCache(): void {
    this.overviewCache.clear();
  }

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly marketData?: LakshmiLiveService,
    @Optional() private readonly integrationSettings?: IntegrationSettingsService,
    @Optional() private readonly routeACanonicalPush?: RouteACanonicalPushService,
  ) {}

  onModuleInit(): void {
    if (process.env.STRATEGY_TESTING_AUTO_MORNING_CHECK === 'false') return;
    if (process.env.NODE_ENV === 'test' || process.env.VITEST) return;
    const intervalMs = Math.max(60_000, Number(process.env.STRATEGY_TESTING_MORNING_CHECK_INTERVAL_MS || 15 * 60_000));
    this.morningTimer = setInterval(() => {
      void this.runAutomaticMorningChecks().catch((err) => this.logger.warn(`Automatic morning check failed: ${err?.message ?? err}`));
    }, intervalMs);
    this.morningTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.morningTimer) clearInterval(this.morningTimer);
    this.morningTimer = null;
  }

  private async audit(strategyId: string, action: string, userId?: string | null, newValue?: unknown, field = 'strategy-testing') {
    this.overviewCache.clear();
    try {
      await this.prisma.auditLog.create({
        data: {
          strategyId,
          action: `strategy-testing.${action}`,
          field,
          newValue: newValue === undefined ? null : JSON.stringify(newValue).slice(0, 8000),
          userId: userId || null,
        },
      });
    } catch {
      try {
        await this.prisma.auditLog.create({
          data: { strategyId: null, action: `strategy-testing.${action}`, field, newValue: newValue === undefined ? null : JSON.stringify(newValue).slice(0, 8000), userId: null },
        });
      } catch {
        // Audit failure must not break the test pipeline.
      }
    }
  }

  private async loadStrategy(strategyId: string) {
    const strategy = await this.prisma.strategy.findUnique({
      where: { id: strategyId },
      include: { legs: { orderBy: { legNumber: 'asc' } } },
    });
    if (!strategy) throw new NotFoundException(`Strategy ${strategyId} not found`);
    return strategy;
  }

  async getSafetyConfig(strategyId: string, userId?: string | null) {
    await this.loadStrategy(strategyId);
    const existing = await this.prisma.strategyTestingSafetyConfig.findUnique({ where: { strategyId } });
    if (existing) return toSafetyConfigData(existing, strategyId);
    const strategy = await this.loadStrategy(strategyId);
    const derived = deriveDefaultSafetyConfig(strategy as any, strategy.legs as any[], strategyId);
    try {
      const created = await this.prisma.strategyTestingSafetyConfig.create({
        data: {
          strategyId,
          maxOpenPositions: derived.maxOpenPositions,
          maxEntries: derived.maxEntries,
          maxOrdersPerDay: derived.maxOrdersPerDay,
          maxQuantity: derived.maxQuantity,
          maxLossAmount: derived.maxLossAmount,
          maxRetries: derived.maxRetries,
          cooldownSeconds: derived.cooldownSeconds,
          entryWindowStart: derived.entryWindowStart,
          entryWindowEnd: derived.entryWindowEnd,
          exitDeadline: derived.exitDeadline,
          reentryRule: derived.reentryRule as any,
          duplicateProtection: derived.duplicateProtection,
          maxDataAgeSeconds: derived.maxDataAgeSeconds,
          maxOrderFrequencyPerMinute: derived.maxOrderFrequencyPerMinute,
          circuitBreakerThreshold: derived.circuitBreakerThreshold,
          updatedBy: userId ?? 'SYSTEM',
        },
      });
      await this.audit(strategyId, 'safety_config_created', userId, derived);
      return toSafetyConfigData(created, strategyId);
    } catch {
      const raced = await this.prisma.strategyTestingSafetyConfig.findUnique({ where: { strategyId } });
      if (raced) return toSafetyConfigData(raced, strategyId);
      throw new Error('Unable to create safety configuration');
    }
  }

  async updateSafetyConfig(strategyId: string, raw: Partial<SafetyConfigData>, actor?: ActorInfo) {
    const current = await this.getSafetyConfig(strategyId, actor?.userId);
    const normalized = normalizeSafetyConfig(raw, current, strategyId);
    const errors = validateSafetyConfig(normalized);
    if (errors.length > 0) throw new BadRequestException({ statusCode: 400, error: 'INVALID_SAFETY_CONFIG', message: 'Safety configuration is invalid', details: errors });
    const row = await this.prisma.strategyTestingSafetyConfig.upsert({
      where: { strategyId },
      create: {
        strategyId,
        maxOpenPositions: normalized.maxOpenPositions,
        maxEntries: normalized.maxEntries,
        maxOrdersPerDay: normalized.maxOrdersPerDay,
        maxQuantity: normalized.maxQuantity,
        maxLossAmount: normalized.maxLossAmount,
        maxRetries: normalized.maxRetries,
        cooldownSeconds: normalized.cooldownSeconds,
        entryWindowStart: normalized.entryWindowStart,
        entryWindowEnd: normalized.entryWindowEnd,
        exitDeadline: normalized.exitDeadline,
        reentryRule: normalized.reentryRule as any,
        duplicateProtection: normalized.duplicateProtection,
        maxDataAgeSeconds: normalized.maxDataAgeSeconds,
        maxOrderFrequencyPerMinute: normalized.maxOrderFrequencyPerMinute,
        circuitBreakerThreshold: normalized.circuitBreakerThreshold,
        emergencyStopped: Boolean(normalized.emergencyStopped),
        updatedBy: actor?.userId ?? null,
      },
      update: {
        maxOpenPositions: normalized.maxOpenPositions,
        maxEntries: normalized.maxEntries,
        maxOrdersPerDay: normalized.maxOrdersPerDay,
        maxQuantity: normalized.maxQuantity,
        maxLossAmount: normalized.maxLossAmount,
        maxRetries: normalized.maxRetries,
        cooldownSeconds: normalized.cooldownSeconds,
        entryWindowStart: normalized.entryWindowStart,
        entryWindowEnd: normalized.entryWindowEnd,
        exitDeadline: normalized.exitDeadline,
        reentryRule: normalized.reentryRule as any,
        duplicateProtection: normalized.duplicateProtection,
        maxDataAgeSeconds: normalized.maxDataAgeSeconds,
        maxOrderFrequencyPerMinute: normalized.maxOrderFrequencyPerMinute,
        circuitBreakerThreshold: normalized.circuitBreakerThreshold,
        emergencyStopped: Boolean(normalized.emergencyStopped),
        updatedBy: actor?.userId ?? null,
      },
    });
    await this.audit(strategyId, 'safety_config_updated', actor?.userId, normalized);
    const saved = toSafetyConfigData(row, strategyId);
    // Individual safety change is a critical safety component change → affected safety suite automatically.
    if (process.env.STRATEGY_TESTING_AUTO_REGRESSION !== 'false') {
      const run = await this.runStrategyTests(strategyId, {
        scope: 'AFFECTED',
        trigger: 'CHANGE_REGRESSION',
        affectedModules: determineAffectedModules(['safetyConfig']),
        userId: actor?.userId ?? undefined,
      });
      return { safetyConfig: saved, regressionRun: run.summary };
    }
    return { safetyConfig: saved };
  }

  /** Persist an operator alert row + optionally page via webhook (R-02). */
  private async recordTestingAlert(input: {
    kind: TestingAlertKind;
    severity: 'CRITICAL' | 'HIGH';
    strategyId: string;
    strategyName?: string | null;
    message: string;
    metric?: number | null;
    details?: Record<string, unknown> | null;
  }) {
    const payload = buildTestingAlertPayload(input);
    let alertEventId: string | null = null;
    try {
      const row = await this.prisma.alertEvent.create({
        data: {
          ruleId: null,
          ruleName: `Strategy Testing — ${input.kind}`,
          message: input.message.slice(0, 4000),
          severity: input.severity,
          metric: typeof input.metric === 'number' && Number.isFinite(input.metric) ? input.metric : null,
        },
        select: { id: true },
      });
      alertEventId = row.id;
    } catch (err: any) {
      this.logger.warn(`Testing alert persistence failed: ${err?.message ?? err}`);
    }
    const webhookUrl = testingAlertWebhookUrl();
    const delivery = await sendTestingAlertWebhook(webhookUrl, payload);
    if (delivery.attempted && !delivery.delivered) {
      this.logger.warn(`Testing alert webhook delivery failed for ${input.kind} (${input.strategyId}): ${delivery.error ?? 'unknown'}`);
    }
    await this.audit(input.strategyId, 'testing_alert_emitted', null, {
      kind: input.kind,
      severity: input.severity,
      alertEventId,
      webhookAttempted: delivery.attempted,
      webhookDelivered: delivery.delivered,
      webhookStatus: delivery.status ?? null,
      webhookError: delivery.error ?? null,
    });
    return { alertEventId, delivery };
  }

  async runStrategyTests(
    strategyId: string,
    opts?: {
      scope?: TestScope;
      trigger?: TestTrigger;
      affectedModules?: TestingModule[];
      mode?: 'ALL' | 'AFFECTED';
      userId?: string | null;
      actorEmail?: string | null;
      overrides?: Partial<SafetyConfigData>;
    },
  ) {
    if (this.activeTestRuns.has(strategyId)) {
      throw new ConflictException({
        statusCode: 409,
        error: 'TEST_RUN_IN_PROGRESS',
        message: 'A test run is already in progress for this strategy; wait for it to finish before starting another run.',
      });
    }

    // Cross-replica safety: acquire a DB lease per strategy so two API replicas
    // cannot run the same test suite concurrently. In-process lock remains the
    // fast path; a missing lease table (unit mocks) keeps the in-process lock.
    const leaseJob = `strategy-testing-run:${strategyId}`;
    const leaseOwner = randomUUID();
    const leaseTtlRaw = Number(process.env.STRATEGY_TESTING_RUN_LEASE_MS ?? 30 * 60_000);
    const leaseTtlMs = Number.isFinite(leaseTtlRaw)
      ? Math.min(4 * 60 * 60_000, Math.max(10_000, Math.floor(leaseTtlRaw)))
      : 30 * 60_000;
    const dbLeaseAvailable = Boolean((this.prisma as any)?.backgroundJobLease?.findUnique);
    let leaseHeld = false;
    if (dbLeaseAvailable) {
      leaseHeld = await acquireJobLease(this.prisma as any, leaseJob, leaseOwner, leaseTtlMs);
      if (!leaseHeld) {
        throw new ConflictException({
          statusCode: 409,
          error: 'TEST_RUN_IN_PROGRESS',
          message: 'A test run is already in progress for this strategy on another worker; wait for it to finish before starting another run.',
        });
      }
    }

    this.activeTestRuns.add(strategyId);
    try {
      return await this.runStrategyTestsInternal(strategyId, opts);
    } finally {
      this.activeTestRuns.delete(strategyId);
      if (leaseHeld) {
        await releaseJobLease(this.prisma as any, leaseJob, leaseOwner);
      }
    }
  }

  private async runStrategyTestsInternal(
    strategyId: string,
    opts?: {
      scope?: TestScope;
      trigger?: TestTrigger;
      affectedModules?: TestingModule[];
      mode?: 'ALL' | 'AFFECTED';
      userId?: string | null;
      actorEmail?: string | null;
      overrides?: Partial<SafetyConfigData>;
    },
  ) {
    const strategy = await this.loadStrategy(strategyId);
    const safety = { ...(await this.getSafetyConfig(strategyId, opts?.userId)), ...(opts?.overrides ?? {}) };
    const siblings = await this.prisma.strategy.findMany({ where: { id: { not: strategyId } }, select: { name: true } });
    const siblingNames = siblings.map((s) => s.name);
    const latestRun = await this.prisma.strategyTestingRun.findFirst({ where: { strategyId }, orderBy: { startedAt: 'desc' } });
    const configHash = computeStrategyTestingHash(strategy as any, strategy.legs as any[], safety);
    const scope: TestScope = opts?.scope ?? (opts?.mode === 'AFFECTED' ? 'AFFECTED' : 'ALL');
    const trigger: TestTrigger = opts?.trigger ?? (scope === 'ALL' ? 'INITIAL' : 'CHANGE_REGRESSION');
    const affectedModules = opts?.affectedModules ?? (scope === 'AFFECTED' ? determineAffectedModules([]) : undefined);
    const started = new Date();

    const suite = runStrategyTestSuite({
      strategy: strategy as any,
      legs: strategy.legs as any[],
      safety,
      siblingNames,
      scope,
      affectedModules,
      previousConfigHash: latestRun?.configHash ?? null,
      now: started,
      environment: {
        strategyName: strategy.name,
        strategyVersion: strategy.version,
        runnerVersion: TESTING_RUNNER_VERSION,
        trigger,
        scope,
        marketClock: '10:00 IST deterministic',
        brokerProbeMode: 'CONTROLLED_SIMULATION',
        nodeVersion: process.version,
        developer: 'AI Developer',
      },
    });

    const createdRun = await this.prisma.strategyTestingRun.create({
      data: {
        strategyId,
        strategyVersion: strategy.version,
        configHash,
        trigger,
        scope,
        status: 'COMPLETED',
        releaseStatus: 'TESTING',
        totalTests: suite.counts.total,
        passedTests: suite.counts.passed,
        failedTests: suite.counts.failed,
        pendingTests: suite.counts.pending,
        criticalFailures: suite.criticalFailures,
        highFailures: suite.highFailures,
        rawHealthScore: suite.health.rawScore,
        healthScore: suite.health.healthScore,
        criticalSafetyOverride: suite.health.criticalOverride,
        moduleSummary: suite.moduleSummary as any,
        safetyResult: suite.safetyResult as any,
        metrics: suite.metrics as any,
        environment: suite.environment as any,
        startedAt: started,
        completedAt: new Date(suite.completedAt),
        triggeredBy: opts?.userId ?? opts?.actorEmail ?? 'SYSTEM',
        runnerVersion: TESTING_RUNNER_VERSION,
      },
    });

    const caseRows = suite.testCases.map((c) => ({
      runId: createdRun.id,
      strategyId,
      testCaseId: c.testCaseId,
      module: c.module,
      title: c.title,
      scenario: c.scenario,
      severity: c.severity,
      status: c.status,
      initialState: c.initialState as any,
      inputData: c.inputData as any,
      expectedBehavior: c.expectedBehavior,
      actualBehavior: c.actualBehavior,
      errorDetails: c.errorDetails,
      executionLog: c.executionLog as any,
      developer: c.developer,
      testedAt: new Date(c.testedAt),
    }));
    if (caseRows.length > 0) await this.prisma.strategyTestCase.createMany({ data: caseRows });

    // Auto-document failed critical/high cases in Bug Register (deduplicated per strategy/testCase OPEN).
    for (const c of suite.testCases.filter((x) => x.status === 'FAIL' && (x.severity === 'CRITICAL' || x.severity === 'HIGH'))) {
      const existingBug = await this.prisma.strategyTestingBug.findFirst({
        where: { strategyId, testCaseId: c.testCaseId, status: { in: OPEN_BUG_STATUSES } },
      });
      if (!existingBug) {
        await this.prisma.strategyTestingBug.create({
          data: {
            strategyId,
            testCaseId: c.testCaseId,
            title: `[${c.testCaseId}] ${c.title}`,
            description: c.errorDetails ?? c.actualBehavior,
            severity: c.severity,
            status: 'OPEN',
            foundInRunId: createdRun.id,
            createdBy: 'AI Developer',
          },
        });
      }
    }

    // Ensure the release approval row for this strategy config hash.
    let approval = await this.prisma.strategyReleaseApproval.findFirst({
      where: { strategyId, configHash },
      orderBy: { createdAt: 'desc' },
    });
    if (!approval) {
      approval = await this.prisma.strategyReleaseApproval.create({
        data: {
          strategyId,
          strategyVersion: strategy.version,
          configHash,
          runId: createdRun.id,
          releaseStatus: 'TESTING',
        },
      });
    } else if (approval.runId !== createdRun.id) {
      approval = await this.prisma.strategyReleaseApproval.update({ where: { id: approval.id }, data: { runId: createdRun.id } });
    }

    // Mandatory permanent reports (PDF + MD + Test_Cases.json + logs).
    const reports = await this.generateReportsInternal(strategy as any, createdRun, suite.testCases, approval, suite, safety);

    // Release status calculation.
    const [openCriticalBugs, openHighBugs, latestDaily] = await Promise.all([
      this.prisma.strategyTestingBug.count({ where: { strategyId, status: { in: OPEN_BUG_STATUSES }, severity: 'CRITICAL' } }),
      this.prisma.strategyTestingBug.count({ where: { strategyId, status: { in: OPEN_BUG_STATUSES }, severity: 'HIGH' } }),
      this.prisma.strategyDailyHealthCheck.findFirst({ where: { strategyId, checkDate: strategyCheckDateIst() }, orderBy: { createdAt: 'desc' } }),
    ]);
    const reportsGenerated = { pdf: reports.some((r) => r.format === 'PDF'), md: reports.some((r) => r.format === 'MD') };
    const eligibility = evaluateReleaseEligibility({
      run: {
        counts: suite.counts,
        criticalFailures: suite.criticalFailures,
        highFailures: suite.highFailures,
        healthScore: suite.health.healthScore,
        criticalSafetyOverride: suite.health.criticalOverride,
        safetyResult: suite.safetyResult,
        scope,
      },
      approval: {
        ...approval,
        developerSignoffBy: approval.developerSignoffBy,
        qaApprovedBy: approval.qaApprovedBy,
        paperTradingVerifiedAt: approval.paperTradingVerifiedAt,
        paperTradingVerifiedBy: approval.paperTradingVerifiedBy,
        releaseApprovedBy: approval.releaseApprovedBy,
      },
      openCriticalBugs,
      openHighBugs,
      reportsGenerated,
      dailyCheckPassed: latestDaily?.status === 'PASSED',
      dailyCheckFailed: isDailyCheckBlockingApproval(latestDaily),
    });
    const releaseStatus = eligibility.status;
    await this.prisma.strategyTestingRun.update({ where: { id: createdRun.id }, data: { releaseStatus } });
    approval = await this.prisma.strategyReleaseApproval.update({ where: { id: approval.id }, data: { releaseStatus } });
    await this.audit(strategyId, 'test_run_completed', opts?.userId, {
      runId: createdRun.id, trigger, scope, total: suite.counts.total, passed: suite.counts.passed,
      failed: suite.counts.failed, criticalFailures: suite.criticalFailures, healthScore: suite.health.healthScore,
      releaseStatus, blockers: eligibility.blockers,
    });

    // R-02: persist + page on failed test outcomes / critical safety override.
    if (suite.counts.failed > 0 || suite.criticalFailures > 0 || suite.health.criticalOverride) {
      const critical = suite.criticalFailures > 0 || suite.health.criticalOverride;
      await this.recordTestingAlert({
        kind: 'TEST_RUN_FAILED',
        severity: critical ? 'CRITICAL' : 'HIGH',
        strategyId,
        strategyName: strategy.name,
        message: `${strategy.name}: test run ${createdRun.id} failed — ${suite.counts.failed} failed test(s), ${suite.criticalFailures} critical failure(s), health ${suite.health.healthScore}/100, release ${releaseStatus}.`,
        metric: suite.counts.failed,
        details: {
          runId: createdRun.id,
          trigger,
          scope,
          totalTests: suite.counts.total,
          passedTests: suite.counts.passed,
          failedTests: suite.counts.failed,
          criticalFailures: suite.criticalFailures,
          healthScore: suite.health.healthScore,
          releaseStatus,
          blockers: eligibility.blockers,
        },
      }).catch((err) => this.logger.warn(`Testing alert failed: ${err?.message ?? err}`));
    }

    return {
      run: { ...createdRun, releaseStatus, blockedReasons: eligibility.blockers },
      summary: {
        runId: createdRun.id,
        strategyId,
        trigger,
        scope,
        releaseStatus,
        totalTests: suite.counts.total,
        passedTests: suite.counts.passed,
        failedTests: suite.counts.failed,
        pendingTests: suite.counts.pending,
        criticalFailures: suite.criticalFailures,
        highFailures: suite.highFailures,
        healthScore: suite.health.healthScore,
        rawHealthScore: suite.health.rawScore,
        criticalOverride: suite.health.criticalOverride,
        blockers: eligibility.blockers,
        reports: reports.map((r) => ({ id: r.id, format: r.format, version: r.version, fileName: r.fileName })),
      },
      testCases: suite.testCases,
      health: suite.health,
      safetyResult: suite.safetyResult,
      moduleSummary: suite.moduleSummary,
      metrics: suite.metrics,
    };
  }

  private async writeFileNoOverwrite(dir: string, fileName: string, content: string | Buffer): Promise<{ fileName: string; path: string }> {
    await fs.mkdir(dir, { recursive: true });
    let target = path.join(dir, fileName);
    if (await this.exists(target)) {
      const ext = path.extname(fileName);
      const base = path.basename(fileName, ext);
      let counter = 2;
      while (await this.exists(target)) {
        target = path.join(dir, `${base}_v${counter}${ext}`);
        counter += 1;
      }
    }
    await fs.writeFile(target, content);
    return { fileName: path.basename(target), path: target };
  }

  private async exists(filePath: string): Promise<boolean> {
    try { await fs.access(filePath); return true; } catch { return false; }
  }

  private async generateReportsInternal(
    strategy: any,
    run: any,
    testCases: any[],
    approval: any,
    suite: any,
    safety: SafetyConfigData,
    options?: { reuseScreenshots?: boolean },
  ) {
    const folder = strategyFolder(strategy);
    const baseDir = path.join(reportRoot(), folder);
    const firstDir = path.join(baseDir, 'Testing', 'First_Time_Testing');
    const regressionDir = path.join(baseDir, 'Testing', 'Regression_Testing');
    // Regression / partial-scope runs are stored in Regression_Testing; only the full
    // ALL suite produces the First_Time_Testing report set (no partial report pollution).
    const isRegressionReport = run.scope !== 'ALL' || ['CHANGE_REGRESSION', 'BUG_FIX_REGRESSION'].includes(String(run.trigger));
    const reportDir = isRegressionReport ? regressionDir : firstDir;
    const dirs = [
      firstDir,
      path.join(firstDir, 'Test_Execution_Logs'),
      path.join(firstDir, 'Screenshots'),
      path.join(regressionDir, 'Test_Execution_Logs'),
      path.join(regressionDir, 'Screenshots'),
      path.join(baseDir, 'Testing', 'Daily_Testing'),
      path.join(baseDir, 'Testing', 'Scenario_Testing'),
      path.join(baseDir, 'Testing', 'Bug_Reports'),
      path.join(baseDir, 'Version_History'),
    ];
    for (const d of dirs) await fs.mkdir(d, { recursive: true });

    const existingReports = await this.prisma.strategyTestReport.findMany({ where: { strategyId: strategy.id } });
    const sameFolderReports = existingReports.filter((r) => {
      try {
        return path.resolve(path.dirname(r.path)).toLowerCase() === path.resolve(reportDir).toLowerCase();
      } catch {
        return false;
      }
    });
    const nextVersion = sameFolderReports.reduce((max, r) => Math.max(max, Number(r.version) || 0), 0) + 1;
    const bugs = await this.prisma.strategyTestingBug.findMany({ where: { strategyId: strategy.id }, orderBy: { createdAt: 'desc' } });
    const latestDaily = await this.prisma.strategyDailyHealthCheck.findFirst({ where: { strategyId: strategy.id }, orderBy: { createdAt: 'desc' } });
    const priorRuns = await this.prisma.strategyTestingRun.findMany({ where: { strategyId: strategy.id }, orderBy: { startedAt: 'desc' }, take: 20 });
    const versionHistory = [
      { version: nextVersion, generatedAt: new Date().toISOString(), runId: run.id, releaseStatus: run.releaseStatus, healthScore: run.healthScore },
      ...existingReports.map((r) => ({ version: r.version, generatedAt: r.generatedAt.toISOString(), runId: r.runId, releaseStatus: run.releaseStatus, healthScore: run.healthScore })),
    ];
    const generatedAt = new Date().toISOString();
    const reportVersion = `v${nextVersion}`;
    // Capture real browser screenshots into the report repository (fail-soft:
    // manifests/README record SKIPPED or FAILED honestly when unavailable).
    // Approval-signature report regeneration reuses the existing verified screenshot
    // manifest from the same run instead of relaunching the browser for every
    // signature (keeps the immutable evidence and avoids multi-minute approval delays).
    let screenshots: any = null;
    if (options?.reuseScreenshots) {
      try {
        screenshots = JSON.parse(await fs.readFile(path.join(reportDir, 'Screenshots', 'screenshots.json'), 'utf8'));
      } catch {
        screenshots = null;
      }
    } else {
      screenshots = await captureReportScreenshots({
        screenshotsDir: path.join(reportDir, 'Screenshots'),
        strategyId: strategy.id,
        strategyName: strategy.name,
        reportVersion,
      }).catch((err: any) => {
        this.logger.warn(`Report screenshot capture failed softly: ${err?.message ?? err}`);
        return null;
      });
    }
    const facts: ReportFacts = {
      strategy,
      legs: strategy.legs ?? [],
      safety,
      run: { ...run, configHash: run.configHash },
      testCases,
      safetyResult: suite.safetyResult as SafetySuiteResult,
      health: suite.health,
      metrics: suite.metrics,
      bugs,
      approval: approval
        ? { ...approval, releaseStatus: approval.releaseStatus }
        : null,
      dailyCheck: latestDaily,
      environment: { ...(suite.environment ?? {}), runsRecorded: priorRuns.length },
      generatedAt,
      reportVersion,
      versionHistory,
      screenshots,
    };
    const markdown = buildMarkdownReport(facts);
    const pdf = buildPdfReport(facts);
    const testCasesJson = buildTestCasesJson(facts);

    const mdFile = await this.writeFileNoOverwrite(reportDir, nextVersion === 1 ? 'Strategy_Test_Report.md' : `Strategy_Test_Report_v${nextVersion}.md`, markdown);
    const pdfFile = await this.writeFileNoOverwrite(reportDir, nextVersion === 1 ? 'Strategy_Test_Report.pdf' : `Strategy_Test_Report_v${nextVersion}.pdf`, pdf);
    await this.writeFileNoOverwrite(reportDir, nextVersion === 1 ? 'Test_Cases.json' : `Test_Cases_v${nextVersion}.json`, testCasesJson);
    const logText = testCases
      .map((c) => `${c.testedAt instanceof Date ? c.testedAt.toISOString() : String(c.testedAt)} [${c.status}] ${c.testCaseId} (${c.module}/${c.severity}) ${c.title} :: ${c.actualBehavior}${c.errorDetails ? ` :: ERROR ${c.errorDetails}` : ''}`)
      .join('\n');
    await this.writeFileNoOverwrite(path.join(reportDir, 'Test_Execution_Logs'), nextVersion === 1 ? `run-${run.id}.log` : `run-${run.id}_v${nextVersion}.log`, logText || 'no test cases');
    const category = isRegressionReport ? 'regression' : 'first-time';
    await this.writeFileNoOverwrite(path.join(baseDir, 'Version_History'), `report-${category}-v${nextVersion}.json`, JSON.stringify({ category, reportVersion, generatedAt, runId: run.id, trigger: run.trigger, scope: run.scope, configHash: run.configHash, healthScore: suite.health.healthScore, releaseStatus: run.releaseStatus }, null, 2));
    // Keep copies of bug reports in their folder (audit trail).
    if (bugs.length > 0) {
      await this.writeFileNoOverwrite(path.join(baseDir, 'Testing', 'Bug_Reports'), `bugs-v${nextVersion}.json`, JSON.stringify(bugs, null, 2));
    }
    if ((strategy.legs ?? []).length > 0) {
      await this.writeFileNoOverwrite(path.join(baseDir, 'Testing', 'Scenario_Testing'), `scenario-summary-${nextVersion}.json`, JSON.stringify(testCases.filter((c) => c.module === 'SCENARIO'), null, 2));
    }
    if (latestDaily) {
      await this.writeFileNoOverwrite(path.join(baseDir, 'Testing', 'Daily_Testing'), `daily-health-${latestDaily.checkDate}-v${nextVersion}.json`, JSON.stringify(latestDaily, null, 2));
    }

    const rows: any[] = [];
    for (const [format, file] of [['MD', mdFile], ['PDF', pdfFile]] as const) {
      const content = format === 'MD' ? Buffer.from(markdown, 'utf8') : pdf;
      const sha256 = createHash('sha256').update(content).digest('hex');
      const existing = await this.prisma.strategyTestReport.findUnique({
        where: { runId_format_version: { runId: run.id, format, version: nextVersion } },
      });
      if (existing) continue;
      const row = await this.prisma.strategyTestReport.create({
        data: {
          strategyId: strategy.id,
          runId: run.id,
          format,
          version: nextVersion,
          reportVersion,
          fileName: file.fileName,
          path: file.path,
          sha256,
          sizeBytes: content.length,
          immutable: true,
        },
      });
      rows.push(row);
    }
    return rows;
  }

  async generateReportsForStrategy(
    strategyId: string,
    runId?: string,
    actor?: ActorInfo,
    options?: { reuseScreenshots?: boolean },
  ) {
    const strategy = await this.loadStrategy(strategyId);
    const run = runId
      ? await this.prisma.strategyTestingRun.findFirst({ where: { id: runId, strategyId } })
      : await this.prisma.strategyTestingRun.findFirst({ where: { strategyId }, orderBy: { startedAt: 'desc' } });
    if (!run) throw new NotFoundException('No testing run found for strategy');
    const cases = await this.prisma.strategyTestCase.findMany({ where: { runId: run.id }, orderBy: [{ module: 'asc' }, { testCaseId: 'asc' }] });
    const approval = await this.prisma.strategyReleaseApproval.findFirst({ where: { strategyId, configHash: run.configHash }, orderBy: { createdAt: 'desc' } });
    const safety = await this.getSafetyConfig(strategyId, actor?.userId);
    const suiteStub = {
      safetyResult: run.safetyResult,
      health: this.healthFromRun(run),
      metrics: run.metrics,
      environment: run.environment,
    };
    const testCases = cases.map((c) => ({
      testCaseId: c.testCaseId, module: c.module as any, title: c.title, scenario: c.scenario, severity: c.severity as any,
      status: c.status as any, initialState: c.initialState ?? {}, inputData: c.inputData ?? {},
      expectedBehavior: c.expectedBehavior, actualBehavior: c.actualBehavior, errorDetails: c.errorDetails,
      executionLog: c.executionLog ?? {}, developer: c.developer, testedAt: c.testedAt.toISOString(),
    }));
    const reports = await this.generateReportsInternal(strategy as any, run, testCases as any, approval, suiteStub, safety, options);
    await this.audit(strategyId, 'reports_regenerated', actor?.userId, { runId: run.id, reports: reports.map((r) => r.fileName), reuseScreenshots: Boolean(options?.reuseScreenshots) });
    return { runId: run.id, reports: reports.map((r) => this.serializeReport(r)) };
  }

  private healthFromRun(run: any) {
    const moduleSummary = (run.moduleSummary ?? []) as any[];
    const pct = (module: string) => Number(moduleSummary.find((m) => m.module === module)?.percentage ?? 0);
    const metrics = (run.metrics ?? {}) as any;
    const p99 = Number(metrics?.executionLatencyMs?.p99 ?? 0);
    const latencyPercent = p99 > 0 && p99 <= 25 ? 100 : 0;
    const defs = [
      { key: 'functionalCorrectness', label: 'Functional correctness', weight: 20, percent: Math.round((pct('CONFIGURATION') + pct('FUNCTIONAL')) / 2) },
      { key: 'executionSafety', label: 'Execution safety', weight: 25, percent: pct('LOOP_PREVENTION') },
      { key: 'scenarioTesting', label: 'Scenario testing', weight: 15, percent: pct('SCENARIO') },
      { key: 'brokerDataConnectivity', label: 'Broker and data connectivity', weight: 15, percent: Math.round((pct('STRESS_REGRESSION') + pct('LOOP_PREVENTION')) / 2) },
      { key: 'regressionStability', label: 'Regression stability', weight: 10, percent: pct('STRESS_REGRESSION') },
      { key: 'latencyPerformance', label: 'Latency and performance', weight: 10, percent: latencyPercent },
      { key: 'documentationCompliance', label: 'Documentation compliance', weight: 5, percent: pct('DOCUMENTATION') },
    ];
    const breakdown = defs.map((d) => ({ key: d.key, label: d.label, weight: d.weight, earned: Math.round((d.percent / 100) * d.weight * 100) / 100, percent: d.percent }));
    return {
      rawScore: Number(run.rawHealthScore ?? 0),
      healthScore: Number(run.healthScore ?? 0),
      criticalOverride: Boolean(run.criticalSafetyOverride),
      breakdown,
    };
  }

  private serializeReport(r: any) {
    return {
      id: r.id, strategyId: r.strategyId, runId: r.runId, format: r.format, version: r.version,
      reportVersion: r.reportVersion, fileName: r.fileName, path: r.path, sha256: r.sha256,
      sizeBytes: r.sizeBytes, generatedAt: r.generatedAt, immutable: r.immutable,
    };
  }

  async listReports(strategyId: string) {
    await this.loadStrategy(strategyId);
    const rows = await this.prisma.strategyTestReport.findMany({ where: { strategyId }, orderBy: { generatedAt: 'desc' } });
    return rows.map((r) => this.serializeReport(r));
  }

  async getReportFile(reportId: string) {
    const report = await this.prisma.strategyTestReport.findUnique({ where: { id: reportId } });
    if (!report) throw new NotFoundException('Report not found');
    const buffer = await fs.readFile(report.path);
    return { report, buffer };
  }

  async getRunDetail(runId: string) {
    const run = await this.prisma.strategyTestingRun.findUnique({
      where: { id: runId },
      include: { testCases: { orderBy: [{ module: 'asc' }, { testCaseId: 'asc' }] }, reports: true },
    });
    if (!run) throw new NotFoundException('Test run not found');
    return run;
  }

  async listRuns(strategyId: string, limit = 20) {
    await this.loadStrategy(strategyId);
    const runs = await this.prisma.strategyTestingRun.findMany({
      where: { strategyId },
      orderBy: { startedAt: 'desc' },
      take: Math.min(100, Math.max(1, limit)),
    });
    return runs;
  }

  async getReleaseGate(strategyId: string, target = 'LIVE') {
    const dash = await this.getStrategyDashboard(strategyId);
    const normalized = String(target || 'LIVE').toUpperCase();
    const blockers = [...(dash.eligibility.blockers ?? [])];
    let allowed = false;
    if (normalized === 'PAPER') {
      allowed = dash.releaseStatus === 'PAPER_APPROVED' || dash.releaseStatus === 'LIVE_APPROVED';
      if (!allowed && blockers.length === 0) blockers.push(`Release status is ${dash.releaseStatus}; PAPER_APPROVED required`);
    } else if (normalized === 'ACTIVATION') {
      const dailyOk = dash.dailyCheck?.status === 'PASSED' && dash.dailyCheck?.activationAllowed === true;
      if (!dailyOk) blockers.push(dash.dailyCheck ? `Daily morning health check is ${dash.dailyCheck.status} (${dash.dailyCheck.passedCount}/${dash.dailyCheck.totalCount})` : 'Daily morning health check not run today');
      allowed = (dash.releaseStatus === 'PAPER_APPROVED' || dash.releaseStatus === 'LIVE_APPROVED') && dailyOk && !dash.safetyConfig.emergencyStopped;
      if (dash.safetyConfig.emergencyStopped) blockers.push('Emergency stop engaged');
    } else {
      allowed = dash.releaseStatus === 'LIVE_APPROVED';
      if (!allowed && blockers.length === 0) blockers.push(`Release status is ${dash.releaseStatus}; LIVE_APPROVED required`);
    }
    return {
      strategyId,
      target: normalized,
      allowed,
      releaseStatus: dash.releaseStatus,
      healthScore: dash.currentHealthScore,
      emergencyStopped: Boolean(dash.safetyConfig.emergencyStopped),
      dailyCheckStatus: dash.dailyCheck?.status ?? 'NOT_RUN',
      blockers,
    };
  }

  async getStrategyDashboard(strategyId: string) {
    const strategy = await this.loadStrategy(strategyId);
    const safety = await this.getSafetyConfig(strategyId);
    const configHash = computeStrategyTestingHash(strategy as any, strategy.legs as any[], safety);
    const runs = await this.prisma.strategyTestingRun.findMany({ where: { strategyId }, orderBy: { startedAt: 'desc' }, take: 15 });
    const latestRun = runs[0] ?? null;
    const previousRun = runs[1] ?? null;
    const latestCases = latestRun
      ? await this.prisma.strategyTestCase.findMany({ where: { runId: latestRun.id }, orderBy: [{ module: 'asc' }, { testCaseId: 'asc' }] })
      : [];
    const dailyChecks = await this.prisma.strategyDailyHealthCheck.findMany({ where: { strategyId }, orderBy: { createdAt: 'desc' }, take: 10 });
    const latestDaily = dailyChecks[0] ?? null;
    const bugs = await this.prisma.strategyTestingBug.findMany({ where: { strategyId }, orderBy: { createdAt: 'desc' }, take: 100 });
    const approvals = await this.prisma.strategyReleaseApproval.findMany({ where: { strategyId }, orderBy: { createdAt: 'desc' }, take: 20 });
    const currentApproval = approvals.find((a) => a.configHash === configHash) ?? null;
    const reports = await this.prisma.strategyTestReport.findMany({ where: { strategyId }, orderBy: { generatedAt: 'desc' }, take: 50 });
    const openBugs = bugs.filter((b) => OPEN_BUG_STATUSES.includes(String(b.status).toUpperCase()));
    const moduleSummary = (latestRun?.moduleSummary ?? []) as any[];
    const latestConfigHashMatches = latestRun?.configHash === configHash;
    const releaseStatus: ReleaseStatus = currentApproval?.releaseStatus
      ? (currentApproval.releaseStatus as ReleaseStatus)
      : latestRun?.releaseStatus as ReleaseStatus ?? 'TESTING';
    const currentHealthOverride = Boolean(
      latestRun &&
        (latestRun.criticalSafetyOverride || latestDaily?.status === 'FAILED' || releaseStatus === 'BLOCKED'),
    );
    const currentHealthScore = latestRun
      ? currentHealthOverride
        ? Math.min(Number(latestRun.healthScore), 69)
        : Number(latestRun.healthScore)
      : 0;

    return {
      strategy: {
        id: strategy.id, name: strategy.name, family: strategy.family, version: strategy.version,
        status: strategy.status, description: strategy.description, objective: strategy.objective,
        riskProfile: strategy.riskProfile, updatedAt: strategy.updatedAt,
        legsCount: strategy.legs.length, enabledLegs: strategy.legs.filter((l) => l.enabled !== false).length,
        folder: strategyFolder(strategy),
      },
      configHash,
      safetyConfig: safety,
      safetyCalibration: computeSafetyCalibration(strategy as any, strategy.legs as any[], safety, {
        loopPreventionPassed: Boolean((latestRun?.safetyResult as any)?.loopPreventionPassed),
        openCriticalBugs: openBugs.filter((b) => b.severity === 'CRITICAL').length,
        emergencyStopped: Boolean(safety.emergencyStopped),
      }),
      latestConfigHashMatches,
      releaseStatus,
      currentHealthScore,
      currentHealthOverride,
      eligibility: (() => {
        const run = latestRun;
        const reportsGenerated = { pdf: reports.some((r) => r.format === 'PDF' && r.runId === run?.id), md: reports.some((r) => r.format === 'MD' && r.runId === run?.id) };
        if (!run) return { status: 'TESTING' as const, blockers: ['No test run recorded yet'] };
        return evaluateReleaseEligibility({
          run: {
            counts: { total: run.totalTests, passed: run.passedTests, failed: run.failedTests, pending: run.pendingTests },
            criticalFailures: run.criticalFailures, highFailures: run.highFailures,
            healthScore: run.healthScore, criticalSafetyOverride: run.criticalSafetyOverride,
            safetyResult: (run.safetyResult ?? {}) as any, scope: run.scope,
          },
          approval: currentApproval,
          openCriticalBugs: openBugs.filter((b) => b.severity === 'CRITICAL').length,
          openHighBugs: openBugs.filter((b) => b.severity === 'HIGH').length,
          reportsGenerated,
          dailyCheckPassed: latestDaily?.status === 'PASSED',
          dailyCheckFailed: isDailyCheckBlockingApproval(latestDaily),
        });
      })(),
      latestRun: latestRun
        ? {
            ...latestRun,
            health: this.healthFromRun(latestRun),
            testCases: latestCases,
            moduleSummary,
          }
        : null,
      previousRun,
      runs: runs.map((r) => ({
        id: r.id, strategyVersion: r.strategyVersion, trigger: r.trigger, scope: r.scope,
        releaseStatus: r.releaseStatus, totalTests: r.totalTests, passedTests: r.passedTests,
        failedTests: r.failedTests, pendingTests: r.pendingTests, criticalFailures: r.criticalFailures,
        healthScore: r.healthScore, startedAt: r.startedAt, completedAt: r.completedAt,
        configHash: r.configHash,
      })),
      dailyCheck: latestDaily,
      dailyChecks,
      bugs,
      openBugs,
      approvals,
      approval: currentApproval,
      approvalHistory: approvals,
      reports: reports.map((r) => this.serializeReport(r)),
      versionHistory: runs.map((r) => ({
        runId: r.id, strategyVersion: r.strategyVersion, trigger: r.trigger, startedAt: r.startedAt,
        healthScore: r.healthScore, releaseStatus: r.releaseStatus, configHash: r.configHash,
      })),
    };
  }

  async getOverview(): Promise<StrategyTestingOverview> {
    const cached = this.overviewCache.get('overview');
    if (cached) return cached;
    const strategies = await this.prisma.strategy.findMany({
      include: { legs: { orderBy: { legNumber: 'asc' } } },
      orderBy: { name: 'asc' },
    });
    // Sprint 3: aggregate latest rows per strategy in SQL instead of loading up to 2000 rows
    // per table and filtering in memory.
    const [latestRunIds, latestDailyIds, latestApprovalIds, safetyConfigs, bugs, recentReports] = await Promise.all([
      this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT DISTINCT ON ("strategyId") "id"
        FROM "StrategyTestingRun"
        ORDER BY "strategyId", "startedAt" DESC
      `,
      this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT DISTINCT ON ("strategyId") "id"
        FROM "StrategyDailyHealthCheck"
        ORDER BY "strategyId", "createdAt" DESC
      `,
      this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT DISTINCT ON ("strategyId", "configHash") "id"
        FROM "StrategyReleaseApproval"
        ORDER BY "strategyId", "configHash", "createdAt" DESC
      `,
      this.prisma.strategyTestingSafetyConfig.findMany(),
      this.prisma.strategyTestingBug.findMany({ where: { status: { in: OPEN_BUG_STATUSES } }, orderBy: { createdAt: 'desc' } }),
      this.prisma.strategyTestReport.findMany({ orderBy: { generatedAt: 'desc' }, take: 100 }),
    ]);
    const runIds = latestRunIds.map((row) => row.id);
    const dailyIds = latestDailyIds.map((row) => row.id);
    const approvalIds = latestApprovalIds.map((row) => row.id);
    const [runs, dailyChecks, approvals, latestRunReports] = await Promise.all([
      runIds.length ? this.prisma.strategyTestingRun.findMany({ where: { id: { in: runIds } } }) : Promise.resolve([]),
      dailyIds.length ? this.prisma.strategyDailyHealthCheck.findMany({ where: { id: { in: dailyIds } } }) : Promise.resolve([]),
      approvalIds.length ? this.prisma.strategyReleaseApproval.findMany({ where: { id: { in: approvalIds } } }) : Promise.resolve([]),
      runIds.length ? this.prisma.strategyTestReport.findMany({ where: { runId: { in: runIds } }, orderBy: { generatedAt: 'desc' } }) : Promise.resolve([]),
    ]);
    const reports = latestRunReports;
    const latestRunByStrategy = new Map<string, any>();
    for (const r of runs) if (!latestRunByStrategy.has(r.strategyId)) latestRunByStrategy.set(r.strategyId, r);
    const safetyByStrategy = new Map(safetyConfigs.map((s) => [s.strategyId, s]));
    const latestDailyByStrategy = new Map<string, any>();
    for (const d of dailyChecks) if (!latestDailyByStrategy.has(d.strategyId)) latestDailyByStrategy.set(d.strategyId, d);
    const openBugs = bugs.filter((b) => OPEN_BUG_STATUSES.includes(String(b.status).toUpperCase()));
    const openBugsByStrategy = new Map<string, any[]>();
    for (const b of openBugs) {
      if (!openBugsByStrategy.has(b.strategyId)) openBugsByStrategy.set(b.strategyId, []);
      openBugsByStrategy.get(b.strategyId)!.push(b);
    }
    const approvalByStrategyHash = new Map<string, any>();
    for (const a of approvals) {
      const key = `${a.strategyId}:${a.configHash}`;
      if (!approvalByStrategyHash.has(key)) approvalByStrategyHash.set(key, a);
    }
    const reportsByStrategy = new Map<string, any[]>();
    for (const r of reports) {
      if (!reportsByStrategy.has(r.strategyId)) reportsByStrategy.set(r.strategyId, []);
      reportsByStrategy.get(r.strategyId)!.push(r);
    }

    const rows = strategies.map((s) => {
      const safetyRow = safetyByStrategy.get(s.id);
      const safety = safetyRow ? toSafetyConfigData(safetyRow, s.id) : deriveDefaultSafetyConfig(s as any, s.legs as any[], s.id);
      const hash = computeStrategyTestingHash(s as any, s.legs as any[], safety);
      const run = latestRunByStrategy.get(s.id) ?? null;
      const approval = approvalByStrategyHash.get(`${s.id}:${hash}`) ?? null;
      const daily = latestDailyByStrategy.get(s.id) ?? null;
      const open = openBugsByStrategy.get(s.id) ?? [];
      const strategyReports = reportsByStrategy.get(s.id) ?? [];
      const latestRunReports = run ? strategyReports.filter((r) => r.runId === run.id) : [];
      const eligibility = run
        ? evaluateReleaseEligibility({
            run: {
              counts: { total: run.totalTests, passed: run.passedTests, failed: run.failedTests, pending: run.pendingTests },
              criticalFailures: run.criticalFailures, highFailures: run.highFailures,
              healthScore: run.healthScore, criticalSafetyOverride: run.criticalSafetyOverride,
              safetyResult: (run.safetyResult ?? {}) as any, scope: run.scope,
            },
            approval,
            openCriticalBugs: open.filter((b) => b.severity === 'CRITICAL').length,
            openHighBugs: open.filter((b) => b.severity === 'HIGH').length,
            reportsGenerated: { pdf: latestRunReports.some((r) => r.format === 'PDF'), md: latestRunReports.some((r) => r.format === 'MD') },
            dailyCheckPassed: daily?.status === 'PASSED',
            dailyCheckFailed: isDailyCheckBlockingApproval(daily),
          })
        : { status: 'TESTING' as const, blockers: ['No test run recorded yet'] };
      const releaseStatus: ReleaseStatus = (approval?.releaseStatus as ReleaseStatus) ?? (run?.releaseStatus as ReleaseStatus) ?? 'TESTING';
      const moduleSummary = (run?.moduleSummary ?? []) as any[];
      const effectiveHealthOverride = Boolean(
        run && (run.criticalSafetyOverride || daily?.status === 'FAILED' || releaseStatus === 'BLOCKED'),
      );
      const effectiveHealthScore = run
        ? effectiveHealthOverride
          ? Math.min(Number(run.healthScore), 69)
          : Number(run.healthScore)
        : 0;
      const openCriticalBugs = open.filter((b) => b.severity === 'CRITICAL').length;
      const safetyCalibration = computeSafetyCalibration(s as any, s.legs as any[], safety, {
        loopPreventionPassed: Boolean((run?.safetyResult as any)?.loopPreventionPassed),
        openCriticalBugs,
        emergencyStopped: Boolean(safety.emergencyStopped),
      });
      // Phase 3: config-only Builder/Kavach/adjustment readiness mirror; runtime
      // adjustment-trade evidence is fetched read-only on demand by the UI.
      const builderReadiness = evaluateBuilderReadiness(s as any).result;
      return {
        strategyId: s.id,
        name: s.name,
        family: s.family,
        version: s.version,
        strategyStatus: s.status,
        folder: strategyFolder(s),
        healthScore: effectiveHealthScore,
        runHealthScore: run?.healthScore ?? 0,
        rawHealthScore: run?.rawHealthScore ?? 0,
        criticalSafetyOverride: effectiveHealthOverride,
        runCriticalSafetyOverride: Boolean(run?.criticalSafetyOverride),
        releaseStatus,
        latestRunId: run?.id ?? null,
        latestRunAt: run?.startedAt ?? null,
        latestScope: run?.scope ?? null,
        latestConfigHashMatches: run ? run.configHash === hash : false,
        counts: {
          total: run?.totalTests ?? 0,
          passed: run?.passedTests ?? 0,
          failed: run?.failedTests ?? 0,
          pending: run?.pendingTests ?? 0,
          criticalFailures: run?.criticalFailures ?? 0,
        },
        modules: moduleSummary,
        safetyResult: run?.safetyResult ?? null,
        safetyCalibration,
        builderReadiness,
        loopPreventionPassed: Boolean((run?.safetyResult as any)?.loopPreventionPassed),
        dailyCheck: daily
          ? { id: daily.id, checkDate: daily.checkDate, status: daily.status, passedCount: daily.passedCount, totalCount: daily.totalCount, activationAllowed: daily.activationAllowed, criticalFailedCount: daily.criticalFailedCount }
          : null,
        openBugs: open.length,
        openCriticalBugs,
        emergencyStopped: Boolean(safety.emergencyStopped),
        latestReports: latestRunReports.slice(0, 4).map((r) => this.serializeReport(r)),
        blockers: eligibility.blockers,
        // Current-config-hash approval row (latest per strategy+hash) for the Approval Centre UI.
        approval: approval ?? null,
      };
    });

    const failedStrategies = rows.filter((r) => r.counts.failed > 0 || r.criticalSafetyOverride || r.releaseStatus === 'BLOCKED' || r.emergencyStopped);
    const loopDetection = rows
      .filter((r) => r.latestRunId && (!r.loopPreventionPassed || r.safetyResult))
      .map((r) => {
        const run = latestRunByStrategy.get(r.strategyId);
        const details = (run?.safetyResult as any)?.details ?? {};
        const flags = run?.safetyResult ?? {};
        const abnormal: string[] = [];
        if (flags.repeatedEntryControlled === false) abnormal.push('Repeated entry not controlled');
        if (flags.repeatedExitControlled === false) abnormal.push('Repeated exit not controlled');
        if (flags.brokerTimeoutReconciled === false) abnormal.push('Broker timeout not reconciled safely');
        if (flags.restartRecoveryPassed === false) abnormal.push('Restart recovery failed');
        if (flags.simultaneousSignalsControlled === false) abnormal.push('Simultaneous signals not deterministic');
        if (flags.duplicateOrderPreventionPassed === false) abnormal.push('Duplicate order prevention failed');
        if (flags.loopPreventionPassed === false) abnormal.push('Loop prevention suite not verified');
        return {
          strategyId: r.strategyId, name: r.name, releaseStatus: r.releaseStatus,
          loopPreventionPassed: r.loopPreventionPassed, abnormalSignals: abnormal, details,
        };
      });

    const builderValues = rows.map((r) => Number(r.builderReadiness?.score ?? 0));
    const builderBands: Record<string, number> = {
      ready: 0,
      almost_ready: 0,
      in_progress: 0,
      needs_work: 0,
      not_started: 0,
    };
    for (const row of rows) {
      const band = String(row.builderReadiness?.scoreBand ?? 'not_started');
      builderBands[band] = (builderBands[band] ?? 0) + 1;
    }
    const roundOneDecimal = (value: number) => Math.round(value * 10) / 10;
    const builderReadinessSummary = {
      average: builderValues.length
        ? roundOneDecimal(builderValues.reduce((a, b) => a + b, 0) / builderValues.length)
        : 0,
      min: builderValues.length ? Math.min(...builderValues) : 0,
      max: builderValues.length ? Math.max(...builderValues) : 0,
      byBand: builderBands,
      kavachAverage: rows.length
        ? roundOneDecimal(rows.reduce((sum, r) => sum + Number(r.builderReadiness?.scoreBreakdown?.kavach ?? 0), 0) / rows.length)
        : 0,
      adjustmentAverage: rows.length
        ? roundOneDecimal(rows.reduce((sum, r) => sum + Number(r.builderReadiness?.scoreBreakdown?.adjustments ?? 0), 0) / rows.length)
        : 0,
      runtimeEvidenceUnavailable: rows.filter((r) =>
        ['UNAVAILABLE', 'NOT_EXERCISED'].includes(String(r.builderReadiness?.runtimeEvidenceStatus ?? '')),
      ).length,
      runtimeEvidenceNote: 'READ_ONLY_KUBER_EVIDENCE_FETCHED_ON_DEMAND_NOT_SERVER_METRICS',
    };
    const result: StrategyTestingOverview = {
      generatedAt: new Date().toISOString(),
      totals: {
        strategies: rows.length,
        tested: rows.filter((r) => r.latestRunId).length,
        blocked: rows.filter((r) => r.releaseStatus === 'BLOCKED').length,
        testing: rows.filter((r) => r.releaseStatus === 'TESTING').length,
        paperApproved: rows.filter((r) => r.releaseStatus === 'PAPER_APPROVED').length,
        liveApproved: rows.filter((r) => r.releaseStatus === 'LIVE_APPROVED').length,
        failedStrategies: failedStrategies.length,
        openBugs: openBugs.length,
        openCriticalBugs: openBugs.filter((b) => b.severity === 'CRITICAL').length,
        emergencyStopped: rows.filter((r) => r.emergencyStopped).length,
        notTested: rows.filter((r) => !r.latestRunId).length,
        averageHealth: rows.length ? Math.round((rows.reduce((s, r) => s + (r.healthScore || 0), 0) / rows.length) * 10) / 10 : 0,
      },
      strategies: rows,
      failedStrategies,
      loopDetection,
      bugs: openBugs,
      recentReports: recentReports.map((r) => ({ ...this.serializeReport(r), strategyName: strategies.find((s) => s.id === r.strategyId)?.name ?? null })),
      approvals: approvals.slice(0, 100).map((a) => ({ ...a, strategyName: strategies.find((s) => s.id === a.strategyId)?.name ?? null })),
      builderReadinessSummary,
      masterControl: {
        failedStrategies: failedStrategies.map((f) => ({ strategyId: f.strategyId, name: f.name, releaseStatus: f.releaseStatus, healthScore: f.healthScore, failed: f.counts.failed, criticalFailures: f.counts.criticalFailures })),
        loopAnomalies: loopDetection.filter((l) => l.abnormalSignals.length > 0),
        openBugs,
        reports: recentReports.map((r) => this.serializeReport(r)),
        approvals: approvals.slice(0, 100),
      },
    };
    this.overviewCache.set('overview', result);
    return result;
  }

  async runAllStrategies(options?: { strategyIds?: string[]; concurrency?: number; trigger?: TestTrigger; userId?: string | null; actorEmail?: string | null }) {
    const strategies = options?.strategyIds?.length
      ? options.strategyIds.map((id) => ({ id }))
      : await this.prisma.strategy.findMany({ select: { id: true } });
    const concurrency = Math.min(5, Math.max(1, Number(options?.concurrency) || 3));
    const results: Array<{ strategyId: string; ok: boolean; summary?: any; error?: string }> = [];
    let index = 0;
    const worker = async () => {
      while (index < strategies.length) {
        const current = strategies[index++];
        try {
          const run = await this.runStrategyTests(current.id, {
            scope: 'ALL',
            trigger: options?.trigger ?? 'TEST_ALL_STRATEGIES',
            userId: options?.userId ?? undefined,
            actorEmail: options?.actorEmail ?? undefined,
          });
          results.push({ strategyId: current.id, ok: true, summary: run.summary });
        } catch (err: any) {
          results.push({ strategyId: current.id, ok: false, error: err?.message ?? String(err) });
        }
      }
    };
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
    const order = new Map(strategies.map((s, i) => [s.id, i]));
    results.sort((a, b) => (order.get(a.strategyId) ?? 0) - (order.get(b.strategyId) ?? 0));
    return {
      total: strategies.length,
      succeeded: results.filter((r) => r.ok).length,
      failed: results.filter((r) => !r.ok).length,
      concurrency,
      results,
    };
  }

  async runAutomaticMorningChecks(nowMs = Date.now()) {
    if (this.morningRunning) return { skipped: true, reason: 'already_running' };
    const window = morningCheckWindowState(
      nowMs,
      process.env.STRATEGY_TESTING_MORNING_CHECK_WINDOW_START,
      process.env.STRATEGY_TESTING_MORNING_CHECK_WINDOW_END,
      String(process.env.STRATEGY_TESTING_MORNING_CHECK_WEEKDAYS_ONLY ?? 'true').toLowerCase() !== 'false',
    );
    if (!window.allowed) {
      return { skipped: true, reason: window.reason, istTime: window.timeIst, window: `[${window.startIst}-${window.endIst}]`, date: strategyCheckDateIst(nowMs) };
    }
    // P2-04: skip automatic checks on known NSE trading holidays so stale
    // previous-session ticks do not create false FAILED daily checks/alerts.
    // Manual morning checks remain allowed for explicit operator runs.
    const dateIst = strategyCheckDateIst(nowMs);
    const holiday = evaluateNseTradingHoliday(dateIst);
    if (holiday.isHoliday) {
      return {
        skipped: true,
        reason: holiday.reason,
        holiday: holiday.description,
        istTime: window.timeIst,
        window: `[${window.startIst}-${window.endIst}]`,
        date: dateIst,
      };
    }
    // Never record automatic pre-market failures from stale previous-session
    // ticks. If the connector is injected, wait for a fresh tick; the timer
    // retries every interval until market data is fresh or the window closes.
    if (this.marketData) {
      try {
        const status: any = this.marketData.getStatus(nowMs);
        const connected = Boolean(status?.connected);
        const lastTickMs = status?.lastTickUtc ? Date.parse(status.lastTickUtc) : NaN;
        const ageSeconds = Number.isFinite(lastTickMs) ? Math.max(0, (nowMs - lastTickMs) / 1000) : null;
        const configuredMax = Number(process.env.STRATEGY_TESTING_MORNING_CHECK_MAX_TICK_AGE_SECONDS ?? 5);
        const maxAgeSeconds = Number.isFinite(configuredMax) && configuredMax > 0 ? configuredMax : 5;
        if (!connected || ageSeconds === null || ageSeconds > maxAgeSeconds) {
          return { skipped: true, reason: 'market_data_not_fresh', connected, ageSeconds, maxAgeSeconds, date: strategyCheckDateIst(nowMs) };
        }
      } catch (err: any) {
        return { skipped: true, reason: 'market_data_probe_failed', error: err?.message ?? String(err), date: strategyCheckDateIst(nowMs) };
      }
    }
    // Cross-replica guard: only the lease holder may execute the daily run.
    const jobName = 'strategy-testing-morning-check';
    const owner = `strategy-testing-${process.pid}`;
    const lease = await acquireJobLease(this.prisma as any, jobName, owner, 10 * 60_000);
    if (!lease) return { skipped: true, reason: 'lease_not_acquired' };
    this.morningRunning = true;
    try {
      const today = strategyCheckDateIst(nowMs);
      const strategies = await this.prisma.strategy.findMany({ select: { id: true } });
      const todayChecks = await this.prisma.strategyDailyHealthCheck.findMany({
        where: { checkDate: today },
        orderBy: { createdAt: 'desc' },
        select: { strategyId: true, status: true, items: true },
      });
      const latestByStrategy = new Map<string, any>();
      for (const check of todayChecks) {
        if (!latestByStrategy.has(check.strategyId)) latestByStrategy.set(check.strategyId, check);
      }
      const results: any[] = [];
      for (const s of strategies) {
        const latest = latestByStrategy.get(s.id);
        if (latest) {
          if (String(latest.status || '').toUpperCase() === 'PASSED') continue;
          // Only retry a same-day failure caused solely by the onboarding
          // approval item once the CURRENT strategy configuration is actually
          // PAPER/LIVE approved (not an older config-hash approval).
          const strategyFull = await this.prisma.strategy.findUnique({
            where: { id: s.id },
            include: { legs: { orderBy: { legNumber: 'asc' } } },
          });
          if (!strategyFull) continue;
          const safety = await this.getSafetyConfig(s.id);
          const configHash = computeStrategyTestingHash(strategyFull as any, strategyFull.legs as any[], safety);
          const approval = await this.prisma.strategyReleaseApproval.findFirst({
            where: { strategyId: s.id, configHash },
            orderBy: { createdAt: 'desc' },
            select: { releaseStatus: true },
          });
          if (!shouldRetryFailedDailyCheck(latest, approval?.releaseStatus)) continue;
        }
        try {
          results.push(await this.runMorningCheck(s.id, { executedBy: 'SYSTEM' }));
        } catch (err: any) {
          this.logger.warn(`Morning check failed for ${s.id}: ${err?.message ?? err}`);
        }
      }
      return { date: today, checked: results.length };
    } finally {
      this.morningRunning = false;
      await releaseJobLease(this.prisma as any, jobName, owner);
    }
  }

  private async buildProbes(strategy: any, safety: SafetyConfigData, overrides?: Partial<DailyCheckProbes>): Promise<DailyCheckProbes> {
    const nowMs = Date.now();
    const today = strategyCheckDateIst(nowMs);
    const configHash = computeStrategyTestingHash(strategy as any, strategy.legs as any[], safety);
    const latestRun = await this.prisma.strategyTestingRun.findFirst({ where: { strategyId: strategy.id }, orderBy: { startedAt: 'desc' } });
    const approval = await this.prisma.strategyReleaseApproval.findFirst({ where: { strategyId: strategy.id, configHash }, orderBy: { createdAt: 'desc' } });
    const openCriticalBugs = await this.prisma.strategyTestingBug.count({
      where: { strategyId: strategy.id, status: { in: OPEN_BUG_STATUSES }, severity: { in: ['CRITICAL', 'HIGH'] } },
    });
    const runCases = latestRun ? await this.prisma.strategyTestCase.findMany({ where: { runId: latestRun.id } }) : [];
    const configCasesOk = runCases.length > 0
      ? runCases.filter((c) => c.module === 'CONFIGURATION').every((c) => c.status === 'PASS')
      : false;
    const functionalOk = runCases.length > 0
      ? runCases.filter((c) => c.module === 'FUNCTIONAL' || c.module === 'CONFIGURATION').every((c) => c.status === 'PASS')
      : false;
    const loopOk = latestRun ? Boolean((latestRun.safetyResult as any)?.loopPreventionPassed) : false;

    // Market data probe: use the live connector status when available.
    let marketDataConnected = false;
    let marketDataTimestampMs: number | null = null;
    let marketDataDetail = 'Lakshmi Algo WebSocket connector unavailable';
    try {
      if (this.marketData) {
        const status: any = this.marketData.getStatus(nowMs);
        marketDataConnected = Boolean(status?.connected);
        const lastTick = status?.lastTickUtc ? Date.parse(status.lastTickUtc) : NaN;
        marketDataTimestampMs = Number.isFinite(lastTick) ? lastTick : null;
        marketDataDetail = marketDataConnected
          ? `Lakshmi Algo WS ${status.socketState ?? 'connected'}; lastTickAge=${status.lastTickAgeSeconds ?? '—'}s`
          : `Lakshmi Algo WS state=${status?.socketState ?? 'unknown'} error=${status?.lastError ?? 'none'}`;
      }
    } catch (err: any) {
      marketDataDetail = `Market data probe error: ${err?.message ?? err}`;
    }

    // Stage 2 boundary: Strategy Factory must not hold a direct broker/execution
    // transport; Kuber Alpha owns execution and is the single boundary to verify.
    const transport = String(process.env.EXECUTION_TRANSPORT || '').trim().toUpperCase();
    const directExecutionDisabled = transport === '' || transport === 'NONE';
    const brokerApiConnected = directExecutionDisabled;
    const brokerDetail = directExecutionDisabled
      ? 'Direct broker/execution transport disabled (Stage 2 boundary; Kuber Alpha owns execution)'
      : `EXECUTION_TRANSPORT=${transport} is enabled; direct execution transport must remain disabled in Strategy Factory`;
    let kuberAlphaConnected = false;
    let kuberAlphaDetail = 'Kuber Alpha base URL not configured';
    let kaBase = String(process.env.KUBER_ALPHA_BASE_URL || '').trim();
    let kaRuntimeCfg: any = null;
    try {
      const cfg = this.integrationSettings?.getRuntimeConfig?.();
      kaRuntimeCfg = cfg ?? null;
      if (cfg?.baseUrl) kaBase = String(cfg.baseUrl).trim();
    } catch {
      /* fall back to environment */
    }
    if (kaBase) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2500);
        const res = await fetch(`${kaBase.replace(/\/$/, '')}/api/health`, { signal: controller.signal });
        clearTimeout(timer);
        kuberAlphaConnected = res.ok;
        kuberAlphaDetail = kuberAlphaConnected
          ? `Kuber Alpha health HTTP ${res.status} (${kaBase.replace(/\/$/, '')})`
          : `Kuber Alpha health HTTP ${res.status} (${kaBase.replace(/\/$/, '')})`;
      } catch (err: any) {
        kuberAlphaDetail = `Kuber Alpha health probe failed: ${err?.message ?? err}`;
      }
    }
    // P1-02: Vega connectivity is owned by Kuber Alpha; Strategy Factory never
    // calls Vega directly. Verify the real execution boundary through Kuber
    // Alpha's read-only /api/v2/vega/status using sealed integration settings.
    // Fail closed (NOT_VERIFIED / NOT_READY) whenever it cannot be verified;
    // never treat a mere /api/health 200 as vega_connected green.
    const vegaBoundaryProbe = await probeKuberAlphaVegaBoundary(
      {
        baseUrl: kaBase,
        username: kaRuntimeCfg?.username || process.env.KUBER_ALPHA_USERNAME,
        password: kaRuntimeCfg?.password || process.env.KUBER_ALPHA_PASSWORD,
      },
      { timeoutMs: 2500 },
    );
    const vegaProcessorConnected = vegaBoundaryProbe.connected;
    const vegaDetail = vegaBoundaryProbe.detail;
    const vegaProbeErrorCode = vegaBoundaryProbe.errorCode ?? undefined;

    // Position / pending order / previous-day probes.
    // Stage 2 removed the Strategy Factory execution ledger tables (archived and
    // dropped; positions/orders belong to Kuber Alpha). If a legacy ledger table
    // exists in a restored database, inspect it fail-closed; when absent, the
    // probe is explicitly OK with zero local records. Query failures stay
    // FAIL-CLOSED (never treated as empty/OK).
    const openInstanceStatuses = ['CREATED', 'EXECUTING', 'PARTIALLY_FILLED', 'OPEN', 'EXIT_PENDING'];
    const pendingLegStatuses = ['PENDING', 'SUBMITTED', 'ACTIVE', 'OPEN', 'PARTIALLY_FILLED'];
    const emptyLedgerProbe = () => ({ ok: false as boolean, count: null as number | null, detail: 'ledger probe not executed' });
    let openProbe = emptyLedgerProbe();
    let pendingProbe = emptyLedgerProbe();
    let previousDayProbe = emptyLedgerProbe();
    const tableExists = async (tableName: string): Promise<boolean> => {
      const rows = await this.prisma.$queryRawUnsafe<any[]>(
        'SELECT to_regclass($1)::text AS reg',
        `public."${tableName}"`,
      );
      return Boolean(rows?.[0]?.reg);
    };
    let legacyLedgerPresent = false;
    try {
      legacyLedgerPresent = await tableExists('StrategyInstance');
      if (!legacyLedgerPresent) {
        const absentDetail = 'Strategy Factory execution ledger is retired and absent (Stage 2 boundary: no local orders/positions; Kuber Alpha owns execution)';
        openProbe = { ok: true, count: 0, detail: absentDetail };
        pendingProbe = { ok: true, count: 0, detail: absentDetail };
        previousDayProbe = { ok: true, count: 0, detail: absentDetail };
      } else {
        const rows = await this.prisma.$queryRawUnsafe<any[]>(
          'SELECT "status", "tradingDate" FROM "StrategyInstance" WHERE "baseStrategyId" = $1',
          strategy.id,
        );
        const openRows = rows.filter((r) => openInstanceStatuses.includes(String(r.status)));
        const cutoff = new Date(`${today}T00:00:00.000Z`);
        const previousRows = rows.filter((r) => openInstanceStatuses.includes(String(r.status)) && r.tradingDate && new Date(r.tradingDate) < cutoff);
        openProbe = {
          ok: true,
          count: openRows.length,
          detail: openRows.length === 0
            ? 'No Strategy Factory execution-ledger instances for this strategy (execution/positions belong to Kuber Alpha)'
            : `${openRows.length} legacy Strategy Factory execution instance(s) require review/retirement`,
        };
        previousDayProbe = {
          ok: true,
          count: previousRows.length,
          detail: previousRows.length === 0
            ? 'No unresolved previous-day Strategy Factory execution records'
            : `${previousRows.length} legacy previous-day execution record(s) require review`,
        };
        const legExists = await tableExists('StrategyInstanceLeg');
        if (!legExists) {
          pendingProbe = { ok: true, count: 0, detail: 'No legacy instance-leg ledger table present (retired Stage 2)' };
        } else {
          const legs = await this.prisma.$queryRawUnsafe<any[]>(
            'SELECT l."status" AS status FROM "StrategyInstanceLeg" l JOIN "StrategyInstance" i ON i."id" = l."instanceId" WHERE i."baseStrategyId" = $1',
            strategy.id,
          );
          const pendingLegs = legs.filter((l) => pendingLegStatuses.includes(String(l.status)));
          pendingProbe = {
            ok: true,
            count: pendingLegs.length,
            detail: pendingLegs.length === 0 ? 'No pending order legs for this strategy' : `${pendingLegs.length} pending/working leg order(s) require reconciliation`,
          };
        }
      }
    } catch (err: any) {
      const message = `Legacy ledger probe failed (fail-closed): ${err?.message ?? err}`;
      if (!openProbe.ok) openProbe = { ok: false, count: null, detail: message };
      if (!pendingProbe.ok) pendingProbe = { ok: false, count: null, detail: message };
      if (!previousDayProbe.ok) previousDayProbe = { ok: false, count: null, detail: message };
    }


    // Audit-log probe: DB roundtrip + audit table read (alerts are retired from Strategy Factory).
    let logsAndAlertsOperational = false;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      await this.prisma.auditLog.count();
      logsAndAlertsOperational = true;
    } catch {
      logsAndAlertsOperational = false;
    }

    // Emergency stop self-test on a throwaway safety engine.
    let emergencyStopOperational = false;
    try {
      const engine = new StrategySafetyEngine({ ...safety, cooldownSeconds: 0 }, { strategyId: strategy.id, nowMs: DEFAULT_MARKET_CLOCK_MS });
      engine.setMarketData(true, DEFAULT_MARKET_CLOCK_MS, DEFAULT_MARKET_CLOCK_MS);
      const before = engine.acceptSignal({ key: 'MORNING-ES-BEFORE', type: 'ENTRY', quantity: 1 }, DEFAULT_MARKET_CLOCK_MS);
      engine.emergencyStop('MORNING_CHECK_SELF_TEST');
      const after = engine.acceptSignal({ key: 'MORNING-ES-AFTER', type: 'ENTRY', quantity: 1 }, DEFAULT_MARKET_CLOCK_MS);
      emergencyStopOperational = before.allowed && !after.allowed && after.reason === 'EMERGENCY_STOPPED';
    } catch { emergencyStopOperational = false; }

    const approvalStatusVerified =
      Boolean(approval && !safety.emergencyStopped) &&
      ['PAPER_APPROVED', 'LIVE_APPROVED'].includes(String(approval?.releaseStatus));
    const quantity = calculateStrategyOrderQuantity(strategy as any, strategy.legs as any[], safety);

    const probes: DailyCheckProbes = {
      strategyConfigLoaded: Boolean(strategy?.id && strategy?.legs),
      strategyIdVersionVerified: Boolean(strategy.id && strategy.version),
      marketDataConnected,
      marketDataTimestampMs,
      marketDataDetail,
      brokerApiConnected,
      brokerDetail,
      kuberAlphaConnected,
      kuberAlphaDetail,
      vegaProcessorConnected,
      vegaDetail,
      ...(vegaProbeErrorCode ? { vegaProbeErrorCode } : {}),
      openPositionsReconciled: openProbe.ok && openProbe.count === 0,
      pendingOrdersReconciled: pendingProbe.ok && pendingProbe.count === 0,
      previousDayChecked: previousDayProbe.ok && previousDayProbe.count === 0,
      openPositionsDetail: openProbe.detail,
      pendingOrdersDetail: pendingProbe.detail,
      previousDayDetail: previousDayProbe.detail,
      quantityLotValidated: quantity > 0 && quantity <= safety.maxQuantity && strategy.legs.every((l: any) => l.enabled === false || (Number(l.quantity) > 0 && Number.isInteger(Number(l.quantity)))),
      riskLimitsLoaded: validateSafetyConfig(safety).length === 0,
      entryExitConditionsValidated: configCasesOk && functionalOk,
      duplicateProtectionActive: safety.duplicateProtection === true,
      loopPreventionSelfTestPassed: loopOk,
      tradingTimeRestrictionsValidated: safety.entryWindowStart < safety.entryWindowEnd && safety.exitDeadline >= safety.entryWindowEnd,
      emergencyStopOperational,
      logsAndAlertsOperational,
      unresolvedCriticalBugs: openCriticalBugs,
      approvalStatusVerified,
      approvalDetail: approval
        ? `Release status ${approval.releaseStatus} (configHash ${String(configHash).slice(0, 12)}…)`
        : 'No release approval record for current strategy configuration',
      nowMs,
    };
    return { ...probes, ...(overrides ?? {}) };
  }

  async runMorningCheck(strategyId: string, opts?: { executedBy?: string; userId?: string | null; overrides?: Partial<DailyCheckProbes> }) {
    const strategy = await this.loadStrategy(strategyId);
    const safety = await this.getSafetyConfig(strategyId, opts?.userId);
    const probes = await this.buildProbes(strategy as any, safety, opts?.overrides);
    const outcome = evaluateDailyChecklist(strategy as any, safety, probes);
    const saved = await this.prisma.strategyDailyHealthCheck.create({
      data: {
        strategyId,
        checkDate: outcome.checkDate,
        status: outcome.status,
        passedCount: outcome.passedCount,
        totalCount: outcome.totalCount,
        criticalFailedCount: outcome.criticalFailedCount,
        activationAllowed: outcome.activationAllowed,
        items: outcome.items as any,
        score: outcome.score,
        executedBy: opts?.executedBy ?? opts?.userId ?? 'SYSTEM',
      },
    });
    if (!outcome.activationAllowed) {
      const configHash = computeStrategyTestingHash(strategy as any, strategy.legs as any[], safety);
      const approval = await this.prisma.strategyReleaseApproval.findFirst({ where: { strategyId, configHash }, orderBy: { createdAt: 'desc' } });
      if (approval && approval.releaseStatus !== 'BLOCKED') {
        await this.prisma.strategyReleaseApproval.update({
          where: { id: approval.id },
          data: { releaseStatus: 'BLOCKED', notes: `Daily morning health check failed (${outcome.passedCount}/${outcome.totalCount}, critical failed ${outcome.criticalFailedCount}). Strategy remains disabled.` },
        });
      }
      const latestRun = await this.prisma.strategyTestingRun.findFirst({ where: { strategyId }, orderBy: { startedAt: 'desc' }, select: { id: true } });
      if (latestRun) {
        await this.prisma.strategyTestingRun.update({ where: { id: latestRun.id }, data: { releaseStatus: 'BLOCKED' } }).catch(() => undefined);
      }
    }
    await this.audit(strategyId, 'morning_check', opts?.userId, { status: outcome.status, score: outcome.score, passed: outcome.passedCount, total: outcome.totalCount, activationAllowed: outcome.activationAllowed });
    if (!outcome.activationAllowed || outcome.status === 'FAILED') {
      await this.recordTestingAlert({
        kind: 'DAILY_CHECK_FAILED',
        severity: outcome.criticalFailedCount > 0 ? 'CRITICAL' : 'HIGH',
        strategyId,
        strategyName: strategy.name,
        message: `${strategy.name}: daily morning health check FAILED (${outcome.passedCount}/${outcome.totalCount}, critical failed ${outcome.criticalFailedCount}) on ${outcome.checkDate}; strategy remains BLOCKED/disabled.`,
        metric: outcome.passedCount,
        details: {
          dailyCheckId: saved.id,
          checkDate: outcome.checkDate,
          status: outcome.status,
          passedCount: outcome.passedCount,
          totalCount: outcome.totalCount,
          criticalFailedCount: outcome.criticalFailedCount,
          activationAllowed: outcome.activationAllowed,
          failedItems: outcome.items.filter((i) => !i.passed).map((i) => ({
            key: i.key,
            label: i.label,
            critical: i.critical,
            detail: i.detail,
            errorLog: i.errorLog,
          })),
        },
      }).catch((err) => this.logger.warn(`Morning check alert failed: ${err?.message ?? err}`));
    }
    return { ...outcome, id: saved.id, createdAt: saved.createdAt, executedBy: saved.executedBy };
  }

  async getDailyChecks(strategyId: string, date?: string) {
    await this.loadStrategy(strategyId);
    return this.prisma.strategyDailyHealthCheck.findMany({
      where: { strategyId, ...(date ? { checkDate: date } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
  }

  // ============================================================
  // Bug register
  // ============================================================
  async listBugs(strategyId?: string, status?: string) {
    return this.prisma.strategyTestingBug.findMany({
      where: {
        ...(strategyId ? { strategyId } : {}),
        ...(status ? { status } : {}),
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 500,
    });
  }

  async createBug(strategyId: string, input: { title: string; description?: string; severity?: string; testCaseId?: string }, actor?: ActorInfo) {
    await this.loadStrategy(strategyId);
    if (!input?.title?.trim()) throw new BadRequestException('title is required');
    const bug = await this.prisma.strategyTestingBug.create({
      data: {
        strategyId,
        title: input.title.trim().slice(0, 240),
        description: input.description?.slice(0, 4000) ?? null,
        severity: ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].includes(String(input.severity).toUpperCase()) ? String(input.severity).toUpperCase() : 'MEDIUM',
        testCaseId: input.testCaseId?.trim() || null,
        status: 'OPEN',
        createdBy: actor?.userId ?? actor?.email ?? 'SYSTEM',
      },
    });
    await this.audit(strategyId, 'bug_created', actor?.userId, { bugId: bug.id, title: bug.title, severity: bug.severity });
    return bug;
  }

  /** A bug cannot be marked resolved without successful retesting + regression. */
  async resolveBug(bugId: string, resolutionNotes: string | undefined, actor?: ActorInfo) {
    const bug = await this.prisma.strategyTestingBug.findUnique({ where: { id: bugId }, include: { strategy: true } });
    if (!bug) throw new NotFoundException('Bug not found');
    if (!OPEN_BUG_STATUSES.includes(String(bug.status).toUpperCase())) return { bug, verificationRun: null };
    const run = await this.runStrategyTests(bug.strategyId, {
      scope: 'ALL',
      trigger: 'BUG_FIX_REGRESSION',
      userId: actor?.userId ?? undefined,
      actorEmail: actor?.email ?? undefined,
    });
    const cases = run.testCases ?? [];
    const targetCase = bug.testCaseId ? cases.find((c) => c.testCaseId === bug.testCaseId) : null;
    const verificationPassed = bug.testCaseId
      ? targetCase?.status === 'PASS'
      : run.summary.failedTests === 0 && run.summary.criticalFailures === 0;
    if (!verificationPassed) {
      await this.prisma.strategyTestingBug.update({
        where: { id: bug.id },
        data: { status: 'OPEN', foundInRunId: bug.foundInRunId ?? run.summary.runId, resolutionNotes: `Retest failed on ${new Date().toISOString()} (run ${run.summary.runId})${targetCase ? `: [${targetCase.testCaseId}] ${targetCase.status} — ${targetCase.actualBehavior}` : ''}` },
      });
      throw new ConflictException({
        statusCode: 409,
        error: 'BUG_RETEST_FAILED',
        message: 'Bug cannot be marked resolved because retesting failed',
        bugId: bug.id,
        runId: run.summary.runId,
        testCase: targetCase ? { testCaseId: targetCase.testCaseId, status: targetCase.status, actualBehavior: targetCase.actualBehavior } : null,
        summary: run.summary,
      });
    }
    const resolved = await this.prisma.strategyTestingBug.update({
      where: { id: bug.id },
      data: {
        status: 'RESOLVED',
        resolvedInRunId: run.summary.runId,
        resolvedBy: actor?.userId ?? actor?.email ?? 'SYSTEM',
        resolvedAt: new Date(),
        resolutionNotes: resolutionNotes?.slice(0, 4000) ?? 'Fixed and verified by regression test run',
      },
    });
    await this.audit(bug.strategyId, 'bug_resolved', actor?.userId, { bugId: bug.id, runId: run.summary.runId, testCaseId: bug.testCaseId });
    return { bug: resolved, verificationRun: run.summary };
  }

  // ============================================================
  // Approval workflow
  // ============================================================
  private latestRunContext = async (strategyId: string) => {
    const strategy = await this.loadStrategy(strategyId);
    const safety = await this.getSafetyConfig(strategyId);
    const configHash = computeStrategyTestingHash(strategy as any, strategy.legs as any[], safety);
    const run = await this.prisma.strategyTestingRun.findFirst({ where: { strategyId }, orderBy: { startedAt: 'desc' } });
    let approval = await this.prisma.strategyReleaseApproval.findFirst({ where: { strategyId, configHash }, orderBy: { createdAt: 'desc' } });
    if (!approval) {
      approval = await this.prisma.strategyReleaseApproval.create({
        data: { strategyId, strategyVersion: strategy.version, configHash, runId: run?.id ?? null, releaseStatus: 'TESTING' },
      });
    }
    return { strategy, safety, configHash, run, approval };
  };

  private async releaseEligibilityFor(strategyId: string, strategy: any, safety: SafetyConfigData, configHash: string, run: any, approval: any) {
    const openBugs = await this.prisma.strategyTestingBug.findMany({ where: { strategyId, status: { in: OPEN_BUG_STATUSES } } });
    const latestDaily = await this.prisma.strategyDailyHealthCheck.findFirst({ where: { strategyId, checkDate: strategyCheckDateIst() }, orderBy: { createdAt: 'desc' } });
    const reports = await this.prisma.strategyTestReport.findMany({ where: { strategyId, runId: run?.id ?? '__none__' } });
    return evaluateReleaseEligibility({
      run: run
        ? {
            counts: { total: run.totalTests, passed: run.passedTests, failed: run.failedTests, pending: run.pendingTests },
            criticalFailures: run.criticalFailures, highFailures: run.highFailures, healthScore: run.healthScore,
            criticalSafetyOverride: run.criticalSafetyOverride, safetyResult: (run.safetyResult ?? {}) as any, scope: run.scope,
          }
        : { counts: { total: 0, passed: 0, failed: 0, pending: 0 }, criticalFailures: 0, highFailures: 0, healthScore: 0, criticalSafetyOverride: true, safetyResult: {} as any },
      approval,
      openCriticalBugs: openBugs.filter((b) => b.severity === 'CRITICAL').length,
      openHighBugs: openBugs.filter((b) => b.severity === 'HIGH').length,
      reportsGenerated: { pdf: reports.some((r) => r.format === 'PDF'), md: reports.some((r) => r.format === 'MD') },
      dailyCheckPassed: latestDaily?.status === 'PASSED',
      dailyCheckFailed: isDailyCheckBlockingApproval(latestDaily),
    });
  }

  async approvalAction(strategyId: string, action: string, actor?: ActorInfo, notes?: string) {
    const { strategy, safety, configHash, run, approval } = await this.latestRunContext(strategyId);
    if (!actor?.userId) throw new BadRequestException('Authenticated actor required');
    const now = new Date();
    const role = String(actor.role ?? '').toLowerCase();
    const act = String(action ?? '').toUpperCase();
    const actorId = actor.userId;
    const update: Record<string, any> = {};
    if (notes) update.notes = notes.slice(0, 4000);

    if (act === 'DEVELOPER_SIGN_OFF') {
      if (!['admin', 'trader'].includes(role)) throw new BadRequestException('Developer sign-off requires admin or trader role');
      if (!run) throw new ConflictException({ error: 'NO_TEST_RUN', message: 'Cannot sign off without a completed test run' });
      if (run.scope !== 'ALL') {
        throw new ConflictException({ error: 'TEST_RUN_INCOMPLETE', message: 'Developer sign-off requires a complete ALL-scope test run, not a partial regression run' });
      }
      if (run.criticalFailures > 0 || run.failedTests > 0 || run.criticalSafetyOverride) {
        throw new ConflictException({ error: 'TEST_FAILURES_BLOCK_SIGNOFF', message: 'Developer sign-off requires all tests to pass with no critical failures' });
      }
      update.developerSignoffBy = actor.email || actorId;
      update.developerSignoffAt = now;
    } else if (act === 'QA_APPROVE') {
      if (!['admin', 'analyst'].includes(role)) throw new BadRequestException('Independent QA approval requires admin or analyst role');
      if (!approval.developerSignoffBy) throw new ConflictException({ error: 'DEVELOPER_SIGNOFF_REQUIRED', message: 'Developer sign-off must be recorded before QA approval' });
      if (String(approval.developerSignoffBy).toLowerCase() === String(actor.email || actorId).toLowerCase()) {
        throw new ConflictException({ error: 'QA_INDEPENDENCE_REQUIRED', message: 'QA approver must be independent of the developer who signed off' });
      }
      update.qaApprovedBy = actor.email || actorId;
      update.qaApprovedAt = now;
    } else if (act === 'PAPER_APPROVE') {
      if (!['admin', 'trader'].includes(role)) throw new BadRequestException('PAPER APPROVED requires admin or trader role');
      const trial = { ...approval, ...update, paperTradingVerifiedAt: now, paperTradingVerifiedBy: actor.email || actorId };
      const eligibility = await this.releaseEligibilityFor(strategyId, strategy, safety, configHash, run, trial);
      if (eligibility.status !== 'PAPER_APPROVED' && eligibility.status !== 'LIVE_APPROVED') {
        throw new ConflictException({ error: 'PAPER_APPROVAL_BLOCKED', message: 'Paper approval gates are not satisfied', blockers: eligibility.blockers });
      }
      update.paperTradingVerifiedAt = now;
      update.paperTradingVerifiedBy = actor.email || actorId;
      update.releaseStatus = 'PAPER_APPROVED';
    } else if (act === 'LIVE_APPROVE') {
      if (role !== 'admin') throw new BadRequestException('LIVE APPROVED requires admin role');
      if (!approval.paperTradingVerifiedAt || !approval.paperTradingVerifiedBy) {
        throw new ConflictException({ error: 'PAPER_TRADING_VALIDATION_REQUIRED', message: 'Paper/controlled validation must be recorded before LIVE approval (PAPER APPROVED first)' });
      }
      const trial = { ...approval, ...update, paperTradingVerifiedAt: approval.paperTradingVerifiedAt, paperTradingVerifiedBy: approval.paperTradingVerifiedBy, releaseApprovedBy: actor.email || actorId, releaseApprovedAt: now };
      const eligibility = await this.releaseEligibilityFor(strategyId, strategy, safety, configHash, run, trial);
      if (eligibility.status !== 'LIVE_APPROVED') {
        throw new ConflictException({ error: 'LIVE_APPROVAL_BLOCKED', message: 'Live approval gates are not satisfied', blockers: eligibility.blockers });
      }
      update.releaseApprovedBy = actor.email || actorId;
      update.releaseApprovedAt = now;
      update.releaseStatus = 'LIVE_APPROVED';
    } else if (act === 'REVOKE' || act === 'REJECT') {
      if (!['admin', 'trader'].includes(role)) throw new BadRequestException('Revoke requires admin or trader role');
      update.releaseStatus = 'BLOCKED';
      update.developerSignoffBy = null;
      update.developerSignoffAt = null;
      update.qaApprovedBy = null;
      update.qaApprovedAt = null;
      update.paperTradingVerifiedAt = null;
      update.paperTradingVerifiedBy = null;
      update.releaseApprovedBy = null;
      update.releaseApprovedAt = null;
    } else {
      throw new BadRequestException(`Unsupported approval action '${action}' (use DEVELOPER_SIGN_OFF, QA_APPROVE, PAPER_APPROVE, LIVE_APPROVE, REVOKE)`);
    }

    // R-06: optimistic concurrency — reject a stale approval edit instead of
    // silently overwriting another reviewer's concurrent sign-off/revocation.
    const expectedUpdatedAt = approval.updatedAt;
    const firstUpdate = await this.prisma.strategyReleaseApproval.updateMany({
      where: { id: approval.id, ...(expectedUpdatedAt ? { updatedAt: expectedUpdatedAt } : {}) },
      data: update,
    });
    if (firstUpdate.count === 0) {
      throw new ConflictException({
        statusCode: 409,
        error: 'APPROVAL_CONCURRENT_MODIFICATION',
        message: 'The approval record changed while this action was being applied. Reload the strategy dashboard and retry the approval action.',
      });
    }
    let updated = await this.prisma.strategyReleaseApproval.findUnique({ where: { id: approval.id } });
    if (!updated) {
      throw new ConflictException({
        statusCode: 409,
        error: 'APPROVAL_CONCURRENT_MODIFICATION',
        message: 'The approval record no longer exists. Reload the strategy dashboard.',
      });
    }
    // Recompute release status after action unless already set by paper/live/revoke.
    if (['DEVELOPER_SIGN_OFF', 'QA_APPROVE'].includes(act)) {
      const eligibility = await this.releaseEligibilityFor(strategyId, strategy, safety, configHash, run, updated);
      const secondUpdate = await this.prisma.strategyReleaseApproval.updateMany({
        where: { id: approval.id, updatedAt: updated.updatedAt },
        data: { releaseStatus: eligibility.status, notes: notes?.slice(0, 4000) ?? updated.notes },
      });
      if (secondUpdate.count === 0) {
        throw new ConflictException({
          statusCode: 409,
          error: 'APPROVAL_CONCURRENT_MODIFICATION',
          message: 'The approval record changed while release eligibility was being recalculated. Reload and retry.',
        });
      }
      updated = await this.prisma.strategyReleaseApproval.findUnique({ where: { id: approval.id } });
      if (!updated) throw new ConflictException({ statusCode: 409, error: 'APPROVAL_CONCURRENT_MODIFICATION', message: 'The approval record no longer exists.' });
      await this.prisma.strategyTestingRun.update({ where: { id: updated.runId ?? run?.id ?? '__none__' }, data: { releaseStatus: eligibility.status } }).catch(() => undefined);
    } else if (run) {
      await this.prisma.strategyTestingRun.update({ where: { id: run.id }, data: { releaseStatus: updated.releaseStatus } }).catch(() => undefined);
    }
    if (['DEVELOPER_SIGN_OFF', 'QA_APPROVE', 'PAPER_APPROVE', 'LIVE_APPROVE'].includes(act) && run?.id) {
      // Produce a new immutable report version reflecting the recorded approval signatures.
      try {
        await this.generateReportsForStrategy(
          strategyId,
          run.id,
          { userId: actorId, email: actor.email ?? null, role: actor.role ?? null },
          { reuseScreenshots: true },
        );
      } catch (err: any) {
        this.logger.warn(`Report regeneration after approval failed: ${err?.message ?? err}`);
      }
    }
    await this.audit(strategyId, 'approval_action', actorId, { action: act, releaseStatus: updated.releaseStatus, notes });
    // Route A (Sprint 1): when canonical push is explicitly enabled and the
    // strategy just reached a current-hash approved release status, enqueue the
    // S6 canonical push. Best-effort; never blocks approval or activates.
    if (
      this.routeACanonicalPush &&
      loadRouteAConfig(process.env).canonicalPushEnabled &&
      ['PAPER_APPROVE', 'LIVE_APPROVE'].includes(act) &&
      ['PAPER_APPROVED', 'LIVE_APPROVED'].includes(String(updated.releaseStatus || '').toUpperCase())
    ) {
      try {
        await this.routeACanonicalPush.enqueueStrategy(strategyId);
      } catch (error) {
        this.logger.warn(
          `Route A canonical push enqueue after approval skipped for ${strategyId}: ${(error as Error)?.message || error}`,
        );
      }
    }
    return {
      approval: updated,
      releaseStatus: updated.releaseStatus,
      strategyId,
      action: act,
      blockers: [],
    };
  }

  // ============================================================
  // Emergency stop / master control
  // ============================================================
  async emergencyStop(strategyId: string, reason: string, actor?: ActorInfo) {
    await this.loadStrategy(strategyId);
    const now = new Date();
    const safety = await this.prisma.strategyTestingSafetyConfig.upsert({
      where: { strategyId },
      create: {
        strategyId,
        ...this.toSafetyCreate(deriveDefaultSafetyConfig(await this.loadStrategy(strategyId) as any, (await this.loadStrategy(strategyId)).legs as any[], strategyId)),
        emergencyStopped: true,
        emergencyReason: reason?.slice(0, 500) || 'EMERGENCY_STOP',
        emergencyBy: actor?.email || actor?.userId || 'SYSTEM',
        emergencyAt: now,
      },
      update: {
        emergencyStopped: true,
        emergencyReason: reason?.slice(0, 500) || 'EMERGENCY_STOP',
        emergencyBy: actor?.email || actor?.userId || 'SYSTEM',
        emergencyAt: now,
        updatedBy: actor?.userId ?? null,
      },
    });
    const strategy = await this.loadStrategy(strategyId);
    // Emergency stop is strategy-wide and changes the safety config hash; block ALL existing
    // release approvals for the strategy (not only rows matching the new post-stop hash).
    const approvals = await this.prisma.strategyReleaseApproval.findMany({ where: { strategyId }, orderBy: { createdAt: 'desc' } });
    for (const a of approvals) {
      await this.prisma.strategyReleaseApproval.update({ where: { id: a.id }, data: { releaseStatus: 'BLOCKED', notes: `EMERGENCY STOP: ${reason || 'operator emergency stop'}` } });
    }
    const runs = await this.prisma.strategyTestingRun.findMany({ where: { strategyId }, orderBy: { startedAt: 'desc' }, take: 1 });
    if (runs[0]) await this.prisma.strategyTestingRun.update({ where: { id: runs[0].id }, data: { releaseStatus: 'BLOCKED' } }).catch(() => undefined);
    await this.audit(strategyId, 'emergency_stop', actor?.userId, { reason: reason || 'EMERGENCY_STOP' });
    await this.recordTestingAlert({
      kind: 'EMERGENCY_STOP',
      severity: 'CRITICAL',
      strategyId,
      strategyName: strategy.name,
      message: `${strategy.name}: EMERGENCY STOP engaged — ${safety.emergencyReason || reason || 'operator emergency stop'}; release status BLOCKED.`,
      metric: 1,
      details: { reason: safety.emergencyReason, actor: actor?.email || actor?.userId || null, at: now.toISOString() },
    }).catch((err) => this.logger.warn(`Emergency stop alert failed: ${err?.message ?? err}`));
    return { strategyId, emergencyStopped: true, reason: safety.emergencyReason, releaseStatus: 'BLOCKED', at: now };
  }

  private toSafetyCreate(safety: SafetyConfigData) {
    return {
      maxOpenPositions: safety.maxOpenPositions,
      maxEntries: safety.maxEntries,
      maxOrdersPerDay: safety.maxOrdersPerDay,
      maxQuantity: safety.maxQuantity,
      maxLossAmount: safety.maxLossAmount,
      maxRetries: safety.maxRetries,
      cooldownSeconds: safety.cooldownSeconds,
      entryWindowStart: safety.entryWindowStart,
      entryWindowEnd: safety.entryWindowEnd,
      exitDeadline: safety.exitDeadline,
      reentryRule: safety.reentryRule as any,
      duplicateProtection: safety.duplicateProtection,
      maxDataAgeSeconds: safety.maxDataAgeSeconds,
      maxOrderFrequencyPerMinute: safety.maxOrderFrequencyPerMinute,
      circuitBreakerThreshold: safety.circuitBreakerThreshold,
    };
  }

  async emergencyReset(strategyId: string, actor?: ActorInfo) {
    await this.loadStrategy(strategyId);
    const existing = await this.getSafetyConfig(strategyId, actor?.userId);
    const updated = await this.prisma.strategyTestingSafetyConfig.upsert({
      where: { strategyId },
      create: { strategyId, ...this.toSafetyCreate(existing), emergencyStopped: false, updatedBy: actor?.userId ?? null },
      update: { emergencyStopped: false, emergencyReason: null, emergencyBy: null, emergencyAt: null, updatedBy: actor?.userId ?? null },
    });
    await this.audit(strategyId, 'emergency_reset', actor?.userId, {});
    return { strategyId, emergencyStopped: false, safetyConfig: toSafetyConfigData(updated, strategyId) };
  }

  async emergencyStopAll(strategyIds: string[] | undefined, reason: string, actor?: ActorInfo) {
    const ids = strategyIds?.length ? strategyIds : (await this.prisma.strategy.findMany({ select: { id: true } })).map((s) => s.id);
    const results: any[] = [];
    for (const id of ids) {
      try { results.push(await this.emergencyStop(id, reason, actor)); }
      catch (err: any) { results.push({ strategyId: id, ok: false, error: err?.message ?? String(err) }); }
    }
    return { stopped: results.filter((r) => r.emergencyStopped).length, requested: ids.length, results };
  }

  /** Triggered automatically by StrategiesService after logic/safety configuration changes. */
  async afterStrategyChange(strategyId: string, changedFields: string[], actor?: ActorInfo) {
    this.overviewCache.clear();
    if (process.env.STRATEGY_TESTING_AUTO_REGRESSION === 'false') return null;
    if (process.env.NODE_ENV === 'test' && process.env.STRATEGY_TESTING_FORCE_AUTO !== 'true') return null;
    const fields = (changedFields ?? []).filter(Boolean);
    if (fields.length === 0) return null;
    const critical = fields.some((f) => isStrategyRegressionField(f));
    if (!critical) return null;
    const affected = determineAffectedModules(fields);
    return this.runStrategyTests(strategyId, {
      scope: 'AFFECTED',
      trigger: 'CHANGE_REGRESSION',
      affectedModules: affected,
      userId: actor?.userId ?? undefined,
      actorEmail: actor?.email ?? undefined,
    });
  }
}
