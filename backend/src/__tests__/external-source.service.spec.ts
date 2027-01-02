import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ExternalSourceService } from '../modules/external-source/external-source.service';

const SEALED = 'v1.1.aXY.aXRhZy5hYmNk.YS1jaXBoZXJ0ZXh0';

function sourceRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'source-1',
    name: 'Aalap',
    provider: 'AALAP',
    apiBaseUrl: 'https://api.aalap.example',
    authType: 'API_KEY',
    credentialCipher: SEALED,
    credentialKeyVersion: 1,
    credentialRotatedAt: new Date('2026-12-14T08:00:00Z'),
    clientId: null,
    username: null,
    settings: { endpoints: { test: { path: '/health' } } },
    status: 'DISCONNECTED',
    isEnabled: true,
    lastSuccessAt: null,
    lastSyncAt: null,
    lastErrorAt: null,
    lastErrorCode: null,
    lastErrorMessage: null,
    createdById: null,
    createdAt: new Date('2026-12-14T08:00:00Z'),
    updatedAt: new Date('2026-12-14T08:00:00Z'),
    ...overrides,
  };
}

function buildPrisma() {
  const prisma: any = {
    externalSourceConnection: {
      findUnique: vi.fn(async () => sourceRow()),
      findMany: vi.fn(async () => []),
      create: vi.fn(async ({ data }: any) => ({ ...sourceRow(), ...data })),
      update: vi.fn(async ({ data }: any) => ({ ...sourceRow(), ...data })),
      delete: vi.fn(async () => sourceRow()),
    },
    externalStrategyCatalog: {
      findUnique: vi.fn(async () => null),
      create: vi.fn(async ({ data }: any) => ({ id: 'catalog-new', ...data })),
      update: vi.fn(async ({ data }: any) => ({ id: 'catalog-existing', ...data })),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
  };
  prisma.$transaction = vi.fn(async (fn: any) => fn(prisma));
  return prisma;
}

function buildAdapter() {
  return {
    testConnection: vi.fn(async () => ({
      ok: true,
      message: 'connection succeeded',
      statusCode: 200,
      latencyMs: 12,
      checkedAt: '2026-12-14T09:00:00.000Z',
    })),
    listStrategies: vi.fn(async () => ({
      complete: false,
      strategies: [
        {
          externalStrategyId: 'IV-SPREAD',
          name: 'IV Spread',
          description: null,
          strategyType: 'IV_SPREAD',
          legStructure: [{ action: 'SELL', side: 'CE' }],
          providerStatus: 'ACTIVE',
          isTradable: true,
          providerUpdatedAt: null,
        },
      ],
    })),
  } as any;
}

describe('external source service (Part 3.1 / 3.2)', () => {
  let prisma: any;
  let vault: any;
  let adapter: any;
  let contexts: any;
  let service: ExternalSourceService;

  beforeEach(() => {
    prisma = buildPrisma();
    vault = {
      seal: vi.fn(() => ({ cipher: SEALED, keyVersion: 1 })),
      open: vi.fn(() => ({ apiKey: 'secret' })),
      needsRotation: vi.fn(() => false),
    };
    adapter = buildAdapter();
    contexts = {
      load: vi.fn(async () => ({
        source: sourceRow(),
        settings: { endpoints: { test: { path: '/health' } } },
        credentials: { apiKey: 'secret' },
        ctx: {},
      })),
    };
    service = new ExternalSourceService(prisma, vault, adapter, contexts);
  });

  it('seals credentials at registration and never returns the ciphertext', async () => {
    prisma.externalSourceConnection.findUnique.mockResolvedValueOnce(null);

    const created = await service.create(
      {
        name: 'Aalap',
        provider: 'aalap',
        apiBaseUrl: 'https://api.aalap.example',
        authType: 'API_KEY',
        credentials: { apiKey: 'secret' },
        settings: { endpoints: { test: { path: '/health' } } },
      },
      'user-1',
    );

    expect(vault.seal).toHaveBeenCalledWith({ apiKey: 'secret' }, expect.any(String));
    expect(created.provider).toBe('AALAP');
    expect(created.credential).toMatchObject({ configured: true, keyVersion: 1 });
    expect(JSON.stringify(created)).not.toContain(SEALED);
    expect(created).not.toHaveProperty('credentialCipher');
  });

  it('rejects a connection whose auth type has no matching credential', async () => {
    await expect(
      service.create({
        name: 'Aalap',
        provider: 'AALAP',
        apiBaseUrl: 'https://api.aalap.example',
        authType: 'API_KEY',
        credentials: { username: 'u', password: 'p' },
      }),
    ).rejects.toThrowError(/requires credential field\(s\): apiKey/);
  });

  it('rejects a settings typo instead of failing later at market open', async () => {
    await expect(
      service.create({
        name: 'Aalap',
        provider: 'AALAP',
        apiBaseUrl: 'https://api.aalap.example',
        authType: 'NONE',
        settings: { endpoints: { listStrategies: { path: '' } }, timeoutMs: 5 },
      }),
    ).rejects.toThrowError(/invalid settings/);
  });

  it('rejects a non-http base url', async () => {
    await expect(
      service.create({
        name: 'Aalap',
        provider: 'AALAP',
        apiBaseUrl: 'ftp://api.aalap.example',
        authType: 'NONE',
      }),
    ).rejects.toThrowError(/http or https/);
  });

  it('reports a duplicate provider + name as a conflict', async () => {
    prisma.externalSourceConnection.findUnique.mockResolvedValueOnce({ id: 'existing' });

    await expect(
      service.create({
        name: 'Aalap',
        provider: 'AALAP',
        apiBaseUrl: 'https://api.aalap.example',
        authType: 'API_KEY',
        credentials: { apiKey: 'secret' },
      }),
    ).rejects.toThrowError(/already exists/);
  });

  it('marks the source CONNECTED after a successful test', async () => {
    const result = await service.testConnection('source-1');

    expect(result.ok).toBe(true);
    expect(prisma.externalSourceConnection.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'CONNECTED', lastErrorCode: null }),
      }),
    );
  });

  it('distinguishes an authentication failure from a generic connection error', async () => {
    adapter.testConnection.mockResolvedValueOnce({
      ok: false,
      code: 'EXTERNAL-SRC-AUTH-FAILED',
      message: 'provider rejected the credentials (HTTP 401)',
      statusCode: 401,
      checkedAt: '2026-12-14T09:00:00.000Z',
    });

    await service.testConnection('source-1');

    expect(prisma.externalSourceConnection.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'AUTH_FAILED',
          lastErrorCode: 'EXTERNAL-SRC-AUTH-FAILED',
        }),
      }),
    );
  });

  it('upserts the discovered catalog and retires only when the list is complete', async () => {
    const result = await service.syncCatalog('source-1');

    expect(result).toMatchObject({ created: 1, updated: 0, retired: 0, complete: false });
    expect(prisma.externalStrategyCatalog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        sourceId: 'source-1',
        externalStrategyId: 'IV-SPREAD',
        name: 'IV Spread',
      }),
    });
    expect(prisma.externalStrategyCatalog.updateMany).not.toHaveBeenCalled();
  });

  it('retires missing strategies when the provider list is complete', async () => {
    adapter.listStrategies.mockResolvedValueOnce({
      complete: true,
      strategies: [
        {
          externalStrategyId: 'IV-SPREAD',
          name: 'IV Spread',
          description: null,
          strategyType: null,
          legStructure: null,
          providerStatus: 'ACTIVE',
          isTradable: true,
          providerUpdatedAt: null,
        },
      ],
    });

    const result = await service.syncCatalog('source-1');

    expect(result.retired).toBe(1);
    expect(prisma.externalStrategyCatalog.updateMany).toHaveBeenCalledWith({
      where: {
        sourceId: 'source-1',
        externalStrategyId: { notIn: ['IV-SPREAD'] },
        isTradable: true,
      },
      data: { isTradable: false, providerStatus: 'MISSING' },
    });
  });

  it('records the failure and returns a 502 when the provider cannot be reached', async () => {
    adapter.listStrategies.mockRejectedValueOnce(
      Object.assign(new Error('could not reach the provider'), {
        code: 'EXTERNAL-SRC-UNREACHABLE',
        name: 'ProviderContractError',
      }),
    );

    await expect(service.syncCatalog('source-1')).rejects.toThrowError(/EXTERNAL-SRC-SYNC-FAILED/);
    expect(prisma.externalSourceConnection.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'ERROR',
          lastErrorCode: 'EXTERNAL-SRC-SYNC-FAILED',
        }),
      }),
    );
  });

  it('disables a source so it stops accepting signals', async () => {
    const result = await service.setEnabled('source-1', false);

    expect(prisma.externalSourceConnection.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isEnabled: false, status: 'DISABLED' } }),
    );
    expect(result.isEnabled).toBe(false);
  });

  it('refuses to delete a source that already has configuration history', async () => {
    prisma.externalSourceConnection.findUnique.mockResolvedValueOnce({
      ...sourceRow(),
      _count: { catalog: 2, mappings: 3, ruleTemplates: 1 },
    });

    await expect(service.remove('source-1')).rejects.toThrowError(/disable it instead/);
    expect(prisma.externalSourceConnection.delete).not.toHaveBeenCalled();
  });
});
