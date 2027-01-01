import { Injectable, UnauthorizedException, ConflictException, ForbiddenException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { invalidateJwtUserCache } from '../../common/auth/jwt-user-cache';
import { PrismaService } from '../../common/prisma.service';

@Injectable()
export class AuthService {
  private readonly REFRESH_DAYS = 7;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async register(email: string, name: string, password: string, role = 'viewer', desk = 'Default') {
    if (process.env.ALLOW_REGISTRATION !== 'true') {
      throw new ForbiddenException('Public registration is disabled');
    }
    if (role !== 'viewer') role = 'viewer';
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException('Email already registered');

    const hashed = await bcrypt.hash(password, 12);
    const user = await this.prisma.user.create({
      data: { email, name, password: hashed, role, desk },
    });

    return this.buildResponse(user);
  }

  async login(loginId: string, password: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { username: loginId },
          { email: loginId },
        ],
      },
    });
    if (!user || !user.isActive) throw new UnauthorizedException('Invalid credentials');

    if (user.lockedUntil && new Date(user.lockedUntil) > new Date()) {
      const remaining = Math.ceil((new Date(user.lockedUntil).getTime() - Date.now()) / 60000);
      throw new UnauthorizedException(`Account locked. Try again in ${remaining} minutes.`);
    }

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      // Atomic increment; threshold + lock write are serialized in one tx.
      await this.prisma.$transaction(async (tx) => {
        const updated = await tx.user.update({
          where: { id: user.id },
          data: { failedLoginAttempts: { increment: 1 } },
          select: { failedLoginAttempts: true },
        });
        if (updated.failedLoginAttempts >= 5) {
          await tx.user.update({
            where: { id: user.id },
            data: { lockedUntil: new Date(Date.now() + 15 * 60 * 1000) },
          });
        }
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    // Reset on successful login
    if (user.failedLoginAttempts > 0 || user.lockedUntil) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      });
    }

    return this.buildResponse(user);
  }

  async refresh(refreshToken: string) {
    const tokenHash = this.hashToken(refreshToken);
    const stored = await this.prisma.refreshToken.findUnique({ where: { token: tokenHash } });
    if (!stored || stored.expiresAt < new Date()) {
      if (stored) {
        await this.prisma.refreshToken.deleteMany({ where: { id: stored.id, token: tokenHash } });
      }
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const user = await this.prisma.user.findUnique({ where: { id: stored.userId } });
    if (!user || !user.isActive) throw new UnauthorizedException('User not found');

    // Conditional delete: concurrent refreshes with the same token: only one wins.
    const removed = await this.prisma.refreshToken.deleteMany({
      where: { id: stored.id, token: tokenHash },
    });
    if (removed.count === 0) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    return this.buildResponse(user);
  }

  async logout(refreshToken?: string, accessToken?: string) {
    const userIds = new Set<string>();
    if (refreshToken) {
      const tokenHash = this.hashToken(refreshToken);
      const stored = await this.prisma.refreshToken.findUnique({ where: { token: tokenHash } });
      if (stored) userIds.add(stored.userId);
      await this.prisma.refreshToken.deleteMany({ where: { token: tokenHash } });
    }
    if (accessToken && userIds.size === 0) {
      try {
        const payload = await this.jwtService.verifyAsync<{ sub?: string }>(accessToken);
        if (payload?.sub) userIds.add(payload.sub);
      } catch {
        // Expired/invalid access token: nothing else to revoke.
      }
    }
    if (userIds.size > 0) {
      await this.prisma.user.updateMany({
        where: { id: { in: [...userIds] } },
        data: { tokenVersion: { increment: 1 } },
      });
      for (const userId of userIds) invalidateJwtUserCache(userId);
    }
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true, role: true, desk: true, isActive: true, createdAt: true },
    });
    if (!user) throw new UnauthorizedException('User not found');
    return user;
  }

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  private async buildResponse(user: { id: string; email: string; name: string; role: string; desk: string; tokenVersion?: number }) {
    const token = this.jwtService.sign({
      sub: user.id,
      email: user.email,
      role: user.role,
      ver: user.tokenVersion ?? 0,
    });

    const refreshToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + this.REFRESH_DAYS);

    await this.prisma.refreshToken.create({
      data: { token: this.hashToken(refreshToken), userId: user.id, expiresAt },
    });

    return {
      token,
      refreshToken,
      expiresAt: expiresAt.toISOString(),
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        desk: user.desk,
      },
    };
  }
}
