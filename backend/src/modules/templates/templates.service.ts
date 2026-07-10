import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';

@Injectable()
export class TemplatesService {
  constructor(private prisma: PrismaService) {}

  async findAll(type?: string) {
    const where = type ? { type } : {};
    return this.prisma.adjustmentTemplate.findMany({ where, orderBy: { createdAt: 'desc' } });
  }

  async getLibrary() {
    const strategies = await this.prisma.strategy.findMany({
      where: { status: 'ACTIVE' },
      select: { id: true, name: true, description: true, category: true, tags: true, createdAt: true },
      orderBy: { updatedAt: 'desc' },
    });
    return {
      strategies: strategies.map((s) => ({ ...s, type: 'Strategy' })),
      templates: [],
    };
  }
}
