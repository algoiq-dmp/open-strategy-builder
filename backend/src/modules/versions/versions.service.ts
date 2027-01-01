import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';

type VersionActor = { sub?: string; role?: string } | undefined;
const ROLLBACK_ALLOWED_STATUSES = new Set(['DRAFT', 'READY', 'DISABLED', 'ARCHIVED']);

/**
 * Snapshot schema marker. Version 1 snapshots (before Phase 1) contained only the
 * Strategy row and no `legs`; rollback keeps those legacy snapshots working by
 * restoring the strategy columns only and preserving the current legs.
 */
const SNAPSHOT_SCHEMA_VERSION = 2;

const SNAPSHOT_STRATEGY_FIELDS = [
  'name',
  'description',
  'family',
  'category',
  'version',
  'ownerId',
  'owner',
  'riskProfile',
  'objective',
  'notes',
  'tags',
  'status',
  'creationMode',
  'marketSelection',
  'eligibility',
  'entryRules',
  'strikeConfig',
  'hedgeConfig',
  'positionSizing',
  'adjustments',
  'stopLossConfig',
  'riskPolicy',
  'riskGovernance',
  'riskConfigId',
  'riskConfigVersion',
  'riskGovernanceStatus',
  'provenance',
  'riskGovernanceReport',
  'riskGovernanceValidatedAt',
  'riskGovernanceApprovedBy',
  'riskGovernanceApprovedAt',
  'kuberAlphaRiskValidation',
  'kuberAlphaRiskValidatedAt',
  'adjustmentPlan',
  'exitConfig',
  'portfolioRules',
  'journalConfig',
  'legRelationship',
  'widthConfig',
] as const;

const SNAPSHOT_LEG_FIELDS = [
  'action',
  'side',
  'strikeMethod',
  'strikeDistance',
  'expiry',
  'quantity',
  'lotRatio',
  'hedgeEnabled',
  'adjustmentAllowed',
  'independentStop',
  'independentExit',
  'enabled',
  'delta',
  'premium',
  'probability',
  'expectedMove',
  'aiEnabled',
  'fixedPrice',
  'targetCredit',
  'exitType',
  'exitValue',
  'exitPercentage',
  'timeExit',
  'stopType',
  'stopValue',
  'emergencyStop',
  'trailingStop',
] as const;

interface SnapshotLeg {
  id?: string;
  legNumber?: number;
  [key: string]: unknown;
}

@Injectable()
export class VersionsService {
  constructor(private prisma: PrismaService) {}

  async findVersions(strategyId: string) {
    return this.prisma.strategyVersion.findMany({
      where: { strategyId },
      orderBy: { version: 'desc' },
    });
  }

  /**
   * Captures the full strategy definition, including its legs, as the next
   * append-only version. Missing legs in older snapshots was a Phase 1 finding
   * (G-16): a version must be sufficient to restore the complete strategy.
   */
  private async lockRow(tx: any, strategyId: string): Promise<void> {
    if (typeof tx?.$queryRaw === 'function') {
      await tx.$queryRaw`SELECT "id" FROM "Strategy" WHERE "id" = ${strategyId} FOR UPDATE`;
    }
  }

  private assertAccess(strategy: { ownerId?: string | null }, actor?: VersionActor): void {
    if (actor && actor.role !== 'admin' && strategy.ownerId !== actor.sub) {
      throw new ForbiddenException('You can only modify your own strategies');
    }
  }

  async createVersion(strategyId: string, changes?: string, createdBy = 'system', actor?: VersionActor) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockRow(tx, strategyId);
      const strategy = await tx.strategy.findUnique({
        where: { id: strategyId },
        include: { legs: { orderBy: { legNumber: 'asc' } } },
      });
      if (!strategy) throw new NotFoundException('Strategy not found');
      this.assertAccess(strategy, actor);

      const latestVersion = await tx.strategyVersion.findFirst({
        where: { strategyId },
        orderBy: { version: 'desc' },
      });

      const newVersion = (latestVersion?.version || 0) + 1;
      const snapshot = {
        ...strategy,
        snapshotSchemaVersion: SNAPSHOT_SCHEMA_VERSION,
        snapshottedAt: new Date().toISOString(),
      };

