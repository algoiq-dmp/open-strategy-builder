import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { canonicalStrategyIdMatchesOwner, loadRouteAConfig, normalizeOwnerSubLogin } from './route-a.config';
import { resolveRouteAApprovalContext } from './route-a-approval';

export interface RouteASignalEligibilityInput {
  strategyId: string;
  sourceId: string;
  sourceType?: string;
  ownerSubLogin?: string;
  externalStrategyId?: string;
  canonicalStrategyId?: string;
  externalStrategyVersion?: string;
  configVersion?: number;
}

export interface RouteASignalEligibilitySuccess {
  eligible: true;
  strategyId: string;
  strategyName: string;
  approvalStatus: 'APPROVED';
  approvalEvidenceRef: string | null;
  configHash: string;
  externalStrategyId: string;
  canonicalStrategyId: string;
  externalStrategyVersion: string;
  configVersion: number;
  ownerSubLogin: string;
  sourceId: string;
  sourceType: string | null;
}

export interface RouteASignalEligibilityBlocked {
  eligible: false;
  reasonCode: string;
  reasonMessage: string;
}

export type RouteASignalEligibilityResult =
  | RouteASignalEligibilitySuccess
  | RouteASignalEligibilityBlocked;

/**
 * Fail-closed local eligibility gate for Route A signal publication.
 *
 * A signal may only be persisted when the strategy is locally approved on the
 * current config hash AND has a registered canonical S6 mapping AND the input
 * source is mapped/active for that strategy AND the PAPER allowlist (when
 * configured) permits it. This never calls Kuber Alpha or any execution path.
 */
@Injectable()
export class RouteASignalEligibilityService {
  constructor(private readonly prisma: PrismaService) {}

  private get db(): any {
    return this.prisma as any;
  }

  private blocked(reasonCode: string, reasonMessage: string): RouteASignalEligibilityBlocked {
    return { eligible: false, reasonCode, reasonMessage };
  }

  private isConfiguredPaperSource(sourceId: string): boolean {
    const config = loadRouteAConfig(process.env);
    return config.sourceIds.includes(sourceId);
  }

  private classifyRouteASourceRow(
    row: any,
    sourceId: string,
    expectedOwner?: string | null,
  ): 'ACTIVE' | 'INACTIVE' | 'OWNER_MISMATCH' {
    if (!row || row.isEnabled !== true) return 'INACTIVE';
    if (String(row.status ?? '').toUpperCase() !== 'CONNECTED') return 'INACTIVE';
    const settings = row.settings && typeof row.settings === 'object' ? row.settings : {};
    const routeA = (settings as any).routeA;
    if (routeA && typeof routeA === 'object') {
      if (routeA.enabled !== true) return 'INACTIVE';
      const label = String(routeA.sourceId ?? '').trim() || String(row.id);
      if (label !== sourceId) return 'INACTIVE';
      const boundOwner = normalizeOwnerSubLogin(routeA.ownerSubLogin);
      if (expectedOwner && routeA.ownerSubLogin && boundOwner !== expectedOwner) {
        return 'OWNER_MISMATCH';
      }
      return 'ACTIVE';
    }
    // Legacy connections without a routeA binding: only their own id is active.
    return String(row.id) === sourceId ? 'ACTIVE' : 'INACTIVE';
  }

