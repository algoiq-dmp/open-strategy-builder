import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';

@Injectable()
export class VersionsService {
  constructor(private prisma: PrismaService) {}

  async findVersions(strategyId: string) {
    return this.prisma.strategyVersion.findMany({
      where: { strategyId },
      orderBy: { version: 'desc' },
    });
  }

  async createVersion(strategyId: string, changes?: string) {
    const strategy = await this.prisma.strategy.findUnique({ where: { id: strategyId } });
    if (!strategy) throw new NotFoundException('Strategy not found');

    const latestVersion = await this.prisma.strategyVersion.findFirst({
      where: { strategyId },
      orderBy: { version: 'desc' },
    });

    const newVersion = (latestVersion?.version || 0) + 1;

    return this.prisma.strategyVersion.create({
      data: {
        strategyId,
        version: newVersion,
        snapshot: strategy as any,
        changes: changes || 'Version created',
        createdBy: 'system',
      },
    });
  }

  async rollback(strategyId: string, versionId: string) {
    const version = await this.prisma.strategyVersion.findUnique({ where: { id: versionId } });
    if (!version) throw new NotFoundException('Version not found');

    const snapshot = version.snapshot as any;
    return this.prisma.strategy.update({
      where: { id: strategyId },
      data: {
        name: snapshot.name,
        description: snapshot.description,
        family: snapshot.family,
        category: snapshot.category,
        version: snapshot.version,
        ownerId: snapshot.ownerId,
        owner: snapshot.owner,
        riskProfile: snapshot.riskProfile,
        objective: snapshot.objective,
        notes: snapshot.notes,
        tags: snapshot.tags,
        status: snapshot.status,
        marketSelection: snapshot.marketSelection,
        eligibility: snapshot.eligibility,
        entryRules: snapshot.entryRules,
        strikeConfig: snapshot.strikeConfig,
        hedgeConfig: snapshot.hedgeConfig,
        positionSizing: snapshot.positionSizing,
        adjustments: snapshot.adjustments,
        stopLossConfig: snapshot.stopLossConfig,
        exitConfig: snapshot.exitConfig,
        portfolioRules: snapshot.portfolioRules,
        journalConfig: snapshot.journalConfig,
        legRelationship: snapshot.legRelationship,
        widthConfig: snapshot.widthConfig,
      },
    });
  }
}
