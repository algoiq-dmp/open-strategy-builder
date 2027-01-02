import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, StrategyRuleTemplate } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import { MAPPABLE_TEMPLATE_STATUSES } from './rule-template.service';

/**
 * Sprint 22 — Part 3.4 automatic strategy mapping.
 *
 * external source + external strategy → exactly one Algo IQ rule template.
 * Resolution is deliberately three-state: a signal is only processed when the
 * mapping and its template are both live. A disabled template is reported as
 * inactive and the signal is held; it is never treated as "no rules".
 */

export type MappingResolution =
  | {
      status: 'RESOLVED';
      mapping: Prisma.ExternalStrategyMappingGetPayload<{}>;
      template: StrategyRuleTemplate;
    }
  | { status: 'NOT_FOUND' }
  | {
      status: 'INACTIVE';
      reason: 'MAPPING_INACTIVE' | 'TEMPLATE_INACTIVE' | 'TEMPLATE_STATUS_NOT_LIVE';
      mapping: Prisma.ExternalStrategyMappingGetPayload<{}>;
      template: StrategyRuleTemplate | null;
    };

@Injectable()
export class ExternalMappingService {
  constructor(private readonly prisma: PrismaService) {}

  async bind(input: {
    sourceId: string;
    externalStrategyId: string;
    ruleTemplateId: string;
    mappedById?: string | null;
  }) {
    const source = await this.prisma.externalSourceConnection.findUnique({
      where: { id: input.sourceId },
      select: { id: true, provider: true, name: true },
    });
    if (!source) throw new NotFoundException(`external source ${input.sourceId} not found`);

    const catalog = await this.prisma.externalStrategyCatalog.findUnique({
      where: {
        sourceId_externalStrategyId: {
          sourceId: input.sourceId,
          externalStrategyId: input.externalStrategyId,
        },
      },
    });
    if (!catalog) {
      throw new BadRequestException(
        `external strategy "${input.externalStrategyId}" is not in the catalog for ${source.provider}; ` +
          'sync the source catalog before mapping it',
      );
    }

    const template = await this.prisma.strategyRuleTemplate.findUnique({
      where: { id: input.ruleTemplateId },
    });
    if (!template) {
      throw new NotFoundException(`rule template ${input.ruleTemplateId} not found`);
    }

    this.assertBindable(template, input.sourceId, input.externalStrategyId);

    const mapping = await this.prisma.externalStrategyMapping.upsert({
      where: {
        sourceId_externalStrategyId: {
          sourceId: input.sourceId,
          externalStrategyId: input.externalStrategyId,
        },
      },
      create: {
        sourceId: input.sourceId,
        externalStrategyId: input.externalStrategyId,
        catalogId: catalog.id,
        ruleTemplateId: template.id,
        mappedById: input.mappedById ?? null,
        isActive: true,
      },
      update: {
        catalogId: catalog.id,
        ruleTemplateId: template.id,
        mappedById: input.mappedById ?? null,
        isActive: true,
      },
    });

    return {
      mapping,
      catalog: {
        id: catalog.id,
        externalStrategyId: catalog.externalStrategyId,
        name: catalog.name,
      },
      template: {
        id: template.id,
        templateCode: template.templateCode,
        name: template.name,
        status: template.status,
        configVersion: template.configVersion,
      },
    };
  }

  /**
   * Resolves a source + external strategy to its live template. Called for every
   * inbound entry, so it is one query for the mapping and one for the template.
   */
  async resolve(sourceId: string, externalStrategyId: string): Promise<MappingResolution> {
    const mapping = await this.prisma.externalStrategyMapping.findUnique({
      where: { sourceId_externalStrategyId: { sourceId, externalStrategyId } },
    });
    if (!mapping) return { status: 'NOT_FOUND' };

    const template = await this.prisma.strategyRuleTemplate.findUnique({
      where: { id: mapping.ruleTemplateId },
    });
    if (!template) {
      // The FK is RESTRICT, so this can only mean the row was deleted outside
      // this service. Treat it as inactive rather than mapping to nothing.
      return { status: 'INACTIVE', reason: 'TEMPLATE_INACTIVE', mapping, template: null };
    }

    if (!mapping.isActive) {
      return { status: 'INACTIVE', reason: 'MAPPING_INACTIVE', mapping, template };
    }
    if (!template.isActive) {
      return { status: 'INACTIVE', reason: 'TEMPLATE_INACTIVE', mapping, template };
    }
    if (!MAPPABLE_TEMPLATE_STATUSES.includes(template.status)) {
      return { status: 'INACTIVE', reason: 'TEMPLATE_STATUS_NOT_LIVE', mapping, template };
    }

    return { status: 'RESOLVED', mapping, template };
  }

  async list(sourceId?: string) {
    const mappings = await this.prisma.externalStrategyMapping.findMany({
      where: sourceId ? { sourceId } : undefined,
      orderBy: { mappedAt: 'desc' },
      include: {
        catalog: {
          select: {
            id: true,
            externalStrategyId: true,
            name: true,
            isTradable: true,
            providerStatus: true,
          },
        },
        ruleTemplate: {
          select: {
            id: true,
            templateCode: true,
            name: true,
            status: true,
            configVersion: true,
            isActive: true,
          },
        },
        source: { select: { id: true, name: true, provider: true } },
      },
    });

    return mappings.map((mapping) => ({
      id: mapping.id,
      sourceId: mapping.sourceId,
      externalStrategyId: mapping.externalStrategyId,
      isActive: mapping.isActive,
      mappedAt: mapping.mappedAt,
      updatedAt: mapping.updatedAt,
      catalog: mapping.catalog,
      ruleTemplate: mapping.ruleTemplate,
      source: mapping.source,
    }));
  }

  /**
   * Deactivates a mapping. It is never deleted while instances reference the
   * template, because the mapping is part of the audit trail for those trades.
   */
  async deactivate(id: string, sourceId?: string) {
    const mapping = await this.prisma.externalStrategyMapping.findUnique({ where: { id } });
    if (!mapping) throw new NotFoundException(`external strategy mapping ${id} not found`);
    if (sourceId && mapping.sourceId !== sourceId) {
      throw new NotFoundException(`external strategy mapping ${id} does not belong to source ${sourceId}`);
    }

    return this.prisma.externalStrategyMapping.update({
      where: { id },
      data: { isActive: false },
    });
  }

  private assertBindable(
    template: StrategyRuleTemplate,
    sourceId: string,
    externalStrategyId: string,
  ): void {
    if (template.sourceId && template.sourceId !== sourceId) {
      throw new ConflictException(
        `rule template "${template.templateCode}" is configured for a different external source`,
      );
    }
    if (template.externalStrategyId && template.externalStrategyId !== externalStrategyId) {
      throw new ConflictException(
        `rule template "${template.templateCode}" is configured for external strategy ` +
          `"${template.externalStrategyId}", not "${externalStrategyId}"`,
      );
    }
    if (!template.isActive) {
      throw new BadRequestException(
        `rule template "${template.templateCode}" is inactive; activate it before mapping signals to it`,
      );
    }
    if (!MAPPABLE_TEMPLATE_STATUSES.includes(template.status)) {
      throw new BadRequestException(
        `rule template "${template.templateCode}" is ${template.status}; ` +
          `only ${MAPPABLE_TEMPLATE_STATUSES.join(' or ')} templates can be mapped`,
      );
    }
  }
}
