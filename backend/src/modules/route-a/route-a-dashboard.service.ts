import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { deriveDefaultSafetyConfig } from '../strategy-testing/safety-config';
import { computeStrategyTestingHash } from '../strategy-testing/testing-engine';
import {
  mapReleaseStatusToRouteAApprovalStatus,
  toSafetyConfigData,
} from './route-a-approval';
import { buildRouteAHealthReport, loadRouteAConfig } from './route-a.config';

type StrategyIssueStatus = 'REJECTED' | 'BLOCKED' | 'PENDING_DEPLOYMENT';

export interface RouteAStrategyIssue {
  strategyId: string;
  strategyName: string;
  strategyStatus: string;
  strategyVersion: string;
  status: StrategyIssueStatus;
  phase: 'STRATEGY_VALIDATION' | 'MAPPING' | 'OWNER' | 'SOURCE' | 'CANONICAL_DEPLOYMENT' | 'KUBER_STATUS';
  reasonCode: string;
  reasonMessage: string;
  externalStrategyId?: string | null;
  canonicalStrategyId?: string | null;
  outboxId?: string | null;
}

interface SignalStatusCounts {
  total: number;
  pending: number;
  processing: number;
  accepted: number;
  pendingMain: number;
  rejected: number;
  failed: number;
  deadLetter: number;
  unknown: number;
}

export interface RouteADashboardView {
  generatedAt: string;
  readOnly: true;
  definitions: Record<string, string>;
  health: {
    status: string;
    blockers: string[];
    configurationErrors: string[];
    flagsEnabledCount: number;
    canonicalPushEnabled: boolean;
  };
  strategies: {
    total: number;
    draft: number;
    validated: number;
    pendingValidation: number;
  };
  deployment: {
    mapped: number;
    canonicalAssigned: number;
    pending: number;
    deployed: number;
    rejected: number;
    blocked: number;
    ackPending: number;
    lastSuccessfulAt: string | null;
    lastSuccessfulKind: 'CANONICAL_PUSH' | 'STATUS_RECONCILE' | null;
  };
  callbacks: {
    pending: number;
    totalReturnEvents: number;
    applied: number;
    duplicate: number;
    stale: number;
    gap: number;
    deadLetter: number;
  };
  reconciliation: {
    enabled: boolean;
    pending: number;
    signalCandidates: number;
    returnGaps: number;
    hint: string;
  };
  failedDeadLetter: {
    total: number;
    canonicalPush: { failed: number; deadLetter: number };
    signals: { failed: number; deadLetter: number; unknown: number };
    returns: { deadLetter: number; stale: number; gap: number };
    sourceEvents: { held: number };
  };
  sourceWiseSignalStatus: Array<{
    sourceId: string;
    sourceType: string | null;
    provider: string | null;
    sourceEvents: { total: number; emitted: number; held: number; received: number };
    signals: SignalStatusCounts;
  }>;
  kuberConnectivity: {
    state: 'DISABLED' | 'CONFIG_INVALID' | 'NOT_CONFIGURED' | 'READY_NOT_VERIFIED' | 'OK' | 'DEGRADED';
    configured: boolean;
    environment: string;
    baseUrl: string;
    serviceId: string;
    lastSuccessfulSyncAt: string | null;
    lastSuccessfulSyncKind: 'CANONICAL_PUSH' | 'STATUS_RECONCILE' | null;
    lastAttemptAt: string | null;
    lastErrorCode: string | null;
    lastErrorMessage: string | null;
    message: string;
  };
  strategyIssues: RouteAStrategyIssue[];
}

function toIso(value: unknown): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * Read-only Route A operational dashboard aggregation.
 *
 * Every value is derived from existing Strategy/Route A tables and local
 * configuration; this service makes no external calls and mutates nothing.
 * A canonical strategy is not counted as successfully deployed until Kuber
 * Alpha has acknowledged it with a canonicalStrategyId (queue creation alone is
 * never treated as deployment).
 */
@Injectable()
export class RouteADashboardService {
  constructor(private readonly prisma: PrismaService) {}

  private get db(): any {
    return this.prisma as any;
  }

