import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { CreateStrategyDto, UpdateStrategyDto, CreateLegDto, UpdateLegDto } from './dto/strategy.dto';

const FAMILY_TEMPLATES = [
  { id: 'SHORT_STRADDLE', label: 'Short Straddle', description: 'Sell ATM Call + Sell ATM Put', defaultLegs: [{ action: 'SELL', side: 'CE', strikeMethod: 'ATM', strikeDistance: 0 }, { action: 'SELL', side: 'PE', strikeMethod: 'ATM', strikeDistance: 0 }] },
  { id: 'LONG_STRADDLE', label: 'Long Straddle', description: 'Buy ATM Call + Buy ATM Put', defaultLegs: [{ action: 'BUY', side: 'CE', strikeMethod: 'ATM', strikeDistance: 0 }, { action: 'BUY', side: 'PE', strikeMethod: 'ATM', strikeDistance: 0 }] },
  { id: 'SHORT_STRANGLE', label: 'Short Strangle', description: 'Sell OTM Call + Sell OTM Put', defaultLegs: [{ action: 'SELL', side: 'CE', strikeMethod: 'OTM', strikeDistance: 1 }, { action: 'SELL', side: 'PE', strikeMethod: 'OTM', strikeDistance: 1 }] },
  { id: 'LONG_STRANGLE', label: 'Long Strangle', description: 'Buy OTM Call + Buy OTM Put', defaultLegs: [{ action: 'BUY', side: 'CE', strikeMethod: 'OTM', strikeDistance: 1 }, { action: 'BUY', side: 'PE', strikeMethod: 'OTM', strikeDistance: 1 }] },
  { id: 'CUSTOM', label: 'Custom Strategy', description: 'Start from scratch', defaultLegs: [] },
];

@Injectable()
export class StrategiesService {
  constructor(private prisma: PrismaService) {}

  async findAll(params: { status?: string; search?: string; market?: string }) {
    const where: any = {};
    if (params.status) where.status = params.status;
    if (params.search) {
      where.OR = [
        { name: { contains: params.search, mode: 'insensitive' } },
        { description: { contains: params.search, mode: 'insensitive' } },
        { tags: { has: params.search } },
      ];
    }
    return this.prisma.strategy.findMany({
      where,
      include: { dna: true, legs: true },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const strategy = await this.prisma.strategy.findUnique({
      where: { id },
      include: {
        versions: { orderBy: { version: 'desc' }, take: 5 },
        dna: true,
        legs: { orderBy: { legNumber: 'asc' } },
      },
    });
    if (!strategy) throw new NotFoundException('Strategy not found');
    return strategy;
  }

  async create(dto: CreateStrategyDto) {
    const { ownerId, legs, ...strategyData } = dto;
    return this.prisma.strategy.create({
      data: {
        ...strategyData,
        ...(ownerId ? { ownerId } : {}),
        ...(legs?.length ? { legs: { create: legs as any } } : {}),
        status: 'DRAFT',
      },
      include: { legs: true },
    });
  }

  async update(id: string, dto: UpdateStrategyDto) {
    await this.findOne(id);
    const { ownerId, legs, ...strategyData } = dto;
    return this.prisma.strategy.update({
      where: { id },
      data: {
        ...strategyData,
        ...(ownerId ? { ownerId } : {}),
        ...(legs?.length ? { legs: { deleteMany: {}, create: legs as any } } : {}),
      },
      include: { legs: true },
    });
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prisma.strategy.delete({ where: { id } });
  }

  async duplicate(id: string) {
    const original = await this.findOne(id);
    const { id: _, createdAt, updatedAt, versions, dna, legs, ...data } = original as any;
    return this.prisma.strategy.create({
      data: {
        ...data,
        name: `${data.name} (Copy)`,
        status: 'DRAFT',
        legs: {
          create: (legs || []).map((leg: any) => {
            const { id: _id, strategyId: _sid, createdAt: _c, updatedAt: _u, ...legData } = leg;
            return legData;
          }),
        },
      },
      include: { legs: true },
    });
  }

  async updateStatus(id: string, status: string) {
    return this.prisma.strategy.update({
      where: { id },
      data: { status },
    });
  }

  // ---- Leg CRUD ----

  async findAllLegs(strategyId: string) {
    await this.findOne(strategyId);
    return this.prisma.strategyLeg.findMany({
      where: { strategyId },
      orderBy: { legNumber: 'asc' },
    });
  }

  async createLeg(strategyId: string, dto: CreateLegDto) {
    await this.findOne(strategyId);
    const maxLeg = await this.prisma.strategyLeg.findFirst({
      where: { strategyId },
      orderBy: { legNumber: 'desc' },
    });
    return this.prisma.strategyLeg.create({
      data: {
        ...dto,
        strategyId,
        legNumber: (maxLeg?.legNumber || 0) + 1,
      },
    });
  }

  async updateLeg(strategyId: string, legId: string, dto: UpdateLegDto) {
    await this.findOne(strategyId);
    const leg = await this.prisma.strategyLeg.findFirst({
      where: { id: legId, strategyId },
    });
    if (!leg) throw new NotFoundException('Leg not found');
    return this.prisma.strategyLeg.update({
      where: { id: legId },
      data: dto,
    });
  }

  async removeLeg(strategyId: string, legId: string) {
    await this.findOne(strategyId);
    const leg = await this.prisma.strategyLeg.findFirst({
      where: { id: legId, strategyId },
    });
    if (!leg) throw new NotFoundException('Leg not found');
    await this.prisma.strategyLeg.delete({ where: { id: legId } });
    // Re-number remaining legs
    const remaining = await this.prisma.strategyLeg.findMany({
      where: { strategyId },
      orderBy: { legNumber: 'asc' },
    });
    for (let i = 0; i < remaining.length; i++) {
      if (remaining[i].legNumber !== i + 1) {
        await this.prisma.strategyLeg.update({
          where: { id: remaining[i].id },
          data: { legNumber: i + 1 },
        });
      }
    }
    return { success: true };
  }

  async replaceAllLegs(strategyId: string, legs: CreateLegDto[]) {
    await this.findOne(strategyId);
    await this.prisma.strategyLeg.deleteMany({ where: { strategyId } });
    const created = [];
    for (let i = 0; i < legs.length; i++) {
      const { strategyId: _sid, ...data } = legs[i];
      const leg = await this.prisma.strategyLeg.create({
        data: { ...data, strategyId, legNumber: i + 1 },
      });
      created.push(leg);
    }
    return created;
  }

  // ---- Family Templates ----

  async getFamilies() {
    return FAMILY_TEMPLATES;
  }

  async getFamilyDefaults(family: string) {
    const tmpl = FAMILY_TEMPLATES.find((f) => f.id === family);
    if (!tmpl) throw new NotFoundException('Family not found');
    return tmpl;
  }
}
