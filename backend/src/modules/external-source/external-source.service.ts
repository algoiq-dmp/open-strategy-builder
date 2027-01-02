import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  ExternalAuthType,
  ExternalSourceConnection,
  ExternalSourceStatus,
  Prisma,
} from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../common/prisma.service';
import {
  CredentialVaultService,
  envelopeKeyVersion,
  redactSecrets,
} from './credential-vault.service';
import { PROVIDER_ADAPTER, ProviderAdapter } from './provider-adapters/provider-adapter';
import { ProviderContractError } from './provider-adapters/provider-adapter';
import {
  ProviderContextService,
  assertCredentialsComplete,
  pickCredentials,
} from './provider-context.service';
import { readProviderSettings, validateProviderSettings } from './provider-settings';
import { resolveRouteABinding } from './route-a-binding';

/**
 * Sprint 22 — Part 3.1 connection management and Part 3.2 strategy discovery.
 *
 * Every write here either seals a credential, tests a documented endpoint, or
 * synchronises a catalog. Nothing invents a provider endpoint: if the operator
 * has not configured the endpoint path, the operation says so instead of
 * guessing a URL.
 */

export interface PublicExternalSource {
  id: string;
  name: string;
  provider: string;
  apiBaseUrl: string;
  authType: ExternalAuthType;
  clientId: string | null;
  username: string | null;
  settings: Record<string, unknown>;
  status: ExternalSourceStatus;
  isEnabled: boolean;
  lastSuccessAt: Date | null;
  lastSyncAt: Date | null;
  lastErrorAt: Date | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  credential: {
    configured: boolean;
    keyVersion: number | null;
    rotatedAt: Date | null;
    rotationDue: boolean | null;
  };
  catalogSize?: number;
  mappedStrategies?: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateExternalSourceInput {
  name: string;
  provider: string;
  apiBaseUrl: string;
  authType: ExternalAuthType;
  credentials?: Record<string, unknown>;
  clientId?: string;
  username?: string;
  settings?: Record<string, unknown>;
  isEnabled?: boolean;
}

export interface UpdateExternalSourceInput {
  name?: string;
  provider?: string;
  apiBaseUrl?: string;
  authType?: ExternalAuthType;
  clientId?: string | null;
  username?: string | null;
  settings?: Record<string, unknown>;
  isEnabled?: boolean;
}

export interface SyncCatalogResult {
  sourceId: string;
  created: number;
  updated: number;
  retired: number;
  complete: boolean;
  strategies: Array<{ externalStrategyId: string; name: string; isTradable: boolean }>;
  syncedAt: Date;
}

import { assertSafeProviderUrl } from './url-safety';

@Injectable()
export class ExternalSourceService {
  private readonly logger = new Logger(ExternalSourceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly vault: CredentialVaultService,
    @Inject(PROVIDER_ADAPTER) private readonly adapter: ProviderAdapter,
    private readonly contexts: ProviderContextService,
  ) {}

  async list(): Promise<PublicExternalSource[]> {
    const sources = await this.prisma.externalSourceConnection.findMany({
      orderBy: { name: 'asc' },
      include: {
        _count: { select: { catalog: true, mappings: true } },
      },
    });
    return sources.map((source) =>
      this.toPublic(source, {
        catalogSize: source._count.catalog,
        mappedStrategies: source._count.mappings,
      }),
    );
  }

  async findOne(id: string): Promise<PublicExternalSource> {
    const source = await this.prisma.externalSourceConnection.findUnique({
      where: { id },
      include: { _count: { select: { catalog: true, mappings: true } } },
    });
    if (!source) throw new NotFoundException(`external source ${id} not found`);
    return this.toPublic(source, {
      catalogSize: source._count.catalog,
      mappedStrategies: source._count.mappings,
    });
  }

