import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import { RuleTemplateService } from '../modules/external-source/rule-template.service';

function buildPrisma() {
  const prisma: any = {
    strategyRuleTemplate: {
      create: vi.fn(async ({ data }: any) => ({
        id: 'template-1',
        ...data,
        createdAt: new Date('2026-12-14T09:00:00Z'),
        updatedAt: new Date('2026-12-14T09:00:00Z'),
      })),
      findUnique: vi.fn(async () => null),
      update: vi.fn(async ({ data }: any) => ({
        id: 'template-1',
        templateCode: 'ALP-IV-TEMPLATE-001',
        name: data.name ?? 'Aalap IV Spread Conservative',
        description: null,
        creationMode: 'EXTERNAL_SOURCE',
        sourceId: 'source-1',
        externalStrategyId: 'IV-SPREAD',
        baseStrategyId: null,
        baseStrategyVersion: null,
        status: data.status ?? 'ACTIVE',
        configVersion: data.configVersion ?? 1,
        riskConfig: data.riskConfig,
        isActive: data.isActive ?? true,
        createdAt: new Date('2026-12-14T09:00:00Z'),
        updatedAt: new Date('2026-12-14T10:00:00Z'),
      })),
    },
    strategyRuleTemplateVersion: {
      create: vi.fn(async ({ data }: any) => ({ id: `version-${data.version}`, ...data })),
      findMany: vi.fn(async () => []),
    },
    externalStrategyCatalog: {
      findUnique: vi.fn(async () => ({ id: 'catalog-1' })),
    },
    externalSourceConnection: {
      findUnique: vi.fn(async () => ({ provider: 'AALAP' })),
    },
  };
  prisma.$transaction = vi.fn(async (fn: any) => fn(prisma));
  return prisma;
}

const VALID_RISK = { overallStopLoss: 5000, overallTarget: 8000, maxDailyLoss: 25000 };

describe('rule template service (Part 3.3 configure once)', () => {
  let prisma: ReturnType<typeof buildPrisma>;
  let service: RuleTemplateService;

  beforeEach(() => {
    prisma = buildPrisma();
    service = new RuleTemplateService(prisma);
  });

  it('saves the reusable template with version 1 and its first snapshot', async () => {
    const template = await service.create(
      {
        templateCode: 'ALP-IV-TEMPLATE-001',
        name: 'Aalap IV Spread Conservative',
        sourceId: 'source-1',
        externalStrategyId: 'IV-SPREAD',
        riskConfig: VALID_RISK,
        description: 'configured once for every Aalap IV Spread signal',
      },
      'user-1',
    );

    expect(template.status).toBe('ACTIVE');
    expect(template.configVersion).toBe(1);
    expect(prisma.strategyRuleTemplateVersion.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ version: 1, changeNote: 'initial configuration' }),
    });
  });

  it('keeps a manual-mode template in DRAFT until it is approved', async () => {
    const template = await service.create({
      templateCode: 'MAN-001',
      name: 'Manual Iron Condor',
      creationMode: 'MANUAL',
      riskConfig: VALID_RISK,
    });

    expect(template.status).toBe('DRAFT');
  });

  it('refuses to save a template with no risk control', async () => {
    await expect(
      service.create({
        templateCode: 'BAD-001',
        name: 'Unlimited risk',
        sourceId: 'source-1',
        externalStrategyId: 'IV-SPREAD',
        riskConfig: { note: 'no limits' },
      }),
    ).rejects.toThrowError(/at least one risk control/);

    expect(prisma.strategyRuleTemplate.create).not.toHaveBeenCalled();
  });

  it('requires sourceId and externalStrategyId together', async () => {
    await expect(
      service.create({
        templateCode: 'HALF-001',
        name: 'Half configured',
        sourceId: 'source-1',
        riskConfig: VALID_RISK,
      }),
    ).rejects.toThrowError(/together or not at all/);
  });

  it('refuses to configure rules for a strategy that is not in the catalog', async () => {
    prisma.externalStrategyCatalog.findUnique.mockResolvedValueOnce(null);

    await expect(
      service.create({
        templateCode: 'ALP-001',
        name: 'Unknown strategy',
        sourceId: 'source-1',
        externalStrategyId: 'NOT-SYNCED',
        riskConfig: VALID_RISK,
      }),
    ).rejects.toThrowError(/not in the catalog/);
  });

  it('generates a readable code when none is supplied', async () => {
    const template = await service.create({
      name: 'IV Spread',
      sourceId: 'source-1',
      externalStrategyId: 'IV-SPREAD',
      riskConfig: VALID_RISK,
    });

    expect(template.templateCode).toBe('AAL-IV-SPREAD-001');
  });

  it('reports a duplicate template code as a conflict', async () => {
    prisma.strategyRuleTemplate.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('duplicate', {
        code: 'P2002',
        clientVersion: '6.0.1',
        meta: { target: ['templateCode'] },
      }),
    );

    await expect(
      service.create({
        templateCode: 'ALP-IV-TEMPLATE-001',
        name: 'Duplicate',
        riskConfig: VALID_RISK,
      }),
    ).rejects.toThrowError(/already exists/);
  });

  it('appends a new configuration version only when the risk rules change', async () => {
    prisma.strategyRuleTemplate.findUnique.mockResolvedValueOnce({
      id: 'template-1',
      templateCode: 'ALP-IV-TEMPLATE-001',
      name: 'Aalap IV Spread',
      description: null,
      creationMode: 'EXTERNAL_SOURCE',
      sourceId: 'source-1',
      externalStrategyId: 'IV-SPREAD',
      baseStrategyId: null,
      baseStrategyVersion: null,
      status: 'ACTIVE',
      configVersion: 2,
      riskConfig: VALID_RISK,
      isActive: true,
      createdById: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const updated = await service.update(
      'template-1',
      { riskConfig: { ...VALID_RISK, overallStopLoss: 4000 }, changeNote: 'tightened stop' },
      'user-1',
    );

    expect(updated.configVersion).toBe(3);
    expect(prisma.strategyRuleTemplateVersion.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ version: 3, changeNote: 'tightened stop' }),
    });
  });

  it('does not create a version when only the name changes', async () => {
    prisma.strategyRuleTemplate.findUnique.mockResolvedValueOnce({
      id: 'template-1',
      templateCode: 'ALP-IV-TEMPLATE-001',
      name: 'Old name',
      description: null,
      creationMode: 'EXTERNAL_SOURCE',
      sourceId: 'source-1',
      externalStrategyId: 'IV-SPREAD',
      baseStrategyId: null,
      baseStrategyVersion: null,
      status: 'ACTIVE',
      configVersion: 2,
      riskConfig: VALID_RISK,
      isActive: true,
      createdById: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await service.update('template-1', { name: 'New name' });

    expect(prisma.strategyRuleTemplateVersion.create).not.toHaveBeenCalled();
  });

  it('does not edit an archived template', async () => {
    prisma.strategyRuleTemplate.findUnique.mockResolvedValueOnce({
      id: 'template-1',
      status: 'ARCHIVED',
      configVersion: 1,
      riskConfig: VALID_RISK,
      name: 'Archived',
      templateCode: 'ALP-ARCH-001',
      isActive: false,
    });

    await expect(service.update('template-1', { name: 'nope' })).rejects.toThrowError(/archived/);
  });
});
