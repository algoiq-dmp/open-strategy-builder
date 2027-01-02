import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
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
    if (dto.executionOrder !== undefined) {
      return this.prisma.adjustmentTemplate.create({ data: { ...dto } });
    }
    return this.prisma.$transaction(async (tx) => {
      if (typeof tx?.$queryRaw === 'function') {
        await tx.$queryRaw`SELECT "id" FROM "AdjustmentTemplate" ORDER BY "executionOrder" DESC LIMIT 1 FOR UPDATE`;
      }
      const max = await tx.adjustmentTemplate.aggregate({ _max: { executionOrder: true } });
      const executionOrder = (max._max?.executionOrder ?? 0) + 1;
      return tx.adjustmentTemplate.create({ data: { ...dto, executionOrder } });
    });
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
    if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string' || !id.trim())) {
      throw new BadRequestException('ids must be an array of non-empty strings');
    }
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('ids must not contain duplicates');
    }
    return this.prisma.$transaction(async (tx) => {
      const results = [];
      for (let index = 0; index < ids.length; index += 1) {
        results.push(
          await tx.adjustmentTemplate.update({
            where: { id: ids[index] },
            data: { executionOrder: index + 1 },
          }),
        );
      }
      return results;
    });
  }
}
