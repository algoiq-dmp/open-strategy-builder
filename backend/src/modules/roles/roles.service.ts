import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { CreateRoleDto, UpdateRoleDto } from './dto/roles.dto';

@Injectable()
export class RolesService {
  constructor(private prisma: PrismaService) {}

  async list() {
    return this.prisma.role.findMany({ orderBy: { level: 'asc' } });
  }

  async getById(id: string) {
    const role = await this.prisma.role.findUnique({ where: { id } });
    if (!role) throw new NotFoundException('Role not found');
    return role;
  }

  async create(dto: CreateRoleDto) {
    const existing = await this.prisma.role.findUnique({ where: { name: dto.name } });
    if (existing) throw new ConflictException('Role already exists');
    return this.prisma.role.create({ data: dto });
  }

  async update(id: string, dto: UpdateRoleDto) {
    if (dto.permissions !== undefined && dto.permissions.some((p) => typeof p !== 'string')) {
      throw new BadRequestException('permissions must be an array of strings');
    }
    const role = await this.prisma.role.findUnique({ where: { id } });
    if (!role) throw new NotFoundException('Role not found');
    if (role.isSystem && (dto.permissions !== undefined || dto.level !== undefined)) {
      throw new ConflictException('System role permissions and level cannot be modified');
    }
    return this.prisma.role.update({ where: { id }, data: dto });
  }

  async remove(id: string) {
    const role = await this.prisma.role.findUnique({ where: { id } });
    if (!role) throw new NotFoundException('Role not found');
    if (role.isSystem) throw new ConflictException('Cannot delete system roles');
    const assignedUsers = await this.prisma.user.count({ where: { roleId: id } });
    if (assignedUsers > 0) {
      throw new ConflictException(`Cannot delete role assigned to ${assignedUsers} user(s)`);
    }
    await this.prisma.role.delete({ where: { id } });
  }
}
