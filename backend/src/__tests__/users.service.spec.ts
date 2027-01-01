import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { UsersService } from '../modules/users/users.service';
import { PrismaService } from '../common/prisma.service';
import { NotFoundException, ConflictException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';

vi.mock('bcrypt', () => ({
  default: {
    hash: vi.fn().mockResolvedValue('hashed_pw'),
    compare: vi.fn().mockResolvedValue(true),
  },
  hash: vi.fn().mockResolvedValue('hashed_pw'),
  compare: vi.fn().mockResolvedValue(true),
}));

describe('UsersService', () => {
  let service: UsersService;
  let prisma: any;

  const mockUser = {
    id: 'user-1',
    email: 'test@example.com',
    name: 'Test User',
    role: 'trader',
    desk: 'Default',
    password: 'hashed_pw',
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockUserSelect = {
    id: 'user-1',
    email: 'test@example.com',
    name: 'Test User',
    role: 'trader',
    desk: 'Default',
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockPrisma = {
    user: {
      findMany: vi.fn().mockResolvedValue([mockUserSelect]),
      findUnique: vi.fn().mockResolvedValue(mockUserSelect),
      create: vi.fn().mockResolvedValue(mockUserSelect),
      update: vi.fn().mockResolvedValue(mockUserSelect),
      delete: vi.fn().mockResolvedValue(mockUserSelect),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get(UsersService);
    prisma = module.get(PrismaService);
    vi.clearAllMocks();
  });

  describe('list', () => {
    it('should return all users when no search query', async () => {
      const result = await service.list();
      expect(result).toEqual([mockUserSelect]);
      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: {},
        orderBy: { createdAt: 'desc' },
        select: expect.any(Object),
      });
    });

    it('should filter users by search query on name and email', async () => {
      const result = await service.list('test');
      expect(result).toEqual([mockUserSelect]);
      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: {
          OR: [
            { name: { contains: 'test', mode: 'insensitive' } },
            { email: { contains: 'test', mode: 'insensitive' } },
          ],
        },
        orderBy: { createdAt: 'desc' },
        select: expect.any(Object),
      });
    });

    it('should return empty array when no users match', async () => {
      prisma.user.findMany.mockResolvedValueOnce([]);
      const result = await service.list('nonexistent');
      expect(result).toEqual([]);
    });
  });

  describe('getById', () => {
    it('should return a user by id', async () => {
      const result = await service.getById('user-1');
      expect(result).toEqual(mockUserSelect);
    });

    it('should throw NotFoundException when user not found', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);
      await expect(service.getById('nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('should create a new user', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);
      const dto = { email: 'new@example.com', name: 'New User', password: 'Password1', role: 'trader' };
      const result = await service.create(dto as any);
      expect(result).toEqual(mockUserSelect);
      expect(bcrypt.hash).toHaveBeenCalledWith('Password1', 12);
    });

    it('should throw ConflictException for duplicate email', async () => {
      await expect(
        service.create({ email: 'test@example.com', name: 'Dup', password: 'Password1' } as any),
      ).rejects.toThrow(ConflictException);
    });

    it('should default role to viewer and desk to Default', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);
      await service.create({ email: 'new@example.com', name: 'New', password: 'Password1' } as any);
      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ role: 'viewer', desk: 'Default' }),
        }),
      );
    });
  });

  describe('update', () => {
    it('should update a user', async () => {
      const dto = { name: 'Updated Name', role: 'admin' };
      const result = await service.update('user-1', dto as any);
      expect(result).toEqual(mockUserSelect);
    });

    it('should throw NotFoundException when user not found', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);
      await expect(service.update('nonexistent', {} as any)).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    it('should delete a user', async () => {
      await service.remove('user-1');
      expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id: 'user-1' } });
    });

    it('should throw NotFoundException when user not found', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);
      await expect(service.remove('nonexistent')).rejects.toThrow(NotFoundException);
    });

    it('should throw ConflictException when trying to delete admin', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ ...mockUserSelect, role: 'admin' });
      await expect(service.remove('user-1')).rejects.toThrow(ConflictException);
      expect(prisma.user.delete).not.toHaveBeenCalled();
    });
  });
});
