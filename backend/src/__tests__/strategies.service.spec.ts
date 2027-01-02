import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { StrategiesService } from '../modules/strategies/strategies.service';
import { PrismaService } from '../common/prisma.service';
import { NotFoundException, ForbiddenException } from '@nestjs/common';

describe('StrategiesService', () => {
  let service: StrategiesService;
  let prisma: any;

  const mockStrategy = {
    id: 'strat-1',
    name: 'Test Strategy',
    description: 'A test strategy',
    family: 'SHORT_STRADDLE',
    ownerId: 'user-1',
    status: 'DRAFT',
    legs: [],
    versions: [],
    dna: null,
  };

  const mockPrisma = {
    strategy: {
      findMany: vi.fn().mockResolvedValue([mockStrategy]),
      findUnique: vi.fn().mockResolvedValue(mockStrategy),
      create: vi.fn().mockResolvedValue({ ...mockStrategy, id: 'new-strat-1' }),
      update: vi.fn().mockResolvedValue({ ...mockStrategy, name: 'Updated' }),
      delete: vi.fn().mockResolvedValue(mockStrategy),
    },
    strategyLeg: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 'leg-1', strategyId: 'strat-1', legNumber: 1, action: 'BUY', side: 'CE', strikeMethod: 'ATM', strikeDistance: 0, expiry: 'WEEKLY', quantity: 1, lotRatio: 1, hedgeEnabled: false, adjustmentAllowed: true, independentStop: false, independentExit: false, enabled: true }),
      update: vi.fn().mockResolvedValue({ id: 'leg-1', legNumber: 1 }),
      delete: vi.fn().mockResolvedValue({}),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    strategyVersion: {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 'ver-1', version: 1 }),
    },
    $transaction: vi.fn(async (cb: any) => cb(mockPrisma)),
    user: {
      findUnique: vi.fn().mockResolvedValue({ id: 'user-1', role: 'admin' }),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StrategiesService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get(StrategiesService);
    prisma = module.get(PrismaService);
    vi.clearAllMocks();
  });

  describe('findAll', () => {
    it('should return all strategies', async () => {
      const result = await service.findAll({});
      expect(result).toEqual([mockStrategy]);
      expect(prisma.strategy.findMany).toHaveBeenCalled();
    });

    it('should filter by status', async () => {
      await service.findAll({ status: 'DRAFT' });
      expect(prisma.strategy.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { status: 'DRAFT' } }),
      );
    });
  });

  describe('findOne', () => {
    it('should return a strategy by id', async () => {
      const result = await service.findOne('strat-1');
      expect(result).toEqual(mockStrategy);
    });

    it('should throw NotFoundException when strategy not found', async () => {
      prisma.strategy.findUnique.mockResolvedValueOnce(null);
      await expect(service.findOne('nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('should create a new strategy', async () => {
      const dto = { name: 'New Strategy', family: 'CUSTOM' } as any;
      const result = await service.create(dto);
      expect(result.id).toBe('new-strat-1');
    });
  });

  describe('update', () => {
    it('should update a strategy', async () => {
      const result = await service.update('strat-1', { name: 'Updated' } as any, 'user-1');
      expect(result!.name).toBe('Updated');
    });

    it('should throw ForbiddenException for non-owner non-admin', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'user-2', role: 'trader' });
      await expect(
        service.update('strat-1', { name: 'Updated' } as any, 'user-2'),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('remove', () => {
    it('should delete a strategy', async () => {
      const result = await service.remove('strat-1', 'user-1');
      expect(result).toEqual(mockStrategy);
    });

    it('should throw ForbiddenException for non-owner non-admin', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'user-2', role: 'trader' });
      await expect(service.remove('strat-1', 'user-2')).rejects.toThrow(ForbiddenException);
    });
  });

  describe('duplicate', () => {
    it('should duplicate a strategy', async () => {
      const result = await service.duplicate('strat-1');
      expect(prisma.strategy.create).toHaveBeenCalled();
    });
  });

  describe('updateStatus', () => {
    it('should update strategy status', async () => {
      await service.updateStatus('strat-1', 'READY');
      expect(prisma.strategy.update).toHaveBeenCalledWith({
        where: { id: 'strat-1' },
        data: { status: 'READY' },
      });
    });
  });

  describe('legs CRUD', () => {
    it('should create a leg', async () => {
      const dto = { action: 'BUY', side: 'CE', strikeMethod: 'ATM', strikeDistance: 0, expiry: 'WEEKLY', quantity: 1 } as any;
      const result = await service.createLeg('strat-1', dto);
      expect(result.legNumber).toBe(1);
    });

    it('should update a leg', async () => {
      prisma.strategyLeg.findFirst.mockResolvedValueOnce({ id: 'leg-1', strategyId: 'strat-1' });
      const result = await service.updateLeg('strat-1', 'leg-1', { action: 'SELL' } as any);
      expect(result.legNumber).toBe(1);
    });

    it('should throw NotFoundException when leg not found', async () => {
      prisma.strategyLeg.findFirst.mockResolvedValueOnce(null);
      await expect(service.updateLeg('strat-1', 'nonexistent', {} as any)).rejects.toThrow(NotFoundException);
    });

    it('should remove a leg', async () => {
      prisma.strategyLeg.findFirst.mockResolvedValueOnce({ id: 'leg-1', strategyId: 'strat-1' });
      prisma.strategyLeg.findMany.mockResolvedValueOnce([]);
      const result = await service.removeLeg('strat-1', 'leg-1');
      expect(result.success).toBe(true);
    });

    it('should renumber legs after removal', async () => {
      prisma.strategyLeg.findFirst.mockResolvedValueOnce({ id: 'leg-1', strategyId: 'strat-1' });
      prisma.strategyLeg.findMany.mockResolvedValueOnce([
        { id: 'leg-2', legNumber: 2 },
        { id: 'leg-3', legNumber: 3 },
      ]);
      await service.removeLeg('strat-1', 'leg-1');
      expect(prisma.strategyLeg.update).toHaveBeenCalledTimes(2);
    });

    it('should replace all legs', async () => {
      const result = await service.replaceAllLegs('strat-1', [
        { action: 'BUY', side: 'CE', strikeMethod: 'ATM', strikeDistance: 0, expiry: 'WEEKLY', quantity: 1 } as any,
      ]);
      expect(prisma.strategyLeg.deleteMany).toHaveBeenCalledWith({ where: { strategyId: 'strat-1' } });
      expect(result).toHaveLength(1);
    });
  });

  describe('family templates', () => {
    it('should return family templates', async () => {
      const families = await service.getFamilies();
      expect(families.length).toBeGreaterThanOrEqual(5);
      expect(families.find(f => f.id === 'SHORT_STRADDLE')).toBeDefined();
    });

    it('should return defaults for a specific family', async () => {
      const defaults = await service.getFamilyDefaults('SHORT_STRADDLE');
      expect(defaults.defaultLegs).toHaveLength(2);
    });

    it('should throw NotFoundException for unknown family', async () => {
      await expect(service.getFamilyDefaults('UNKNOWN')).rejects.toThrow(NotFoundException);
    });
  });
});