  async create(input: CreateExternalSourceInput, userId?: string): Promise<PublicExternalSource> {
    const name = input.name?.trim();
    if (!name) throw new BadRequestException('name is required');
    const provider = input.provider?.trim().toUpperCase();
    if (!provider) throw new BadRequestException('provider is required');
    await assertSafeProviderUrl(input.apiBaseUrl, 'apiBaseUrl');

    const settings = input.settings ?? {};
    const settingsErrors = validateProviderSettings(settings);
    if (settingsErrors.length > 0) {
      throw new BadRequestException(`invalid settings: ${settingsErrors.join('; ')}`);
    }

    const credentials = input.credentials ? pickCredentials(input.credentials) : {};
    assertCredentialsComplete(input.authType, credentials, input.clientId ?? null);

    const existing = await this.prisma.externalSourceConnection.findUnique({
      where: { provider_name: { provider, name } },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(`an external source named "${name}" for ${provider} already exists`);
    }

    // The row id is generated here, not by the database default, because it is
    // the GCM associated data: credentials are sealed to the id they belong to.
    const id = randomUUID();
    const sealed = this.vault.seal(credentials, id);

    const created = await this.prisma.externalSourceConnection.create({
      data: {
        id,
        name,
        provider,
        apiBaseUrl: input.apiBaseUrl.trim(),
        authType: input.authType,
        credentialCipher: sealed.cipher,
        credentialKeyVersion: sealed.keyVersion,
        credentialRotatedAt: new Date(),
        clientId: input.clientId ?? null,
        username: input.username ?? null,
        settings: settings as Prisma.InputJsonValue,
        isEnabled: input.isEnabled ?? true,
        status: input.isEnabled === false ? ExternalSourceStatus.DISABLED : ExternalSourceStatus.DISCONNECTED,
        createdById: userId ?? null,
      },
    });

    this.logger.log(`external source ${created.id} (${provider}/${name}) registered`);
    return this.toPublic(created);
  }

  async update(
    id: string,
    input: UpdateExternalSourceInput,
    _userId?: string,
  ): Promise<PublicExternalSource> {
    const current = await this.prisma.externalSourceConnection.findUnique({ where: { id } });
    if (!current) throw new NotFoundException(`external source ${id} not found`);

    if (input.apiBaseUrl !== undefined) {
      await assertSafeProviderUrl(input.apiBaseUrl, 'apiBaseUrl');
    }

    if (input.settings !== undefined) {
      const errors = validateProviderSettings(input.settings);
      if (errors.length > 0) {
        throw new BadRequestException(`invalid settings: ${errors.join('; ')}`);
      }
    }

    const provider = input.provider?.trim().toUpperCase() ?? current.provider;
    const name = input.name?.trim() ?? current.name;

    if (provider !== current.provider || name !== current.name) {
      const clash = await this.prisma.externalSourceConnection.findUnique({
        where: { provider_name: { provider, name } },
        select: { id: true },
      });
      if (clash && clash.id !== id) {
        throw new ConflictException(`an external source named "${name}" for ${provider} already exists`);
      }
    }

    const status =
      input.isEnabled === false
        ? ExternalSourceStatus.DISABLED
        : input.isEnabled === true && current.status === ExternalSourceStatus.DISABLED
          ? ExternalSourceStatus.DISCONNECTED
          : current.status;

    const updated = await this.prisma.externalSourceConnection.update({
      where: { id },
      data: {
        name,
        provider,
        apiBaseUrl: input.apiBaseUrl?.trim(),
        authType: input.authType,
        clientId: input.clientId === undefined ? undefined : input.clientId,
        username: input.username === undefined ? undefined : input.username,
        settings:
          input.settings === undefined
            ? undefined
            : (input.settings as Prisma.InputJsonValue),
        isEnabled: input.isEnabled ?? current.isEnabled,
        status,
      },
    });

    return this.toPublic(updated);
  }

  /**
   * Rotates the sealed credential envelope. The previous secret is replaced in
   * place; the key version advances with whichever key is currently active.
   */
  async rotateCredentials(
    id: string,
    rawCredentials: Record<string, unknown>,
    _userId?: string,
  ): Promise<PublicExternalSource> {
    const source = await this.prisma.externalSourceConnection.findUnique({ where: { id } });
    if (!source) throw new NotFoundException(`external source ${id} not found`);

    const credentials = pickCredentials(rawCredentials);
    assertCredentialsComplete(source.authType, credentials, source.clientId);

    const sealed = this.vault.seal(credentials, source.id);
    const updated = await this.prisma.externalSourceConnection.update({
      where: { id },
      data: {
        credentialCipher: sealed.cipher,
        credentialKeyVersion: sealed.keyVersion,
        credentialRotatedAt: new Date(),
        lastErrorAt: null,
        lastErrorCode: null,
        lastErrorMessage: null,
        status:
          source.status === ExternalSourceStatus.DISABLED
            ? ExternalSourceStatus.DISABLED
            : ExternalSourceStatus.DISCONNECTED,
      },
    });

    this.logger.log(
      `credentials rotated for external source ${id} (key version ${sealed.keyVersion})`,
    );
    return this.toPublic(updated);
  }

  /** Part 12 — source-level enable/disable. A disabled source accepts no signals. */
  async setEnabled(id: string, enabled: boolean, _userId?: string): Promise<PublicExternalSource> {
    const source = await this.prisma.externalSourceConnection.findUnique({ where: { id } });
    if (!source) throw new NotFoundException(`external source ${id} not found`);

    const updated = await this.prisma.externalSourceConnection.update({
      where: { id },
      data: {
        isEnabled: enabled,
        status: enabled
          ? source.status === ExternalSourceStatus.DISABLED
            ? ExternalSourceStatus.DISCONNECTED
            : source.status
          : ExternalSourceStatus.DISABLED,
      },
    });

    this.logger.log(`external source ${id} ${enabled ? 'enabled' : 'disabled'}`);
    return this.toPublic(updated);
  }

  /**
   * Deletes a configuration connection only while it has no discovered catalog,
   * mappings or reusable rule templates. Stage 2 retired runtime signals and
   * instances (they belong to Kuber Alpha), so configuration history is the
   * retained audit trail and the correct action is disable, not delete.
   */
  async remove(id: string): Promise<{ deleted: true; id: string }> {
    const source = await this.prisma.externalSourceConnection.findUnique({
      where: { id },
      include: { _count: { select: { catalog: true, mappings: true, ruleTemplates: true } } },
    });
    if (!source) throw new NotFoundException(`external source ${id} not found`);

    if (
      source._count.catalog > 0 ||
      source._count.mappings > 0 ||
      source._count.ruleTemplates > 0
    ) {
      throw new ConflictException(
        `external source ${id} has ${source._count.catalog} catalog item(s), ${source._count.mappings} mapping(s) and ${source._count.ruleTemplates} rule template(s); ` +
          'disable it instead of deleting the configuration history',
      );
    }

    await this.prisma.externalSourceConnection.delete({ where: { id } });
    return { deleted: true, id };
  }

  /** Part 3.1 — connection test against the provider's documented health endpoint. */
  /**
   * Route A (Sprint 4): read/update the non-secret source binding stored in
   * settings.routeA. Credentials remain sealed in the vault and are never
   * returned here.
   */
  async getRouteABinding(id: string) {
    const source = await this.prisma.externalSourceConnection.findUnique({ where: { id } });
    if (!source) throw new NotFoundException(`external source ${id} not found`);
    return {
      sourceConnectionId: source.id,
      provider: source.provider,
      status: source.status,
      isEnabled: source.isEnabled,
      binding: resolveRouteABinding(source),
    };
  }

  async updateRouteABinding(
    id: string,
    input: {
      enabled?: boolean;
      sourceId?: string;
      sourceType?: string;
      ownerSubLogin?: string;
      strategyAllowlist?: string[];
      paperTestSource?: boolean;
      pollingEnabled?: boolean;
      executionDefaults?: Record<string, unknown>;
    },
    _userId?: string,
  ) {
    const current = await this.prisma.externalSourceConnection.findUnique({ where: { id } });
    if (!current) throw new NotFoundException(`external source ${id} not found`);
    const settings = readProviderSettings(current.settings);
    const nextRouteA: Record<string, unknown> = { ...(settings.routeA ?? {}) };
    for (const key of [
      'enabled',
      'sourceId',
      'sourceType',
      'ownerSubLogin',
      'strategyAllowlist',
      'paperTestSource',
      'pollingEnabled',
      'executionDefaults',
    ] as const) {
      const value = (input as any)[key];
      if (value === undefined) continue;
      if (key === 'sourceId' || key === 'sourceType' || key === 'ownerSubLogin') {
        const trimmed = String(value).trim();
        if (trimmed) nextRouteA[key] = trimmed;
        else delete nextRouteA[key];
      } else if (key === 'strategyAllowlist') {
        const list = Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : [];
        if (list.length > 0) nextRouteA[key] = list;
        else delete nextRouteA[key];
      } else if (key === 'executionDefaults') {
        if (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0) {
          nextRouteA[key] = value;
        } else {
          delete nextRouteA[key];
        }
      } else {
        nextRouteA[key] = Boolean(value);
      }
    }
    const nextSettings = { ...settings, routeA: nextRouteA };
    const errors = validateProviderSettings(nextSettings);
    if (errors.length > 0) {
      throw new BadRequestException(`invalid Route A source binding: ${errors.join('; ')}`);
    }
    const updated = await this.prisma.externalSourceConnection.update({
      where: { id },
      data: { settings: nextSettings as unknown as Prisma.InputJsonValue },
    });
    return {
      sourceConnectionId: updated.id,
      provider: updated.provider,
      status: updated.status,
      isEnabled: updated.isEnabled,
      binding: resolveRouteABinding(updated),
    };
  }

  async testConnection(id: string, _userId?: string) {
    const loaded = await this.contexts.load(id);
    const result = await this.adapter.testConnection(loaded.ctx);

    const status = result.ok
      ? ExternalSourceStatus.CONNECTED
      : result.code === 'EXTERNAL-SRC-AUTH-FAILED'
        ? ExternalSourceStatus.AUTH_FAILED
        : ExternalSourceStatus.ERROR;

    const updated = await this.prisma.externalSourceConnection.update({
      where: { id },
      data: {
        status: loaded.source.isEnabled ? status : ExternalSourceStatus.DISABLED,
        lastSuccessAt: result.ok ? new Date() : loaded.source.lastSuccessAt,
        lastErrorAt: result.ok ? null : new Date(),
        lastErrorCode: result.ok ? null : (result.code ?? 'EXTERNAL-SRC-CONNECTION-FAILED'),
        lastErrorMessage: result.ok ? null : result.message,
      },
    });

    return { ...result, source: this.toPublic(updated) };
  }

  /** Part 3.2 — retrieve the provider's strategy catalog. */
  async syncCatalog(id: string, _userId?: string): Promise<SyncCatalogResult> {
    const loaded = await this.contexts.load(id);
    if (!loaded.source.isEnabled) {
      throw new BadRequestException('source is disabled; enable it before syncing its catalog');
    }

    let result;
    try {
      result = await this.adapter.listStrategies(loaded.ctx);
    } catch (error) {
      await this.recordFailure(id, error);
      throw this.toHttpError(error);
    }

    const syncedAt = new Date();
    let created = 0;
    let updated = 0;
    let retired = 0;

    await this.prisma.$transaction(async (tx) => {
      for (const strategy of result.strategies) {
        const existing = await tx.externalStrategyCatalog.findUnique({
          where: {
            sourceId_externalStrategyId: {
              sourceId: id,
              externalStrategyId: strategy.externalStrategyId,
            },
          },
          select: { id: true },
        });

        const data = {
          name: strategy.name,
          description: strategy.description,
          strategyType: strategy.strategyType,
          legStructure:
            strategy.legStructure === null
              ? Prisma.DbNull
              : (strategy.legStructure as Prisma.InputJsonValue),
          providerStatus: strategy.providerStatus,
          isTradable: strategy.isTradable,
          providerUpdatedAt: strategy.providerUpdatedAt,
          lastSyncedAt: syncedAt,
        };

        if (existing) {
          await tx.externalStrategyCatalog.update({ where: { id: existing.id }, data });
          updated += 1;
        } else {
          await tx.externalStrategyCatalog.create({
            data: {
              ...data,
              sourceId: id,
              externalStrategyId: strategy.externalStrategyId,
              firstSeenAt: syncedAt,
            },
          });
          created += 1;
        }
      }

      // Only retire when the provider's response is provably complete; a page of
      // results must never mark the rest of the catalog untradable.
      if (result.complete) {
        const seen = result.strategies.map((strategy) => strategy.externalStrategyId);
        const retireResult = await tx.externalStrategyCatalog.updateMany({
          where: {
            sourceId: id,
            externalStrategyId: { notIn: seen },
            isTradable: true,
          },
          data: { isTradable: false, providerStatus: 'MISSING' },
        });
        retired = retireResult.count;
      }

      await tx.externalSourceConnection.update({
        where: { id },
        data: {
          lastSyncAt: syncedAt,
          lastSuccessAt: syncedAt,
          status: ExternalSourceStatus.CONNECTED,
          lastErrorAt: null,
          lastErrorCode: null,
          lastErrorMessage: null,
        },
      });
    }, { timeout: 30_000 });

    this.logger.log(
      `catalog sync for external source ${id}: ${created} created, ${updated} updated, ${retired} retired`,
    );

    return {
      sourceId: id,
      created,
      updated,
      retired,
      complete: result.complete,
      strategies: result.strategies.map((strategy) => ({
        externalStrategyId: strategy.externalStrategyId,
        name: strategy.name,
        isTradable: strategy.isTradable,
      })),
      syncedAt,
    };
  }

  async getCatalog(id: string, onlyTradable = false) {
    const source = await this.prisma.externalSourceConnection.findUnique({ where: { id } });
    if (!source) throw new NotFoundException(`external source ${id} not found`);

    const catalog = await this.prisma.externalStrategyCatalog.findMany({
      where: { sourceId: id, ...(onlyTradable ? { isTradable: true } : {}) },
      orderBy: { name: 'asc' },
      include: { mappings: { where: { isActive: true }, select: { ruleTemplateId: true } } },
    });

    return catalog.map((entry) => ({
      id: entry.id,
      externalStrategyId: entry.externalStrategyId,
      name: entry.name,
      description: entry.description,
      strategyType: entry.strategyType,
      legStructure: entry.legStructure,
      providerStatus: entry.providerStatus,
      isTradable: entry.isTradable,
      providerUpdatedAt: entry.providerUpdatedAt,
      lastSyncedAt: entry.lastSyncedAt,
      firstSeenAt: entry.firstSeenAt,
      ruleTemplateId: entry.mappings[0]?.ruleTemplateId ?? null,
      isMapped: entry.mappings.length > 0,
    }));
  }

  private async recordFailure(id: string, error: unknown): Promise<void> {
    const code =
      error instanceof ProviderContractError ? error.code : 'EXTERNAL-SRC-SYNC-FAILED';
    const message = error instanceof Error ? error.message : 'sync failed';
    const authFailure = code === 'EXTERNAL-SRC-AUTH-FAILED';

    await this.prisma.externalSourceConnection
      .update({
        where: { id },
        data: {
          status: authFailure ? ExternalSourceStatus.AUTH_FAILED : ExternalSourceStatus.ERROR,
          lastErrorAt: new Date(),
          lastErrorCode: code,
          lastErrorMessage: message.slice(0, 500),
        },
      })
      .catch(() => undefined);

    this.logger.warn(`external source ${id} failure ${code}: ${message}`);
  }

  private toHttpError(error: unknown): Error {
    const code = error instanceof ProviderContractError ? error.code : 'EXTERNAL-SRC-SYNC-FAILED';
    const message = error instanceof Error ? error.message : 'provider request failed';
    if (
      code === 'EXTERNAL-SRC-ENDPOINT-NOT-CONFIGURED' ||
      code === 'EXTERNAL-SRC-CATALOG-INVALID' ||
      // a missing connector credential is our configuration problem, not an upstream fault
      code === 'EXTERNAL-SRC-AALAP-BYPASS-MISSING'
    ) {
      return new BadRequestException(`${code}: ${message}`);
    }
    return new BadGatewayException(`${code}: ${message}`);
  }

  toPublic(
    source: ExternalSourceConnection,
    counts?: { catalogSize?: number; mappedStrategies?: number },
  ): PublicExternalSource {
    let rotationDue: boolean | null = null;
    if (source.credentialCipher) {
      try {
        rotationDue = this.vault.needsRotation(source.credentialCipher);
      } catch {
        rotationDue = null;
      }
    }

    return {
      id: source.id,
      name: source.name,
      provider: source.provider,
      apiBaseUrl: source.apiBaseUrl,
      authType: source.authType,
      clientId: source.clientId,
      username: source.username,
      settings: (redactSecrets(readProviderSettings(source.settings)) ?? {}) as Record<string, unknown>,
      status: source.status,
      isEnabled: source.isEnabled,
      lastSuccessAt: source.lastSuccessAt,
      lastSyncAt: source.lastSyncAt,
      lastErrorAt: source.lastErrorAt,
      lastErrorCode: source.lastErrorCode,
      lastErrorMessage: source.lastErrorMessage,
      credential: {
        configured: Boolean(source.credentialCipher),
        keyVersion: envelopeKeyVersion(source.credentialCipher),
        rotatedAt: source.credentialRotatedAt,
        rotationDue,
      },
      ...counts,
      createdAt: source.createdAt,
      updatedAt: source.updatedAt,
    };
  }
}
