import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { CreateUserDto, UpdateUserDto } from './dto/users.dto';
import { invalidateJwtUserCache } from '../../common/auth/jwt-user-cache';
import * as bcrypt from 'bcrypt';

const ALLOWED_ROLES = ['viewer', 'analyst', 'trader', 'risk_approver', 'admin'] as const;

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  private assertKnownRole(role: string | undefined): void {
    if (role !== undefined && !(ALLOWED_ROLES as readonly string[]).includes(role)) {
      throw new BadRequestException(`role must be one of: ${ALLOWED_ROLES.join(', ')}`);
    }
  }

  async list(search?: string) {
    const where = search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' as const } },
            { email: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {};
    return this.prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      select: { id: true, email: true, name: true, role: true, desk: true, isActive: true, createdAt: true, updatedAt: true },
    });
  }

  async getById(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, name: true, role: true, desk: true, isActive: true, createdAt: true, updatedAt: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async create(dto: CreateUserDto) {
    this.assertKnownRole(dto.role);
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictException('Email already registered');

    const hashed = await bcrypt.hash(dto.password, 12);
    return this.prisma.user.create({
      data: { email: dto.email, name: dto.name, password: hashed, role: dto.role || 'viewer', desk: dto.desk || 'Default' },
      select: { id: true, email: true, name: true, role: true, desk: true, isActive: true, createdAt: true },
    });
  }

  async update(id: string, dto: UpdateUserDto, actorId?: string) {
    this.assertKnownRole(dto.role);
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User not found');

    const removingAdmin = user.role === 'admin' &&
      ((dto.role !== undefined && dto.role !== 'admin') || dto.isActive === false);
    if (removingAdmin) {
      const activeAdmins = await this.prisma.user.count({
        where: { role: 'admin', isActive: true },
      });
      if (activeAdmins <= 1) {
        throw new ConflictException('Cannot demote or deactivate the last active admin');
      }
      if (actorId && actorId === id) {
        throw new ConflictException('Cannot demote or deactivate your own admin account');
      }
    }
    const updated = await this.prisma.user.update({
      where: { id },
      data: dto,
      select: { id: true, email: true, name: true, role: true, desk: true, isActive: true, updatedAt: true },
    });
    invalidateJwtUserCache(id);
    return updated;
  }

  async remove(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User not found');
    if (user.role === 'admin') throw new ConflictException('Cannot delete admin users');
    await this.prisma.user.delete({ where: { id } });
    invalidateJwtUserCache(id);
  }
}
