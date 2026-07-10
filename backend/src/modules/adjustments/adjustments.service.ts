import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';

@Injectable()
export class AdjustmentsService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    return this.prisma.adjustmentTemplate.findMany({ orderBy: { executionOrder: 'asc' } });
  }

  async findOne(id: string) {
    const template = await this.prisma.adjustmentTemplate.findUnique({ where: { id } });
    if (!template) throw new NotFoundException('Adjustment template not found');
    return template;
  }

  async create(dto: any) {
    return this.prisma.adjustmentTemplate.create({ data: dto });
  }

  async update(id: string, dto: any) {
    await this.findOne(id);
    return this.prisma.adjustmentTemplate.update({ where: { id }, data: dto });
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prisma.adjustmentTemplate.delete({ where: { id } });
  }

  async reorder(ids: string[]) {
    const updates = ids.map((id, index) =>
      this.prisma.adjustmentTemplate.update({ where: { id }, data: { executionOrder: index + 1 } })
    );
    return Promise.all(updates);
  }
}