  private async classifyExternalSource(
    sourceId: string,
    expectedOwner?: string | null,
  ): Promise<'ACTIVE' | 'INACTIVE' | 'OWNER_MISMATCH'> {
    // Owner mismatch on an actual bound source row must fail closed even when
    // the source id is listed in the PAPER allowlist; the allowlist does not
    // override source ownership.
    const configuredPaperSource = this.isConfiguredPaperSource(sourceId);
    if (!this.db.externalSourceConnection?.findUnique) {
      return configuredPaperSource ? 'ACTIVE' : 'INACTIVE';
    }
    let ownerMismatch = false;
    const direct = await this.db.externalSourceConnection.findUnique({ where: { id: sourceId } }).catch(() => null);
    const directStatus = this.classifyRouteASourceRow(direct, sourceId, expectedOwner);
    if (directStatus === 'ACTIVE') return 'ACTIVE';
    if (directStatus === 'OWNER_MISMATCH') ownerMismatch = true;
    // Route A sourceId labels (settings.routeA.sourceId) may differ from the
    // connection row id; scan configured connections for a matching active label.
    if (this.db.externalSourceConnection?.findMany) {
      const rows = await this.db.externalSourceConnection.findMany({ where: { isEnabled: true } }).catch(() => []);
      for (const row of Array.isArray(rows) ? rows : []) {
        const settings = row?.settings && typeof row.settings === 'object' ? row.settings : {};
        const routeA = (settings as any)?.routeA;
        if (routeA && typeof routeA === 'object' && routeA.enabled === true) {
          const label = String(routeA.sourceId ?? '').trim() || String(row.id);
          if (label === sourceId) {
            const status = this.classifyRouteASourceRow(row, sourceId, expectedOwner);
            if (status === 'ACTIVE') return 'ACTIVE';
            if (status === 'OWNER_MISMATCH') ownerMismatch = true;
          }
        }
      }
    }
    if (ownerMismatch) return 'OWNER_MISMATCH';
    return configuredPaperSource ? 'ACTIVE' : 'INACTIVE';
  }

