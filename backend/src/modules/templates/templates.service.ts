import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';

/**
 * P1-04 repair: /templates and /templates/library return the exact array/object
 * contracts consumed by the frontend pages, with defined fields only.
 * - /templates = read-only legacy AdjustmentTemplate catalogue (no invented
 *   usage/rating/author metrics; no click affordance in the UI).
 * - /templates/library = LibraryItem[] of READY/ACTIVE strategies (read-only).
 */

export interface LegacyTemplateItem {
  id: string;
  name: string;
  type: 'Strategy' | 'Adjustment';
  description: string | null;
  category: 'Strategy' | 'Adjustment';
  market: null;
  complexity: null;
  usageCount: null;
  rating: null;
  author: null;
  enabled: boolean;
  action: string | null;
  priority: number;
  maxExecutions: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface LibraryStrategyItem {
  id: string;
  name: string;
  type: 'Strategy';
  description: string | null;
  market: string;
  category: string;
  complexity: string | null;
  status: string;
  tags: string[];
}

function normalizeLegacyType(raw: unknown): 'Strategy' | 'Adjustment' {
  const value = String(raw ?? '').trim().toUpperCase();
  if (value.includes('STRATEGY') && !value.includes('ADJUSTMENT')) return 'Strategy';
  return 'Adjustment';
}

function displayMarket(raw: unknown): string {
  let value: any = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return value.trim() || 'Unspecified';
    }
  }
  if (!value || typeof value !== 'object') return 'Unspecified';
  const indices = Array.isArray(value.indices)
    ? value.indices.map((item: any) => String(item).trim()).filter(Boolean)
    : [];
  if (indices.length > 0) return indices.join(', ');
  const stocks = Array.isArray(value.stocks)
    ? value.stocks.map((item: any) => String(item ?? '').trim()).filter(Boolean)
    : [];
  if (stocks.length > 0) return stocks.slice(0, 3).join(', ');
  return 'Unspecified';
}

@Injectable()
export class TemplatesService {
  constructor(private prisma: PrismaService) {}

  async findAll(type?: string): Promise<LegacyTemplateItem[]> {
    const rows = await this.prisma.adjustmentTemplate.findMany({
      orderBy: { createdAt: 'desc' },
    });
    const filter = String(type ?? '').trim().toLowerCase();
    const mapped: LegacyTemplateItem[] = (rows ?? []).map((row: any) => {
      const normalizedType = normalizeLegacyType(row?.type);
      return {
        id: String(row.id),
        name: String(row.name ?? ''),
        type: normalizedType,
        description: row.description ?? null,
        category: normalizedType,
        market: null,
        complexity: null,
        usageCount: null,
        rating: null,
        author: null,
        enabled: Boolean(row.enabled),
        action: row.action ?? null,
        priority: Number.isFinite(Number(row.priority)) ? Number(row.priority) : 1,
        maxExecutions: Number.isFinite(Number(row.maxExecutions)) ? Number(row.maxExecutions) : 0,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      };
    });
    if (!filter || filter === 'all') return mapped;
    return mapped.filter((item) => item.type.toLowerCase() === filter);
  }

  async getLibrary(): Promise<LibraryStrategyItem[]> {
    const strategies = await this.prisma.strategy.findMany({
      where: { status: { in: ['ACTIVE', 'READY'] } },
      select: {
        id: true,
        name: true,
        description: true,
        category: true,
        family: true,
        riskProfile: true,
        status: true,
        tags: true,
        marketSelection: true,
      },
      orderBy: { updatedAt: 'desc' },
    });
    return (strategies ?? []).map((s: any) => ({
      id: String(s.id),
      name: String(s.name ?? ''),
      type: 'Strategy' as const,
      description: s.description ?? null,
      market: displayMarket(s.marketSelection),
      category: String(s.category ?? s.family ?? 'General'),
      complexity: s.riskProfile ? String(s.riskProfile) : null,
      status: String(s.status ?? 'READY'),
      tags: Array.isArray(s.tags) ? s.tags.map(String) : [],
    }));
  }
}
