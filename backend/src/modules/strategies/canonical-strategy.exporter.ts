import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { buildCanonicalEnvelope } from './canonical-strategy';

/**
 * Builds the canonical Strategy Definition v1.0 envelope for a saved Strategy.
 * Exposed as `GET /api/strategies/:id/canonical` and used by the sync outbox later.
 * Export is strict: ambiguous/missing mandatory fields return 422 with detailed
 * errors instead of inventing values.
 */
@Injectable()
export class CanonicalStrategyExporter {
  constructor(private readonly prisma: PrismaService) {}

  async export(strategyId: string, exportedBy?: string | null) {
    const strategy = await this.prisma.strategy.findUnique({
      where: { id: strategyId },
      include: { legs: { orderBy: { legNumber: 'asc' } } },
    });
    if (!strategy) throw new NotFoundException('Strategy not found');

    const template = await this.prisma.strategyRuleTemplate.findFirst({
      where: { baseStrategyId: strategyId },
      orderBy: { configVersion: 'desc' },
      select: { templateCode: true, riskConfig: true },
    });

    const { envelope, errors } = buildCanonicalEnvelope({
      strategy: strategy as unknown as Record<string, any>,
      legs: (strategy.legs ?? []) as unknown as Record<string, any>[],
      template,
      exportedBy: exportedBy ?? null,
    });

    if (!envelope) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        error: 'CANONICAL_EXPORT_INVALID',
        message: 'Strategy cannot be exported as a canonical definition',
        details: errors,
      });
    }
    return envelope;
  }
}
