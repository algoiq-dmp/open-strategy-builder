import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ExternalMappingService } from '../modules/external-source/external-mapping.service';

const TEMPLATE = {
  id: 'template-1',
  templateCode: 'ALP-IV-TEMPLATE-001',
  name: 'Aalap IV Spread Conservative',
  description: null,
  creationMode: 'EXTERNAL_SOURCE',
  sourceId: 'source-1',
  externalStrategyId: 'IV-SPREAD',
  baseStrategyId: null,
  baseStrategyVersion: null,
  status: 'ACTIVE',
  configVersion: 1,
  riskConfig: {},
  isActive: true,
  createdById: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const MAPPING = {
  id: 'mapping-1',
  sourceId: 'source-1',
  externalStrategyId: 'IV-SPREAD',
  catalogId: 'catalog-1',
  ruleTemplateId: 'template-1',
  isActive: true,
  mappedById: null,
  mappedAt: new Date(),
  updatedAt: new Date(),
};

function buildPrisma() {
  return {
    externalSourceConnection: {
      findUnique: vi.fn(async () => ({ id: 'source-1', provider: 'AALAP', name: 'Aalap' })),
    },
    externalStrategyCatalog: {
      findUnique: vi.fn(async () => ({
        id: 'catalog-1',
        externalStrategyId: 'IV-SPREAD',
        name: 'IV Spread',
      })),
    },
    strategyRuleTemplate: {
      findUnique: vi.fn(async () => ({ ...TEMPLATE })),
    },
    externalStrategyMapping: {
      upsert: vi.fn(async ({ create }: any) => ({ ...MAPPING, ...create })),
      findUnique: vi.fn(async () => ({ ...MAPPING })),
      findMany: vi.fn(async () => []),
      update: vi.fn(async ({ data }: any) => ({ ...MAPPING, ...data })),
    },
  } as any;
}

describe('external strategy mapping (Part 3.4)', () => {
  let prisma: any;
  let service: ExternalMappingService;

  beforeEach(() => {
    prisma = buildPrisma();
    service = new ExternalMappingService(prisma);
  });

  it('binds a catalog strategy to a live template', async () => {
    const bound = await service.bind({
      sourceId: 'source-1',
      externalStrategyId: 'IV-SPREAD',
      ruleTemplateId: 'template-1',
      mappedById: 'user-1',
    });

    expect(bound.mapping.ruleTemplateId).toBe('template-1');
    expect(bound.template.templateCode).toBe('ALP-IV-TEMPLATE-001');
    expect(prisma.externalStrategyMapping.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { sourceId_externalStrategyId: { sourceId: 'source-1', externalStrategyId: 'IV-SPREAD' } },
      }),
    );
  });

  it('refuses to map a strategy that has not been synced', async () => {
    prisma.externalStrategyCatalog.findUnique.mockResolvedValueOnce(null);

    await expect(
      service.bind({
        sourceId: 'source-1',
        externalStrategyId: 'GHOST',
        ruleTemplateId: 'template-1',
      }),
    ).rejects.toThrowError(/not in the catalog/);
  });

  it('refuses to map a template that belongs to another source', async () => {
    prisma.strategyRuleTemplate.findUnique.mockResolvedValueOnce({
      ...TEMPLATE,
      sourceId: 'source-2',
    });

    await expect(
      service.bind({
        sourceId: 'source-1',
        externalStrategyId: 'IV-SPREAD',
        ruleTemplateId: 'template-1',
      }),
    ).rejects.toThrowError(/different external source/);
  });

  it('refuses to map a draft template', async () => {
    prisma.strategyRuleTemplate.findUnique.mockResolvedValueOnce({ ...TEMPLATE, status: 'DRAFT' });

    await expect(
      service.bind({
        sourceId: 'source-1',
        externalStrategyId: 'IV-SPREAD',
        ruleTemplateId: 'template-1',
      }),
    ).rejects.toThrowError(/only ACTIVE or APPROVED/);
  });

  it('reports NOT_FOUND when no mapping exists', async () => {
    prisma.externalStrategyMapping.findUnique.mockResolvedValueOnce(null);
    expect(await service.resolve('source-1', 'IV-SPREAD')).toEqual({ status: 'NOT_FOUND' });
  });

  it('resolves the live mapping and its template', async () => {
    const resolution = await service.resolve('source-1', 'IV-SPREAD');
    expect(resolution.status).toBe('RESOLVED');
  });

  it('reports a deactivated mapping as inactive instead of treating it as unmapped', async () => {
    prisma.externalStrategyMapping.findUnique.mockResolvedValueOnce({ ...MAPPING, isActive: false });

    const resolution = await service.resolve('source-1', 'IV-SPREAD');
    expect(resolution).toMatchObject({ status: 'INACTIVE', reason: 'MAPPING_INACTIVE' });
  });

  it('holds signals when the mapped template is disabled', async () => {
    prisma.strategyRuleTemplate.findUnique.mockResolvedValueOnce({
      ...TEMPLATE,
      isActive: false,
      status: 'DISABLED',
    });

    const resolution = await service.resolve('source-1', 'IV-SPREAD');
    expect(resolution).toMatchObject({ status: 'INACTIVE', reason: 'TEMPLATE_INACTIVE' });
  });

  it('holds signals when the template is no longer live', async () => {
    prisma.strategyRuleTemplate.findUnique.mockResolvedValueOnce({ ...TEMPLATE, status: 'PAUSED' });

    const resolution = await service.resolve('source-1', 'IV-SPREAD');
    expect(resolution).toMatchObject({ status: 'INACTIVE', reason: 'TEMPLATE_STATUS_NOT_LIVE' });
  });

  it('deactivates rather than deletes a mapping', async () => {
    const result = await service.deactivate('mapping-1', 'source-1');
    expect(result.isActive).toBe(false);
    expect(prisma.externalStrategyMapping.update).toHaveBeenCalledWith({
      where: { id: 'mapping-1' },
      data: { isActive: false },
    });
  });

  it('refuses to deactivate a mapping through the wrong source', async () => {
    await expect(service.deactivate('mapping-1', 'source-9')).rejects.toThrowError(/does not belong/);
  });
});
