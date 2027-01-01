import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { AdjustmentsService } from '../modules/adjustments/adjustments.service';
import { PrismaService } from '../common/prisma.service';
import { NotFoundException } from '@nestjs/common';

describe('AdjustmentsService', () => {
  let service: AdjustmentsService;
  let prisma: any;

  const mockAdjustment = {
    id: 'adj-1',
    name: 'Roll Strikes Down',
    description: 'Roll strikes lower when market drops',
    type: 'STRIKE',
    executionOrder: 1,
    config: {},
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockPrisma = {
    $transaction: vi.fn(async (cb: any) => cb(mockPrisma)),
    adjustmentTemplate: {
      findMany: vi.fn().mockResolvedValue([mockAdjustment]),
      findUnique: vi.fn().mockResolvedValue(mockAdjustment),
      create: vi.fn().mockResolvedValue({ ...mockAdjustment, id: 'new-adj-1' }),
      update: vi.fn().mockResolvedValue({ ...mockAdjustment, name: 'Updated Adjustment' }),
      delete: vi.fn().mockResolvedValue(mockAdjustment),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdjustmentsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get(AdjustmentsService);
    prisma = module.get(PrismaService);
    vi.clearAllMocks();
  });

  describe('findAll', () => {
    it('should return all adjustment templates ordered by execution order', async () => {
      const result = await service.findAll();
      expect(result).toEqual([mockAdjustment]);
      expect(prisma.adjustmentTemplate.findMany).toHaveBeenCalledWith({
        orderBy: { executionOrder: 'asc' },
      });
    });

    it('should return empty array when no adjustments exist', async () => {
      prisma.adjustmentTemplate.findMany.mockResolvedValueOnce([]);
      const result = await service.findAll();
      expect(result).toEqual([]);
    });
  });

  describe('findOne', () => {
    it('should return an adjustment template by id', async () => {
      const result = await service.findOne('adj-1');
      expect(result).toEqual(mockAdjustment);
    });

    it('should throw NotFoundException when adjustment not found', async () => {
      prisma.adjustmentTemplate.findUnique.mockResolvedValueOnce(null);
      await expect(service.findOne('nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('should create a new adjustment template', async () => {
      const dto = { name: 'New Adjustment', type: 'HEDGE', executionOrder: 1 };
      const result = await service.create(dto);
      expect(result.id).toBe('new-adj-1');
      expect(prisma.adjustmentTemplate.create).toHaveBeenCalledWith({ data: dto });
    });
  });

  describe('update', () => {
    it('should update an existing adjustment template', async () => {
      const dto = { name: 'Updated Adjustment' };
      const result = await service.update('adj-1', dto);
      expect(result.name).toBe('Updated Adjustment');
    });

    it('should throw NotFoundException when adjustment not found for update', async () => {
      prisma.adjustmentTemplate.findUnique.mockResolvedValueOnce(null);
      await expect(service.update('nonexistent', {} as any)).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    it('should delete an adjustment template', async () => {
      const result = await service.remove('adj-1');
      expect(result).toEqual(mockAdjustment);
      expect(prisma.adjustmentTemplate.delete).toHaveBeenCalledWith({ where: { id: 'adj-1' } });
    });

    it('should throw NotFoundException when adjustment not found for delete', async () => {
      prisma.adjustmentTemplate.findUnique.mockResolvedValueOnce(null);
      await expect(service.remove('nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  describe('reorder', () => {
    it('should reorder adjustment templates by updating execution order', async () => {
      const ids = ['adj-3', 'adj-1', 'adj-2'];
      await service.reorder(ids);
      expect(prisma.adjustmentTemplate.update).toHaveBeenCalledTimes(3);
      expect(prisma.adjustmentTemplate.update).toHaveBeenCalledWith({
        where: { id: 'adj-3' },
        data: { executionOrder: 1 },
      });
      expect(prisma.adjustmentTemplate.update).toHaveBeenCalledWith({
        where: { id: 'adj-1' },
        data: { executionOrder: 2 },
      });
      expect(prisma.adjustmentTemplate.update).toHaveBeenCalledWith({
        where: { id: 'adj-2' },
        data: { executionOrder: 3 },
      });
    });
  });
});