  async getDashboard(): Promise<RouteADashboardView> {
    const health = buildRouteAHealthReport(process.env);
    const config = loadRouteAConfig(process.env);

    const [
      strategiesRaw,
      safetyRows,
      approvalsRaw,
      mappingsRaw,
      canonicalOutboxRaw,
      signalRowsRaw,
      sourceEventsRaw,
      returnEventsRaw,
    ] = await Promise.all([
      this.db.strategy?.findMany
        ? await this.db.strategy.findMany({
            include: { legs: { orderBy: { legNumber: 'asc' } } },
            orderBy: { updatedAt: 'desc' },
          })
        : [],
      this.db.strategyTestingSafetyConfig?.findMany
        ? await this.db.strategyTestingSafetyConfig.findMany()
        : [],
      this.db.strategyReleaseApproval?.findMany
        ? await this.db.strategyReleaseApproval.findMany()
        : [],
      this.db.routeAStrategyMapping?.findMany
        ? await this.db.routeAStrategyMapping.findMany()
        : [],
      this.db.routeACanonicalPushOutbox?.findMany
        ? await this.db.routeACanonicalPushOutbox.findMany()
        : [],
      this.db.routeASignalOutbox?.findMany
        ? await this.db.routeASignalOutbox.findMany()
        : [],
      this.db.routeASourceEvent?.findMany
        ? await this.db.routeASourceEvent.findMany()
        : [],
      this.db.routeAReturnEvent?.findMany
        ? await this.db.routeAReturnEvent.findMany()
        : [],
    ]);

    const strategies = Array.isArray(strategiesRaw) ? strategiesRaw : [];
    const mappings = Array.isArray(mappingsRaw) ? mappingsRaw : [];
    const canonicalOutbox = Array.isArray(canonicalOutboxRaw)
      ? canonicalOutboxRaw.slice().sort((a: any, b: any) => Date.parse(toIso(b.createdAt) ?? '0') - Date.parse(toIso(a.createdAt) ?? '0'))
      : [];
    const signalRows = Array.isArray(signalRowsRaw) ? signalRowsRaw : [];
    const sourceEvents = Array.isArray(sourceEventsRaw) ? sourceEventsRaw : [];
    const returnEvents = Array.isArray(returnEventsRaw) ? returnEventsRaw : [];
    const approvals = (Array.isArray(approvalsRaw) ? approvalsRaw : []).slice().sort(
      (a: any, b: any) => Date.parse(toIso(b.createdAt) ?? '0') - Date.parse(toIso(a.createdAt) ?? '0'),
    );

    const safetyByStrategy = new Map<string, any>();
    for (const row of Array.isArray(safetyRows) ? safetyRows : []) {
      if (row?.strategyId) safetyByStrategy.set(String(row.strategyId), row);
    }
    const mappingByStrategy = new Map<string, any>();
    for (const mapping of mappings) {
      if (mapping?.strategyId) mappingByStrategy.set(String(mapping.strategyId), mapping);
    }
    const latestOutboxByStrategy = new Map<string, any>();
    for (const row of canonicalOutbox) {
      const sid = String(row?.strategyId ?? '');
      if (sid && !latestOutboxByStrategy.has(sid)) latestOutboxByStrategy.set(sid, row);
    }

    const approvalByStrategy = new Map<string, { approved: boolean; releaseStatus: string | null; approval: any | null }>();
    for (const strategy of strategies) {
      const sid = String(strategy.id);
      const legs = Array.isArray(strategy.legs) ? strategy.legs : [];
      const safetyRow = safetyByStrategy.get(sid);
      const safety = safetyRow
        ? toSafetyConfigData(safetyRow, sid)
        : deriveDefaultSafetyConfig(strategy as any, legs as any[], sid);
      const configHash = computeStrategyTestingHash(strategy as any, legs as any[], safety);
      const approval = approvals.find(
        (row: any) => String(row?.strategyId) === sid && String(row?.configHash) === configHash,
      ) ?? null;
      const approvalStatus = mapReleaseStatusToRouteAApprovalStatus(approval?.releaseStatus);
      approvalByStrategy.set(sid, {
        approved: approvalStatus === 'APPROVED',
        releaseStatus: approval?.releaseStatus ? String(approval.releaseStatus).toUpperCase() : null,
        approval,
      });
    }

    let draft = 0;
    let validated = 0;
    let pendingValidation = 0;
    let mapped = 0;
    let canonicalAssigned = 0;
    let deploymentPending = 0;
    let successfullyDeployed = 0;
    let rejectedStrategies = 0;
    let blockedStrategies = 0;
    const strategyIssues: RouteAStrategyIssue[] = [];

    const outboxLatestByStrategy = latestOutboxByStrategy;

    for (const strategy of strategies) {
      const sid = String(strategy.id);
      const strategyName = String(strategy.name ?? sid);
      const strategyStatus = String(strategy.status ?? '').toUpperCase() || 'UNKNOWN';
      const approval = approvalByStrategy.get(sid) ?? { approved: false, releaseStatus: null, approval: null };
      const mapping = mappingByStrategy.get(sid) ?? null;
      const latestOutbox = outboxLatestByStrategy.get(sid) ?? null;
      const outboxStatus = String(latestOutbox?.status ?? '').toUpperCase();
      const kuberStatus = String(mapping?.kuberStrategyStatus ?? '').toUpperCase();
      if (strategyStatus === 'DRAFT') draft += 1;
      if (approval.approved) validated += 1;
      else if (strategyStatus !== 'DRAFT') pendingValidation += 1;
      if (mapping) mapped += 1;
      if (mapping?.canonicalStrategyId) canonicalAssigned += 1;

      const issue = (
        status: StrategyIssueStatus,
        phase: RouteAStrategyIssue['phase'],
        reasonCode: string,
        reasonMessage: string,
      ): RouteAStrategyIssue => ({
        strategyId: sid,
        strategyName,
        strategyStatus,
        strategyVersion: String(strategy.version ?? ''),
        status,
        phase,
        reasonCode,
        reasonMessage,
        externalStrategyId: mapping?.externalStrategyId ?? null,
        canonicalStrategyId: mapping?.canonicalStrategyId ?? null,
        outboxId: latestOutbox?.id ?? null,
      });

      // 1) Explicit deployment rejection/dead-letter always wins.
      if (outboxStatus === 'ACK_REJECTED' || outboxStatus === 'DEAD_LETTER') {
        rejectedStrategies += 1;
        const code = String(latestOutbox?.reasonCode || latestOutbox?.lastErrorCode || outboxStatus);
        const message = String(latestOutbox?.reasonMessage || latestOutbox?.lastError || 'Canonical push was rejected/dead-lettered by Main Kuber Alpha.');
        strategyIssues.push(issue('REJECTED', 'CANONICAL_DEPLOYMENT', code, message));
        continue;
      }
      if (kuberStatus.includes('REJECT') || kuberStatus.includes('FAILED')) {
        rejectedStrategies += 1;
        strategyIssues.push(issue(
          'REJECTED',
          'KUBER_STATUS',
          `KUBER_STRATEGY_STATUS_${kuberStatus}`,
          `Kuber Alpha mapped strategy status is ${kuberStatus}.`,
        ));
        continue;
      }

      // 2) Validation / approval prerequisites.
      if (!approval.approved) {
        blockedStrategies += 1;
        if (strategyStatus === 'DRAFT') {
          strategyIssues.push(issue(
            'BLOCKED',
            'STRATEGY_VALIDATION',
            'STRATEGY_DRAFT',
            'Strategy is DRAFT and has no current-hash PAPER_APPROVED/LIVE_APPROVED release approval.',
          ));
        } else {
          strategyIssues.push(issue(
            'BLOCKED',
            'STRATEGY_VALIDATION',
            'ROUTE_A_APPROVAL_REQUIRED',
            `Current-hash release status is ${approval.releaseStatus ?? 'MISSING'}; PAPER_APPROVED or LIVE_APPROVED approval is required before canonical deployment.`,
          ));
        }
        continue;
      }

      // 3) Explicit identity mapping prerequisites.
      if (!mapping) {
        blockedStrategies += 1;
        strategyIssues.push(issue(
          'BLOCKED',
          'MAPPING',
          'ROUTE_A_MAPPING_REQUIRED',
          'No Route A mapping (externalStrategyId/ownerSubLogin/sourceId) is configured for this strategy.',
        ));
        continue;
      }
      if (!mapping.ownerSubLogin) {
        blockedStrategies += 1;
        strategyIssues.push(issue('BLOCKED', 'OWNER', 'ROUTE_A_OWNER_MAPPING_REQUIRED', 'Route A mapping has no ownerSubLogin.'));
        continue;
      }
      if (!mapping.sourceId) {
        blockedStrategies += 1;
        strategyIssues.push(issue(
          'BLOCKED',
          'SOURCE',
          'ROUTE_A_SOURCE_MAPPING_REQUIRED',
          'Route A mapping has no sourceId; bind the approved input source before signal publication.',
        ));
        continue;
      }

      // 4) Deployment state.
      const pendingStatuses = ['PENDING', 'PROCESSING', 'FAILED', 'ACK_PENDING'];
      if (mapping.canonicalStrategyId) {
        if (pendingStatuses.includes(outboxStatus)) {
          deploymentPending += 1;
          strategyIssues.push(issue(
            'PENDING_DEPLOYMENT',
            'CANONICAL_DEPLOYMENT',
            `CANONICAL_PUSH_${outboxStatus}`,
            String(latestOutbox?.lastError || latestOutbox?.reasonMessage || `Canonical push is ${outboxStatus}; awaiting accepted ACK/status confirmation.`),
          ));
        } else {
          successfullyDeployed += 1;
        }
        continue;
      }
      if (outboxStatus === 'SENT') {
        // A SENT push without a persisted canonicalStrategyId is not accepted as deployed;
        // retry/reconcile must recover the acknowledgement.
        deploymentPending += 1;
        strategyIssues.push(issue(
          'PENDING_DEPLOYMENT',
          'CANONICAL_DEPLOYMENT',
          'CANONICAL_ID_NOT_RETURNED',
          'Canonical push was sent but no canonicalStrategyId was returned/stored; reconcile the remote status.',
        ));
        continue;
      }
      deploymentPending += 1;
      if (latestOutbox) {
        strategyIssues.push(issue(
          'PENDING_DEPLOYMENT',
          'CANONICAL_DEPLOYMENT',
          `CANONICAL_PUSH_${outboxStatus || 'PENDING'}`,
          String(latestOutbox?.lastError || latestOutbox?.reasonMessage || 'Canonical push is queued/processing; deployment is not acknowledged yet.'),
        ));
      } else {
        strategyIssues.push(issue(
          'PENDING_DEPLOYMENT',
          'CANONICAL_DEPLOYMENT',
          'CANONICAL_PUSH_NOT_QUEUED',
          'Strategy is approved and mapped but no canonical push has been queued yet.',
        ));
      }
    }

    // Signal / callback / reconciliation aggregates.
    const signalStatusCounts: SignalStatusCounts = {
      total: signalRows.length,
      pending: 0,
      processing: 0,
      accepted: 0,
      pendingMain: 0,
      rejected: 0,
      failed: 0,
      deadLetter: 0,
      unknown: 0,
    };
    const signalBySource = new Map<string, { sourceId: string; sourceType: string | null; provider: string | null; signals: SignalStatusCounts }>();
    let callbackPending = 0;
    let signalReconcileCandidates = 0;
    for (const row of signalRows) {
      const status = String(row?.status ?? '').toUpperCase();
      if (status === 'PENDING') signalStatusCounts.pending += 1;
      else if (status === 'PROCESSING') signalStatusCounts.processing += 1;
      else if (status === 'ACCEPTED') signalStatusCounts.accepted += 1;
      else if (status === 'PENDING_MAIN') signalStatusCounts.pendingMain += 1;
      else if (status === 'REJECTED') signalStatusCounts.rejected += 1;
      else if (status === 'FAILED') signalStatusCounts.failed += 1;
      else if (status === 'DEAD_LETTER') signalStatusCounts.deadLetter += 1;
      else if (status === 'UNKNOWN') signalStatusCounts.unknown += 1;

      const awaitingReturn = ['ACCEPTED', 'PENDING_MAIN'].includes(status) && !row?.latestReturnAt;
      if (awaitingReturn) callbackPending += 1;
      if (awaitingReturn || ['UNKNOWN', 'FAILED', 'DEAD_LETTER'].includes(status)) signalReconcileCandidates += 1;

      const sourceId = String(row?.sourceId ?? '').trim() || 'UNKNOWN';
      const bucket = signalBySource.get(sourceId) ?? {
        sourceId,
        sourceType: row?.sourceType ? String(row.sourceType) : null,
        provider: null,
        signals: { total: 0, pending: 0, processing: 0, accepted: 0, pendingMain: 0, rejected: 0, failed: 0, deadLetter: 0, unknown: 0 },
      };
      if (!bucket.sourceType && row?.sourceType) bucket.sourceType = String(row.sourceType);
      bucket.signals.total += 1;
      if (status === 'PENDING') bucket.signals.pending += 1;
      else if (status === 'PROCESSING') bucket.signals.processing += 1;
      else if (status === 'ACCEPTED') bucket.signals.accepted += 1;
      else if (status === 'PENDING_MAIN') bucket.signals.pendingMain += 1;
      else if (status === 'REJECTED') bucket.signals.rejected += 1;
      else if (status === 'FAILED') bucket.signals.failed += 1;
      else if (status === 'DEAD_LETTER') bucket.signals.deadLetter += 1;
      else if (status === 'UNKNOWN') bucket.signals.unknown += 1;
      signalBySource.set(sourceId, bucket);
    }

    const returnStatusCounts: Record<string, number> = {};
    for (const row of returnEvents) {
      const status = String(row?.processingStatus ?? '').toUpperCase() || 'UNKNOWN';
      returnStatusCounts[status] = (returnStatusCounts[status] ?? 0) + 1;
    }
    const returnGaps = returnStatusCounts.GAP ?? 0;
    const returnDeadLetter = returnStatusCounts.DEAD_LETTER ?? 0;
    const returnStale = returnStatusCounts.STALE ?? 0;
    const returnApplied = returnStatusCounts.APPLIED ?? 0;
    const returnDuplicate = returnStatusCounts.DUPLICATE ?? 0;

    // Source-wise intake event status.
    const sourceEventBySource = new Map<string, { sourceId: string; sourceType: string | null; provider: string | null; sourceEvents: { total: number; emitted: number; held: number; received: number } }>();
    for (const event of sourceEvents) {
      const sourceId = String(event?.sourceId ?? '').trim() || 'UNKNOWN';
      const bucket = sourceEventBySource.get(sourceId) ?? {
        sourceId,
        sourceType: event?.sourceType ? String(event.sourceType) : null,
        provider: event?.provider ? String(event.provider) : null,
        sourceEvents: { total: 0, emitted: 0, held: 0, received: 0 },
      };
      if (!bucket.sourceType && event?.sourceType) bucket.sourceType = String(event.sourceType);
      if (!bucket.provider && event?.provider) bucket.provider = String(event.provider);
      bucket.sourceEvents.total += 1;
      const status = String(event?.status ?? '').toUpperCase();
      if (status === 'EMITTED') bucket.sourceEvents.emitted += 1;
      else if (status === 'HELD') bucket.sourceEvents.held += 1;
      else if (status === 'RECEIVED') bucket.sourceEvents.received += 1;
      sourceEventBySource.set(sourceId, bucket);
    }

    const sourceIds = new Set<string>([...signalBySource.keys(), ...sourceEventBySource.keys()]);
    const sourceWiseSignalStatus = Array.from(sourceIds).map((sourceId) => {
      const sig = signalBySource.get(sourceId);
      const evt = sourceEventBySource.get(sourceId);
      return {
        sourceId,
        sourceType: sig?.sourceType ?? evt?.sourceType ?? null,
        provider: evt?.provider ?? null,
        sourceEvents: evt?.sourceEvents ?? { total: 0, emitted: 0, held: 0, received: 0 },
        signals: sig?.signals ?? { total: 0, pending: 0, processing: 0, accepted: 0, pendingMain: 0, rejected: 0, failed: 0, deadLetter: 0, unknown: 0 },
      };
    }).sort((a, b) => b.signals.total + b.sourceEvents.total - (a.signals.total + a.sourceEvents.total));

    const canonicalCounts: Record<string, number> = {};
    for (const row of canonicalOutbox) {
      const status = String(row?.status ?? '').toUpperCase() || 'UNKNOWN';
      canonicalCounts[status] = (canonicalCounts[status] ?? 0) + 1;
    }
    const sourceHeld = sourceEvents.filter((e: any) => String(e?.status ?? '').toUpperCase() === 'HELD').length;
    const canonicalFailed = canonicalCounts.FAILED ?? 0;
    const canonicalDeadLetter = canonicalCounts.DEAD_LETTER ?? 0;
    const failedDeadLetter = {
      total:
        canonicalFailed +
        canonicalDeadLetter +
        signalStatusCounts.failed +
        signalStatusCounts.deadLetter +
        signalStatusCounts.unknown +
        returnDeadLetter +
        sourceHeld,
      canonicalPush: { failed: canonicalFailed, deadLetter: canonicalDeadLetter },
      signals: {
        failed: signalStatusCounts.failed,
        deadLetter: signalStatusCounts.deadLetter,
        unknown: signalStatusCounts.unknown,
      },
      returns: { deadLetter: returnDeadLetter, stale: returnStale, gap: returnGaps },
      sourceEvents: { held: sourceHeld },
    };

    // Last successful canonical push/status synchronization.
    let lastSuccessfulAt: string | null = null;
    let lastSuccessfulKind: 'CANONICAL_PUSH' | 'STATUS_RECONCILE' | null = null;
    for (const mapping of mappings) {
      const pushAt = toIso(mapping?.lastPushAt);
      if (pushAt && (!lastSuccessfulAt || Date.parse(pushAt) >= Date.parse(lastSuccessfulAt))) {
        lastSuccessfulAt = pushAt;
        lastSuccessfulKind = 'CANONICAL_PUSH';
      }
      const statusAt = toIso(mapping?.lastStatusAt);
      if (statusAt && (!lastSuccessfulAt || Date.parse(statusAt) > Date.parse(lastSuccessfulAt))) {
        lastSuccessfulAt = statusAt;
        lastSuccessfulKind = 'STATUS_RECONCILE';
      }
    }
    for (const row of canonicalOutbox) {
      if (String(row?.status ?? '').toUpperCase() === 'SENT') {
        const sentAt = toIso(row?.sentAt) ?? toIso(row?.updatedAt);
        if (sentAt && (!lastSuccessfulAt || Date.parse(sentAt) > Date.parse(lastSuccessfulAt))) {
          lastSuccessfulAt = sentAt;
          lastSuccessfulKind = 'CANONICAL_PUSH';
        }
      }
    }

    const failedOutbox = canonicalOutbox
      .filter((row: any) => ['FAILED', 'DEAD_LETTER'].includes(String(row?.status ?? '').toUpperCase()))
      .sort((a: any, b: any) => Date.parse(toIso(b.updatedAt) ?? '0') - Date.parse(toIso(a.updatedAt) ?? '0'))[0];
    const lastErrorCode = failedOutbox
      ? String(failedOutbox.lastErrorCode || failedOutbox.reasonCode || failedOutbox.status)
      : null;
    const lastErrorMessage = failedOutbox
      ? String(failedOutbox.lastError || failedOutbox.reasonMessage || 'Route A canonical push failed')
      : null;
    const failureAt = failedOutbox ? toIso(failedOutbox.updatedAt) ?? toIso(failedOutbox.createdAt) : null;
    const lastAttemptAt = toIso(canonicalOutbox[0]?.updatedAt) ?? toIso(canonicalOutbox[0]?.createdAt) ?? lastSuccessfulAt;

    const flagsEnabledCount = health.flagsEnabledCount;
    const configured = Boolean(config.baseUrl && config.hasServiceSecret && config.environment === 'PAPER');
    let state: RouteADashboardView['kuberConnectivity']['state'];
    let message: string;
    if (health.status === 'CONFIG_INVALID') {
      state = 'CONFIG_INVALID';
      message = `Route A configuration is invalid (${health.configurationErrors.length} error(s)).`;
    } else if (flagsEnabledCount === 0) {
      state = 'DISABLED';
      message = 'Route A flags are OFF; Main Kuber Alpha connectivity is not probed or claimed.';
    } else if (!configured) {
      state = 'NOT_CONFIGURED';
      message = 'Route A flags are enabled but PAPER base URL/service secret configuration is incomplete.';
    } else if (lastErrorCode && (!lastSuccessfulAt || !failureAt || Date.parse(failureAt) > Date.parse(lastSuccessfulAt))) {
      state = 'DEGRADED';
      message = `Last canonical push failure: ${lastErrorCode}.`;
    } else if (lastSuccessfulAt) {
      state = 'OK';
      message = `Last successful ${lastSuccessfulKind === 'CANONICAL_PUSH' ? 'canonical push' : 'status reconciliation'} at ${lastSuccessfulAt}.`;
    } else {
      state = 'READY_NOT_VERIFIED';
      message = 'Route A PAPER configuration is valid but no Kuber Alpha sync/ack has succeeded yet.';
    }

    return {
      generatedAt: new Date().toISOString(),
      readOnly: true,
      definitions: {
        validated: 'Strategy with current-hash PAPER_APPROVED or LIVE_APPROVED release approval.',
        deploymentPending: 'Approved + mapped strategy with no canonicalStrategyId yet or latest canonical push in PENDING/PROCESSING/ACK_PENDING/FAILED (or SENT without canonical id).',
        deployed: 'Approved + mapped strategy with a stored canonicalStrategyId and no pending/rejected latest push.',
        rejected: 'Strategy whose latest canonical push is ACK_REJECTED/DEAD_LETTER or mapped Kuber status indicates REJECTED/FAILED.',
        callbackPending: 'Signal outbox in ACCEPTED/PENDING_MAIN with no return callback feedback yet (latestReturnAt null).',
        reconciliationPending: 'Signal candidates needing signed status reconciliation plus return GAP events awaiting resolution.',
        failedDeadLetter: 'Canonical push failed/dead-letter + signal failed/dead-letter/unknown + return dead-letter + source events held.',
      },
      health: {
        status: health.status,
        blockers: health.blockers,
        configurationErrors: health.configurationErrors,
        flagsEnabledCount,
        canonicalPushEnabled: config.canonicalPushEnabled,
      },
      strategies: {
        total: strategies.length,
        draft,
        validated,
        pendingValidation,
      },
      deployment: {
        mapped,
        canonicalAssigned,
        pending: deploymentPending,
        deployed: successfullyDeployed,
        rejected: rejectedStrategies,
        blocked: blockedStrategies,
        ackPending: canonicalCounts.ACK_PENDING ?? 0,
        lastSuccessfulAt,
        lastSuccessfulKind,
      },
      callbacks: {
        pending: callbackPending,
        totalReturnEvents: returnEvents.length,
        applied: returnApplied,
        duplicate: returnDuplicate,
        stale: returnStale,
        gap: returnGaps,
        deadLetter: returnDeadLetter,
      },
      reconciliation: {
        enabled: config.reconciliationEnabled,
        pending: signalReconcileCandidates + returnGaps,
        signalCandidates: signalReconcileCandidates,
        returnGaps,
        hint: 'POST /api/route-a/signals/reconcile or /api/route-a/returns/reconcile (admin/trader); signed status queries only.',
      },
      failedDeadLetter,
      sourceWiseSignalStatus,
      kuberConnectivity: {
        state,
        configured,
        environment: config.environment,
        baseUrl: health.config.baseUrl,
        serviceId: config.serviceId,
        lastSuccessfulSyncAt: lastSuccessfulAt,
        lastSuccessfulSyncKind: lastSuccessfulKind,
        lastAttemptAt,
        lastErrorCode,
        lastErrorMessage,
        message,
      },
      strategyIssues: strategyIssues,
    };
  }
}