      return tx.strategyVersion.create({
        data: {
          strategyId,
          version: newVersion,
          snapshot: snapshot as any,
          changes: changes || 'Version created',
          createdBy,
        },
      });
    });
  }

  /**
   * Restores a version inside one transaction and records the rollback itself
   * as a new append-only version. Legs are restored when the snapshot contains
   * them (schema v2+); legacy snapshots without legs leave current legs intact.
   */
  async rollback(strategyId: string, versionId: string, createdBy = 'system', actor?: VersionActor) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockRow(tx, strategyId);
      const strategy = await tx.strategy.findUnique({ where: { id: strategyId } });
      if (!strategy) throw new NotFoundException('Strategy not found');
      this.assertAccess(strategy, actor);

      const version = await tx.strategyVersion.findFirst({
        where: { id: versionId, strategyId },
      });
      if (!version) throw new NotFoundException('Version not found');

      const snapshot = version.snapshot as Record<string, any> | null;
      if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
        throw new BadRequestException('Version snapshot is not a valid strategy snapshot');
      }

      const data: Record<string, unknown> = {};
      for (const field of SNAPSHOT_STRATEGY_FIELDS) {
        if (field === 'ownerId') continue;
        if (snapshot[field] === undefined) continue;
        if (field === 'status') {
          const status = String(snapshot.status);
          if (!ROLLBACK_ALLOWED_STATUSES.has(status)) continue;
          data.status = status;
          continue;
        }
        data[field] = snapshot[field];
      }

      // Master Risk Governance: a rollback is a material edit and must never silently restore a previous
      // approval, risk-configuration version or Kuber Alpha validation result. Keep the current
      // riskConfigId (unique), bump the risk-configuration version, reset approval to DRAFT, clear
      // validation/KA results and downgrade READY/ACTIVE to DRAFT until the governance is revalidated
      // and re-approved through the governed workflow.
      const current = strategy as Record<string, any>;
      const restoredGovRaw = (data as Record<string, any>).riskGovernance;
      const govBase: Record<string, any> | null =
        restoredGovRaw && typeof restoredGovRaw === 'object' && !Array.isArray(restoredGovRaw)
          ? restoredGovRaw
          : current.riskGovernance && typeof current.riskGovernance === 'object' && !Array.isArray(current.riskGovernance)
            ? current.riskGovernance
            : null;
      if (govBase) {
        const currentConfigVersion = Number(current.riskConfigVersion || 0);
        const restoredConfigVersion = Number(govBase.riskConfigVersion || 0);
        const nextConfigVersion = Math.max(currentConfigVersion, restoredConfigVersion) + 1;
        const riskConfigId = String(current.riskConfigId || govBase.riskConfigId || '');
        (data as Record<string, any>).riskGovernance = {
          ...govBase,
          riskConfigId,
          riskConfigVersion: nextConfigVersion,
          approvalStatus: 'DRAFT',
          approvedBy: null,
          approvedAt: null,
          effectiveDate: null,
          lastUpdatedAt: new Date().toISOString(),
        };
        if (riskConfigId) (data as Record<string, any>).riskConfigId = riskConfigId;
        (data as Record<string, any>).riskConfigVersion = nextConfigVersion;
        (data as Record<string, any>).riskGovernanceStatus = 'RISK_CONFIGURATION_PENDING';
      }
      // A rollback is a material edit. Never restore READY/ACTIVE without the
      // governed publication workflow, even for legacy strategies without a
      // riskGovernance contract snapshot.
      const restoredStatus = String((data as Record<string, any>).status || '').toUpperCase();
      if (restoredStatus === 'READY' || restoredStatus === 'ACTIVE') {
        (data as Record<string, any>).status = 'DRAFT';
      }
      (data as Record<string, any>).riskGovernanceApprovedBy = null;
      (data as Record<string, any>).riskGovernanceApprovedAt = null;
      (data as Record<string, any>).riskGovernanceValidatedAt = null;
      (data as Record<string, any>).riskGovernanceReport = Prisma.DbNull;
      (data as Record<string, any>).kuberAlphaRiskValidation = Prisma.DbNull;
      (data as Record<string, any>).kuberAlphaRiskValidatedAt = null;

      await tx.strategy.update({ where: { id: strategyId }, data });

      if (Array.isArray(snapshot.legs)) {
        const snapshotLegs = snapshot.legs as SnapshotLeg[];
        await tx.strategyLeg.deleteMany({ where: { strategyId } });
        for (let index = 0; index < snapshotLegs.length; index += 1) {
          const leg = snapshotLegs[index];
          const legData: Record<string, unknown> = {};
          for (const field of SNAPSHOT_LEG_FIELDS) {
            if (leg[field] !== undefined) legData[field] = leg[field];
          }
          legData.strategyId = strategyId;
          legData.legNumber =
            typeof leg.legNumber === 'number' ? leg.legNumber : index + 1;
          if (typeof leg.id === 'string' && leg.id.length > 0) legData.id = leg.id;
          await tx.strategyLeg.create({ data: legData as any });
        }
      }

      const updated = await tx.strategy.findUnique({
        where: { id: strategyId },
        include: {
          legs: { orderBy: { legNumber: 'asc' } },
          versions: { orderBy: { version: 'desc' }, take: 5 },
          dna: true,
        },
      });

      const latestVersion = await tx.strategyVersion.findFirst({
        where: { strategyId },
        orderBy: { version: 'desc' },
      });
      const newVersion = (latestVersion?.version || 0) + 1;
      let rollbackSnapshot: Record<string, unknown>;
      if (updated) {
        const { versions: _versions, ...rest } = updated as Record<string, unknown>;
        rollbackSnapshot = {
          ...rest,
          snapshotSchemaVersion: SNAPSHOT_SCHEMA_VERSION,
          snapshottedAt: new Date().toISOString(),
        };
      } else {
        rollbackSnapshot = { ...strategy, snapshotSchemaVersion: SNAPSHOT_SCHEMA_VERSION };
      }

      await tx.strategyVersion.create({
        data: {
          strategyId,
          version: newVersion,
          snapshot: rollbackSnapshot as any,
          changes: `Rollback to version ${version.version}${version.changes ? ` (${version.changes})` : ''}`,
          createdBy,
        },
      });

      return updated;
    });
  }
}
