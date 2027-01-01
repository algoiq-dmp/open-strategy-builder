import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { TemplatesService } from '../modules/templates/templates.service';
import { PrismaService } from '../common/prisma.service';

describe('TemplatesService (P1-04 repaired contracts)', () => {
  let service: TemplatesService;
  let prisma: any;

  const now = new Date('2027-01-01T00:00:00.000Z');
  const adjustmentRow = {
    id: 'tmpl-1',
    name: 'Roll Short Leg Template',
    description: 'Roll the short leg on breakout',
    type: 'ADJUSTMENT',
    action: 'ROLL_SHORT_LEG',
    enabled: true,
    priority: 2,
    maxExecutions: 3,
    createdAt: now,
    updatedAt: now,
  };
  const strategyRow = {
    id: 'tmpl-2',
    name: 'Legacy Strategy Template',
    description: null,
    type: 'STRATEGY',
    action: 'NONE',
    enabled: false,
    priority: 1,
    maxExecutions: 0,
    createdAt: now,
    updatedAt: now,
  };
  const mockStrategy = {
    id: 'strat-1',
    name: 'Ready Strategy',
    description: 'A ready strategy',
    category: 'EARNINGS',
    family: 'CUSTOM',
    riskProfile: 'MEDIUM',
    status: 'READY',
    tags: ['weekly', 'nifty'],
    marketSelection: { indices: ['NIFTY', 'BANKNIFTY'], stocks: [] },
  };
  const mockStrategyNoCategory = {
    id: 'strat-2',
    name: 'Family Only Strategy',
    description: null,
    category: null,
    family: 'IRON_CONDOR',
    riskProfile: null,
    status: 'ACTIVE',
    tags: [],
    marketSelection: { indices: [], stocks: ['RELIANCE', 'TCS'] },
  };

  const mockPrisma = {
    adjustmentTemplate: {
      findMany: vi.fn().mockResolvedValue([adjustmentRow, strategyRow]),
    },
    strategy: {
      findMany: vi.fn().mockResolvedValue([mockStrategy, mockStrategyNoCategory]),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [TemplatesService, { provide: PrismaService, useValue: mockPrisma }],
    }).compile();
    service = module.get(TemplatesService);
    prisma = module.get(PrismaService);
    vi.clearAllMocks();
    mockPrisma.adjustmentTemplate.findMany.mockResolvedValue([adjustmentRow, strategyRow]);
    mockPrisma.strategy.findMany.mockResolvedValue([mockStrategy, mockStrategyNoCategory]);
  });

  describe('findAll (array contract + defined fields)', () => {
    it('maps legacy adjustment templates to the frontend TemplateItem contract with honest null metrics', async () => {
      const result = await service.findAll();
      expect(Array.isArray(result)).toBe(true);
      expect(result).toHaveLength(2);
      expect(result[0]).toMatchObject({
        id: 'tmpl-1',
        name: 'Roll Short Leg Template',
        type: 'Adjustment',
        category: 'Adjustment',
        description: 'Roll the short leg on breakout',
        market: null,
        complexity: null,
        usageCount: null,
        rating: null,
        author: null,
        enabled: true,
        action: 'ROLL_SHORT_LEG',
        priority: 2,
        maxExecutions: 3,
      });
      expect(result[1]).toMatchObject({ id: 'tmpl-2', type: 'Strategy', enabled: false });
      expect(prisma.adjustmentTemplate.findMany).toHaveBeenCalledWith({ orderBy: { createdAt: 'desc' } });
    });

    it('filters by normalized type case-insensitively and treats all/empty as no filter', async () => {
      expect((await service.findAll('strategy')).map((t) => t.id)).toEqual(['tmpl-2']);
      expect((await service.findAll('ADJUSTMENT')).map((t) => t.id)).toEqual(['tmpl-1']);
      expect((await service.findAll('all')).map((t) => t.id)).toEqual(['tmpl-1', 'tmpl-2']);
      expect((await service.findAll('nonexistent')).length).toBe(0);
    });

    it('returns an empty array when there are no legacy templates', async () => {
      mockPrisma.adjustmentTemplate.findMany.mockResolvedValueOnce([]);
      await expect(service.findAll()).resolves.toEqual([]);
    });
  });

  describe('getLibrary (array contract + defined fields)', () => {
    it('returns READY/ACTIVE strategies as LibraryItem[] with derived real fields only', async () => {
      const result = await service.getLibrary();
      expect(Array.isArray(result)).toBe(true);
      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        id: 'strat-1',
        name: 'Ready Strategy',
        type: 'Strategy',
        description: 'A ready strategy',
        market: 'NIFTY, BANKNIFTY',
        category: 'EARNINGS',
        complexity: 'MEDIUM',
        status: 'READY',
        tags: ['weekly', 'nifty'],
      });
      expect(result[1]).toEqual({
        id: 'strat-2',
        name: 'Family Only Strategy',
        type: 'Strategy',
        description: null,
        market: 'RELIANCE, TCS',
        category: 'IRON_CONDOR',
        complexity: null,
        status: 'ACTIVE',
        tags: [],
      });
      expect(prisma.strategy.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: { status: { in: ['ACTIVE', 'READY'] } },
      }));
    });

    it('returns an empty array when no READY/ACTIVE strategies exist', async () => {
      mockPrisma.strategy.findMany.mockResolvedValueOnce([]);
      await expect(service.getLibrary()).resolves.toEqual([]);
    });
  });
});