  async resolve(input: RouteASignalEligibilityInput): Promise<RouteASignalEligibilityResult> {
    const strategyId = String(input.strategyId ?? '').trim();
    if (!strategyId) {
      return this.blocked('ROUTE_A_STRATEGY_REQUIRED', 'strategyId is required');
    }
    const config = loadRouteAConfig(process.env);
    const approvalCtx = await resolveRouteAApprovalContext(this.db, strategyId);
    if (!approvalCtx) {
      return this.blocked('ROUTE_A_STRATEGY_NOT_FOUND', `Strategy ${strategyId} was not found`);
    }
    if (approvalCtx.approvalStatus !== 'APPROVED') {
      return this.blocked(
        'ROUTE_A_APPROVAL_REQUIRED',
        `Strategy release approval is ${approvalCtx.approvalStatus}; Route A signals require an APPROVED current-hash strategy.`,
      );
    }

    const mapping = this.db.routeAStrategyMapping?.findUnique
      ? await this.db.routeAStrategyMapping.findUnique({ where: { strategyId } })
      : null;
    if (!mapping) {
      return this.blocked(
        'ROUTE_A_MAPPING_REQUIRED',
        'No Route A strategy mapping (externalStrategyId/ownerSubLogin/sourceId) is configured for this strategy.',
      );
    }
    if (!mapping.ownerSubLogin) {
      return this.blocked('ROUTE_A_OWNER_MAPPING_REQUIRED', 'Route A mapping has no ownerSubLogin.');
    }
    const requestedOwner = input.ownerSubLogin
      ? normalizeOwnerSubLogin(input.ownerSubLogin)
      : null;
    if (input.ownerSubLogin && !requestedOwner) {
      return this.blocked('ROUTE_A_OWNER_INVALID', 'ownerSubLogin must match ^K[0-9]{2}-[0-9]{2}$.');
    }
    if (requestedOwner && requestedOwner !== String(mapping.ownerSubLogin).toUpperCase()) {
      return this.blocked(
        'ROUTE_A_OWNER_MISMATCH',
        `ownerSubLogin ${requestedOwner} does not match the mapped owner ${mapping.ownerSubLogin}.`,
      );
    }
    if (!mapping.canonicalStrategyId) {
      return this.blocked(
        'ROUTE_A_CANONICAL_MAPPING_REQUIRED',
        'Strategy has no canonical STR- id from S6 push yet; Route A signals require a registered canonical mapping.',
      );
    }
    if (!canonicalStrategyIdMatchesOwner(mapping.canonicalStrategyId, mapping.ownerSubLogin)) {
      return this.blocked(
        'ROUTE_A_CANONICAL_OWNER_MISMATCH',
        `Canonical strategy id ${mapping.canonicalStrategyId} does not belong to mapped owner ${mapping.ownerSubLogin}.`,
      );
    }
    if (input.externalStrategyId && String(input.externalStrategyId).trim() !== mapping.externalStrategyId) {
      return this.blocked(
        'ROUTE_A_EXTERNAL_STRATEGY_MISMATCH',
        `externalStrategyId ${input.externalStrategyId} does not match the mapping ${mapping.externalStrategyId}.`,
      );
    }
    if (
      input.canonicalStrategyId &&
      String(input.canonicalStrategyId).trim() !== String(mapping.canonicalStrategyId)
    ) {
      return this.blocked(
        'ROUTE_A_CANONICAL_STRATEGY_MISMATCH',
        `canonicalStrategyId ${input.canonicalStrategyId} does not match the mapping ${mapping.canonicalStrategyId}.`,
      );
    }
    const mappedConfigVersion =
      mapping.configVersion === null || mapping.configVersion === undefined
        ? null
        : Number(mapping.configVersion);
    if (!Number.isInteger(mappedConfigVersion) || (mappedConfigVersion as number) < 1) {
      return this.blocked(
        'ROUTE_A_CONFIG_VERSION_REQUIRED',
        'Route A mapping has no registered configVersion from S6 push.',
      );
    }
    if (input.configVersion !== undefined && input.configVersion !== mappedConfigVersion) {
      return this.blocked(
        'ROUTE_A_CONFIG_VERSION_MISMATCH',
        `configVersion ${input.configVersion} does not match the mapped configVersion ${mappedConfigVersion}.`,
      );
    }
    const expectedVersion = String(
      mapping.lastPushedVersion || approvalCtx.strategy.version || '1.0.0',
    );
    if (input.externalStrategyVersion && String(input.externalStrategyVersion).trim() !== expectedVersion) {
      return this.blocked(
        'ROUTE_A_VERSION_MISMATCH',
        `externalStrategyVersion ${input.externalStrategyVersion} does not match the mapped version ${expectedVersion}.`,
      );
    }

    const sourceId = String(input.sourceId ?? '').trim();
    if (!sourceId) {
      return this.blocked('ROUTE_A_SOURCE_REQUIRED', 'sourceId is required for a Route A signal.');
    }
    if (!mapping.sourceId) {
      return this.blocked(
        'ROUTE_A_SOURCE_MAPPING_REQUIRED',
        'Route A strategy mapping has no sourceId; bind the source before emitting signals.',
      );
    }
    if (String(mapping.sourceId).trim() !== sourceId) {
      return this.blocked(
        'ROUTE_A_SOURCE_MISMATCH',
        `sourceId ${sourceId} does not match the strategy mapping sourceId ${mapping.sourceId}.`,
      );
    }
    const sourceOwner = String(mapping.ownerSubLogin).toUpperCase();
    const sourceState = await this.classifyExternalSource(sourceId, sourceOwner);
    if (sourceState === 'OWNER_MISMATCH') {
      return this.blocked(
        'ROUTE_A_SOURCE_OWNER_MISMATCH',
        `Input source ${sourceId} binding ownerSubLogin does not match the mapped owner ${sourceOwner}.`,
      );
    }
    if (sourceState !== 'ACTIVE') {
      return this.blocked(
        'ROUTE_A_SOURCE_NOT_ACTIVE',
        `Input source ${sourceId} is not active (not a configured PAPER source and not a CONNECTED enabled external source with a matching owner binding).`,
      );
    }

    const allowlist = config.paperStrategyAllowlist;
    if (allowlist.length > 0) {
      const variants = new Set([
        strategyId,
        String(mapping.externalStrategyId),
        String(mapping.canonicalStrategyId),
      ]);
      if (!allowlist.some((item) => variants.has(item))) {
        return this.blocked(
          'ROUTE_A_STRATEGY_NOT_ALLOWLISTED',
          'Strategy is not present in ROUTE_A_PAPER_STRATEGY_ALLOWLIST.',
        );
      }
    }

    return {
      eligible: true,
      strategyId,
      strategyName: String(approvalCtx.strategy.name ?? '').trim(),
      approvalStatus: 'APPROVED',
      approvalEvidenceRef: approvalCtx.approvalEvidenceRef,
      configHash: approvalCtx.configHash,
      externalStrategyId: String(mapping.externalStrategyId),
      canonicalStrategyId: String(mapping.canonicalStrategyId),
      externalStrategyVersion: expectedVersion,
      configVersion: mappedConfigVersion as number,
      ownerSubLogin: String(mapping.ownerSubLogin).toUpperCase(),
      sourceId,
      sourceType: input.sourceType ? String(input.sourceType).trim().toUpperCase() : null,
    };
  }
}
