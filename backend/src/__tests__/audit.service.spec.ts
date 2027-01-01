import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../common/prisma.service';

describe('AuditService', () => {
  let service: AuditService;
  let prisma: any;

  const mockPrisma = {
    auditLog: {
      create: vi.fn().mockResolvedValue({ id: 'log-1' }),
      findMany: vi.fn().mockResolvedValue([]),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuditService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get(AuditService);
    prisma = module.get(PrismaService);
    vi.clearAllMocks();
  });

  describe('log', () => {
    it('should create an audit log entry', async () => {
      await service.log({
        action: 'create',
        entity: 'strategy',
        entityId: 'strat-1',
        userId: 'user-1',
      });
      expect(prisma.auditLog.create).toHaveBeenCalledWith({
        data: {
          strategyId: 'strat-1',
          action: 'strategy.create',
          field: 'strategy',
          oldValue: null,
          newValue: null,
          userId: 'user-1',
        },
      });
    });

    it('should store null userId instead of a fake FK id when not provided', async () => {
      await service.log({ action: 'delete', entity: 'user', entityId: 'user-1' });
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ userId: null }) }),
      );
    });

    it('should store metadata oldValue and newValue as JSON', async () => {
      await service.log({
        action: 'update',
        entity: 'strategy',
        entityId: 'strat-1',
        metadata: { field: 'name', oldValue: 'Old', newValue: 'New' },
      });
      expect(prisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          field: 'name',
          oldValue: '"Old"',
          newValue: '"New"',
        }),
      });
    });
  });

  describe('findByEntity', () => {
    it('should find audit logs by entity type and id', async () => {
      await service.findByEntity('strategy', 'strat-1');
      expect(prisma.auditLog.findMany).toHaveBeenCalledWith({
        where: { action: { startsWith: 'strategy.' }, strategyId: 'strat-1' },
        orderBy: { timestamp: 'desc' },
        take: 100,
      });
    });
  });

  describe('findByUser', () => {
    it('should find audit logs by user id', async () => {
      await service.findByUser('user-1');
      expect(prisma.auditLog.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        orderBy: { timestamp: 'desc' },
        take: 50,
      });
    });
  });
});
