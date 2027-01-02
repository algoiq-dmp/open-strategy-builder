import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { RolesService } from '../modules/roles/roles.service';
import { PrismaService } from '../common/prisma.service';
import { NotFoundException, ConflictException } from '@nestjs/common';

describe('RolesService', () => {
  let service: RolesService;
  let prisma: any;

  const mockRole = {
    id: 'role-1',
    name: 'trader',
    displayName: 'Trader',
    description: 'Trader role',
    level: 2,
    permissions: ['read', 'write'],
    isSystem: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockPrisma = {
    user: { count: vi.fn().mockResolvedValue(0) },
    role: {
      findMany: vi.fn().mockResolvedValue([mockRole]),
      findUnique: vi.fn().mockResolvedValue(mockRole),
      create: vi.fn().mockResolvedValue({ ...mockRole, id: 'new-role-1' }),
      update: vi.fn().mockResolvedValue({ ...mockRole, displayName: 'Updated' }),
      delete: vi.fn().mockResolvedValue(mockRole),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RolesService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get(RolesService);
    prisma = module.get(PrismaService);
    vi.clearAllMocks();
  });

  describe('list', () => {
    it('should return all roles ordered by level', async () => {
      const result = await service.list();
      expect(result).toEqual([mockRole]);
      expect(prisma.role.findMany).toHaveBeenCalledWith({ orderBy: { level: 'asc' } });
    });

    it('should return empty array when no roles exist', async () => {
      prisma.role.findMany.mockResolvedValueOnce([]);
      const result = await service.list();
      expect(result).toEqual([]);
    });
  });

  describe('getById', () => {
    it('should return a role by id', async () => {
      const result = await service.getById('role-1');
      expect(result).toEqual(mockRole);
    });

    it('should throw NotFoundException when role not found', async () => {
      prisma.role.findUnique.mockResolvedValueOnce(null);
      await expect(service.getById('nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('should create a new role', async () => {
      prisma.role.findUnique.mockResolvedValueOnce(null);
      const dto = { name: 'manager', displayName: 'Manager', level: 3 };
      const result = await service.create(dto as any);
      expect(result.id).toBe('new-role-1');
    });

    it('should throw ConflictException for duplicate role name', async () => {
      await expect(
        service.create({ name: 'trader', displayName: 'Trader' } as any),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('update', () => {
    it('should update a role', async () => {
      const dto = { displayName: 'Updated Trader', permissions: ['read'] };
      const result = await service.update('role-1', dto as any);
      expect(result.displayName).toBe('Updated');
    });

    it('should throw NotFoundException when role not found', async () => {
      prisma.role.findUnique.mockResolvedValueOnce(null);
      await expect(service.update('nonexistent', {} as any)).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    it('should delete a non-system role', async () => {
      prisma.role.findUnique.mockResolvedValueOnce({ ...mockRole, isSystem: false });
      await service.remove('role-1');
      expect(prisma.role.delete).toHaveBeenCalledWith({ where: { id: 'role-1' } });
    });

    it('should throw ConflictException when trying to delete a system role', async () => {
      prisma.role.findUnique.mockResolvedValueOnce({ ...mockRole, isSystem: true });
      await expect(service.remove('role-1')).rejects.toThrow(ConflictException);
      expect(prisma.role.delete).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException when role not found', async () => {
      prisma.role.findUnique.mockResolvedValueOnce(null);
      await expect(service.remove('nonexistent')).rejects.toThrow(NotFoundException);
    });
  });
});
