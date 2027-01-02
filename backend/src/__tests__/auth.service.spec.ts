import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from '../modules/auth/auth.service';
import { PrismaService } from '../common/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { UnauthorizedException, ConflictException, ForbiddenException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';

vi.mock('bcrypt', () => ({
  default: {
    hash: vi.fn().mockResolvedValue('hashed_password'),
    compare: vi.fn().mockResolvedValue(true),
  },
  hash: vi.fn().mockResolvedValue('hashed_password'),
  compare: vi.fn().mockResolvedValue(true),
}));

const mockHash = vi.hoisted(() => ({
  update: vi.fn().mockReturnThis(),
  digest: vi.fn().mockReturnValue('hashed-token'),
}));

vi.mock('crypto', () => ({
  default: {
    randomUUID: vi.fn().mockReturnValue('mock-refresh-token-uuid'),
    randomBytes: vi.fn().mockReturnValue({ toString: vi.fn().mockReturnValue('mock-refresh-token') }),
    createHash: vi.fn().mockReturnValue(mockHash),
  },
  randomUUID: vi.fn().mockReturnValue('mock-refresh-token-uuid'),
  randomBytes: vi.fn().mockReturnValue({ toString: vi.fn().mockReturnValue('mock-refresh-token') }),
  createHash: vi.fn().mockReturnValue(mockHash),
}));

describe('AuthService', () => {
  let service: AuthService;
  let prisma: any;
  let jwtService: any;

  const mockUser = {
    id: 'user-1',
    email: 'test@example.com',
    name: 'Test User',
    password: 'hashed_password',
    role: 'trader',
    desk: 'Default',
    isActive: true,
    failedLoginAttempts: 0,
    lockedUntil: null,
  };

  const makeUser = (overrides: Partial<typeof mockUser> = {}) => ({
    ...mockUser,
    ...overrides,
  });

  const mockPrisma = {
    user: {
      findUnique: vi.fn().mockResolvedValue(mockUser),
      findFirst: vi.fn().mockResolvedValue(mockUser),
      create: vi.fn().mockImplementation(async (args: any) => {
        return { id: 'user-1', ...args.data, isActive: true, failedLoginAttempts: 0, lockedUntil: null };
      }),
      update: vi.fn().mockResolvedValue(mockUser),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    $transaction: vi.fn(async (cb: any) => cb(mockPrisma)),
    refreshToken: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'rt-1',
        token: 'mock-refresh-token-uuid',
        userId: 'user-1',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      }),
      create: vi.fn().mockResolvedValue({}),
      delete: vi.fn().mockResolvedValue({}),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };

  const mockJwtService = {
    sign: vi.fn().mockReturnValue('mock-jwt-token'),
  };

  beforeEach(async () => {
    process.env.ALLOW_REGISTRATION = 'true';
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: JwtService, useValue: mockJwtService },
      ],
    }).compile();

    service = module.get(AuthService);
    prisma = module.get(PrismaService);
    jwtService = module.get(JwtService);
    vi.clearAllMocks();
  });

  describe('register', () => {
    it('is fail-closed unless ALLOW_REGISTRATION is explicitly true', async () => {
      delete process.env.ALLOW_REGISTRATION;
      await expect(service.register('closed@example.com', 'Closed', 'password123')).rejects.toThrow(
        ForbiddenException,
      );
      process.env.ALLOW_REGISTRATION = 'false';
      await expect(service.register('closed@example.com', 'Closed', 'password123')).rejects.toThrow(
        ForbiddenException,
      );
      process.env.ALLOW_REGISTRATION = 'true';
    });

    it('should register a new user', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);
      const result = await service.register('new@example.com', 'New User', 'password123');
      expect(result.token).toBe('mock-jwt-token');
      expect(result.refreshToken).toBe('mock-refresh-token');
      expect(result.user.email).toBe('new@example.com');
    });

    it('should throw ConflictException for existing email', async () => {
      await expect(service.register('test@example.com', 'Test', 'password')).rejects.toThrow(ConflictException);
    });

    it('should force role to viewer on registration', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);
      const result = await service.register('new@example.com', 'New', 'password', 'admin');
      expect(result.user.role).toBe('viewer');
    });
  });

  describe('login', () => {
    it('should log in with valid credentials', async () => {
      (bcrypt.compare as any).mockResolvedValueOnce(true);
      const result = await service.login('test@example.com', 'password123');
      expect(result.token).toBe('mock-jwt-token');
    });

    it('should throw UnauthorizedException for invalid password', async () => {
      (bcrypt.compare as any).mockResolvedValueOnce(false);
      await expect(service.login('test@example.com', 'wrongpass')).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException for inactive user', async () => {
      prisma.user.findFirst.mockResolvedValueOnce({ ...mockUser, isActive: false });
      await expect(service.login('test@example.com', 'password')).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException for locked account', async () => {
      const futureLock = new Date(Date.now() + 10 * 60 * 1000);
      prisma.user.findFirst.mockResolvedValueOnce({ ...mockUser, lockedUntil: futureLock });
      await expect(service.login('test@example.com', 'password')).rejects.toThrow('Account locked');
    });

    it('should increment failed attempts on invalid password', async () => {
      (bcrypt.compare as any).mockResolvedValueOnce(false);
      await expect(service.login('test@example.com', 'wrongpass')).rejects.toThrow(UnauthorizedException);
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ failedLoginAttempts: { increment: 1 } }) }),
      );
    });

    it('should lock account after 5 failed attempts', async () => {
      prisma.user.findFirst.mockResolvedValueOnce({ ...mockUser, failedLoginAttempts: 4 });
      prisma.user.update.mockResolvedValueOnce({ ...mockUser, failedLoginAttempts: 5 });
      (bcrypt.compare as any).mockResolvedValueOnce(false);
      await expect(service.login('test@example.com', 'wrongpass')).rejects.toThrow(UnauthorizedException);
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ failedLoginAttempts: { increment: 1 } }) }),
      );
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ lockedUntil: expect.any(Date) }) }),
      );
    });

    it('should reset attempts on successful login', async () => {
      prisma.user.findFirst.mockResolvedValueOnce({ ...mockUser, failedLoginAttempts: 3, lockedUntil: new Date() });
      (bcrypt.compare as any).mockResolvedValueOnce(true);
      await service.login('test@example.com', 'password');
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { failedLoginAttempts: 0, lockedUntil: null } }),
      );
    });
  });

  describe('refresh', () => {
    it('should refresh a valid token', async () => {
      const result = await service.refresh('valid-refresh-token');
      expect(result.token).toBe('mock-jwt-token');
    });

    it('should throw UnauthorizedException for invalid token', async () => {
      prisma.refreshToken.findUnique.mockResolvedValueOnce(null);
      await expect(service.refresh('invalid-token')).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException for expired token', async () => {
      prisma.refreshToken.findUnique.mockResolvedValueOnce({
        id: 'rt-1',
        token: 'expired',
        userId: 'user-1',
        expiresAt: new Date(Date.now() - 1000),
      });
      await expect(service.refresh('expired-token')).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('logout', () => {
    it('should delete refresh token', async () => {
      await service.logout('some-token');
      expect(prisma.refreshToken.deleteMany).toHaveBeenCalledWith({ where: { token: 'hashed-token' } });
    });
  });
});
