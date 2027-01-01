import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BaseStrategyStatus,
  CreationMode,
  Prisma,
  StrategyRuleTemplate,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import { assertRiskConfig, validateRiskConfig } from './risk-config';

/**
 * Sprint 22 — Part 3.3 "configure the strategy once".
 *
 * A rule template is the reusable half of the model. Saving one appends a
 * version snapshot, and editing one appends another; open instances keep the
 * snapshot they were entered under, so a later edit cannot rewrite history.
 */

export interface CreateRuleTemplateInput {
  templateCode?: string;
  name: string;
  description?: string;
  sourceId?: string;
  externalStrategyId?: string;
  baseStrategyId?: string;
  baseStrategyVersion?: string;
  creationMode?: CreationMode;
  status?: BaseStrategyStatus;
  riskConfig: Record<string, unknown>;
  isActive?: boolean;
}

export interface UpdateRuleTemplateInput {
  name?: string;
  description?: string;
  status?: BaseStrategyStatus;
  riskConfig?: Record<string, unknown>;
  isActive?: boolean;
  changeNote?: string;
  baseStrategyId?: string | null;
  baseStrategyVersion?: string | null;
}

const EDITABLE_STATUSES = new Set<BaseStrategyStatus>([
  BaseStrategyStatus.DRAFT,
  BaseStrategyStatus.CONFIGURATION_PENDING,
  BaseStrategyStatus.VALIDATION_PENDING,
  BaseStrategyStatus.APPROVAL_PENDING,
  BaseStrategyStatus.APPROVED,
  BaseStrategyStatus.ACTIVE,
  BaseStrategyStatus.PAUSED,
  BaseStrategyStatus.DISABLED,
  BaseStrategyStatus.ARCHIVED,
]);

/** Statuses a mapping may bind to: a draft is not a decision. */
export const MAPPABLE_TEMPLATE_STATUSES: BaseStrategyStatus[] = [
  BaseStrategyStatus.ACTIVE,
  BaseStrategyStatus.APPROVED,
];

function slugify(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
}

@Injectable()
export class RuleTemplateService {
  constructor(private readonly prisma: PrismaService) {}

  async list(filters: {
    sourceId?: string;
    externalStrategyId?: string;
    creationMode?: CreationMode;
    isActive?: boolean;
    baseStrategyId?: string;
  } = {}) {
    const templates = await this.prisma.strategyRuleTemplate.findMany({
      where: {
        sourceId: filters.sourceId,
        externalStrategyId: filters.externalStrategyId,
        creationMode: filters.creationMode,
        isActive: filters.isActive,
        baseStrategyId: filters.baseStrategyId,
      },
      orderBy: { createdAt: 'desc' },
      include: {
        source: { select: { id: true, name: true, provider: true } },
        mappings: { select: { id: true, sourceId: true, externalStrategyId: true, isActive: true } },
      },
    });
    return templates.map((template) => this.toPublic(template));
  }

  async findOne(id: string) {
    const template = await this.prisma.strategyRuleTemplate.findUnique({
      where: { id },
      include: {
        source: { select: { id: true, name: true, provider: true } },
        mappings: { select: { id: true, sourceId: true, externalStrategyId: true, isActive: true } },
        versions: { orderBy: { version: 'desc' }, take: 10 },
      },
    });
    if (!template) throw new NotFoundException(`rule template ${id} not found`);
    return {
      ...this.toPublic(template),
      versions: template.versions.map((version) => ({
        id: version.id,
        version: version.version,
        name: version.name,
        riskConfig: version.riskConfig,
        changeNote: version.changeNote,
        createdAt: version.createdAt,
      })),
    };
  }

  async create(input: CreateRuleTemplateInput, userId?: string) {
    const name = input.name?.trim();
    if (!name) throw new BadRequestException('name is required');

    const riskConfig = input.riskConfig ?? {};
    assertRiskConfig(riskConfig);

    if ((input.sourceId && !input.externalStrategyId) || (!input.sourceId && input.externalStrategyId)) {
      throw new BadRequestException(
        'sourceId and externalStrategyId must be supplied together or not at all',
      );
    }

    if (input.sourceId && input.externalStrategyId) {
      const catalog = await this.prisma.externalStrategyCatalog.findUnique({
        where: {
          sourceId_externalStrategyId: {
            sourceId: input.sourceId,
            externalStrategyId: input.externalStrategyId,
          },
        },
        select: { id: true },
      });
      if (!catalog) {
        throw new BadRequestException(
          `external strategy "${input.externalStrategyId}" is not in the catalog for source ${input.sourceId}; ` +
            'sync the catalog before configuring rules for it',
        );
      }
    }

    const creationMode = input.creationMode ?? CreationMode.EXTERNAL_SOURCE;
    const status =
      input.status ??
      (creationMode === CreationMode.EXTERNAL_SOURCE && input.sourceId && input.externalStrategyId
        ? BaseStrategyStatus.ACTIVE
        : BaseStrategyStatus.DRAFT);

    if (!EDITABLE_STATUSES.has(status)) {
      throw new BadRequestException(`status ${status} is not assignable to a rule template`);
    }

    const templateCode = input.templateCode?.trim() || (await this.generateTemplateCode(input, name));

    try {
      return await this.prisma.$transaction(async (tx) => {
        const template = await tx.strategyRuleTemplate.create({
          data: {
            templateCode,
            name,
            description: input.description ?? null,
            creationMode,
            sourceId: input.sourceId ?? null,
            externalStrategyId: input.externalStrategyId ?? null,
            baseStrategyId: input.baseStrategyId ?? null,
            baseStrategyVersion: input.baseStrategyVersion ?? null,
            status,
            configVersion: 1,
            riskConfig: riskConfig as Prisma.InputJsonValue,
            isActive: input.isActive ?? true,
            createdById: userId ?? null,
          },
        });

        await tx.strategyRuleTemplateVersion.create({
          data: {
            ruleTemplateId: template.id,
            version: 1,
            name: template.name,
            riskConfig: riskConfig as Prisma.InputJsonValue,
            changeNote: 'initial configuration',
            createdById: userId ?? null,
          },
        });

        return this.toPublic(template);
      }, { timeout: 30_000 });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(`rule template code "${templateCode}" already exists`);
      }
      throw error;
    }
  }

  async update(id: string, input: UpdateRuleTemplateInput, userId?: string) {
    const current = await this.prisma.strategyRuleTemplate.findUnique({ where: { id } });
    if (!current) throw new NotFoundException(`rule template ${id} not found`);
    if (current.status === BaseStrategyStatus.ARCHIVED) {
      throw new BadRequestException('an archived rule template cannot be edited; create a new template');
    }

    if (input.status !== undefined && !EDITABLE_STATUSES.has(input.status)) {
      throw new BadRequestException(`status ${input.status} is not assignable to a rule template`);
    }

    if (input.riskConfig !== undefined) assertRiskConfig(input.riskConfig);

    const riskChanged = input.riskConfig !== undefined;
    const nextVersion = riskChanged ? current.configVersion + 1 : current.configVersion;
    const riskConfig = (input.riskConfig ?? current.riskConfig) as Prisma.InputJsonValue;

    try {
      return await this.prisma.$transaction(async (tx) => {
        const updated = await tx.strategyRuleTemplate.update({
          where: { id },
          data: {
            name: input.name?.trim() ?? current.name,
            description: input.description === undefined ? undefined : input.description,
            status: input.status,
            isActive: input.isActive,
            baseStrategyId:
              input.baseStrategyId === undefined ? undefined : input.baseStrategyId,
            baseStrategyVersion:
              input.baseStrategyVersion === undefined ? undefined : input.baseStrategyVersion,
            riskConfig,
            configVersion: nextVersion,
          },
        });

        if (riskChanged) {
          await tx.strategyRuleTemplateVersion.create({
            data: {
              ruleTemplateId: id,
              version: nextVersion,
              name: updated.name,
              riskConfig,
              changeNote: input.changeNote ?? `configuration v${nextVersion}`,
              createdById: userId ?? null,
            },
          });
        }

        return this.toPublic(updated);
      }, { timeout: 30_000 });
    } catch (error) {
      if (isUniqueViolation(error)) {
        // Two editors saved the same next version concurrently: report it rather
        // than silently overwriting one editor's change.
        throw new ConflictException(
          `rule template ${id} was modified concurrently; reload and re-apply the change`,
        );
      }
      throw error;
    }
  }

  async setStatus(id: string, status: BaseStrategyStatus, userId?: string) {
    return this.update(id, { status }, userId);
  }

  /**
   * A template is reusable but can be retired. Disabling it stops new signals
   * from binding without touching instances that are already open.
   */
  async setActive(id: string, isActive: boolean, userId?: string) {
    return this.update(
      id,
      {
        isActive,
        status: isActive ? undefined : BaseStrategyStatus.DISABLED,
      },
      userId,
    );
  }

  async listVersions(id: string) {
    const template = await this.prisma.strategyRuleTemplate.findUnique({ where: { id } });
    if (!template) throw new NotFoundException(`rule template ${id} not found`);

    return this.prisma.strategyRuleTemplateVersion.findMany({
      where: { ruleTemplateId: id },
      orderBy: { version: 'desc' },
    });
  }

  private async generateTemplateCode(
    input: CreateRuleTemplateInput,
    name: string,
  ): Promise<string> {
    let prefix = 'ALG';
    if (input.sourceId) {
      const source = await this.prisma.externalSourceConnection.findUnique({
        where: { id: input.sourceId },
        select: { provider: true },
      });
      if (source?.provider) {
        prefix = slugify(source.provider).replace(/-/g, '').slice(0, 3) || 'ALG';
      }
    }

    const slug = slugify(name).split('-').slice(0, 2).join('-') || 'TEMPLATE';

    for (let sequence = 1; sequence <= 99; sequence++) {
      const candidate = `${prefix}-${slug}-${String(sequence).padStart(3, '0')}`;
      const existing = await this.prisma.strategyRuleTemplate.findUnique({
        where: { templateCode: candidate },
        select: { id: true },
      });
      if (!existing) return candidate;
    }

    throw new ConflictException(
      `could not generate a unique template code for "${name}"; supply templateCode explicitly`,
    );
  }

  private toPublic(template: StrategyRuleTemplate & { source?: unknown; mappings?: unknown[]; _count?: unknown }) {
    return {
      id: template.id,
      templateCode: template.templateCode,
      name: template.name,
      description: template.description,
      creationMode: template.creationMode,
      sourceId: template.sourceId,
      externalStrategyId: template.externalStrategyId,
      baseStrategyId: template.baseStrategyId,
      baseStrategyVersion: template.baseStrategyVersion,
      status: template.status,
      configVersion: template.configVersion,
      riskConfig: template.riskConfig,
      isActive: template.isActive,
      createdAt: template.createdAt,
      updatedAt: template.updatedAt,
      source: template.source ?? undefined,
      mappings: template.mappings ?? undefined,
      validation: validateRiskConfig(template.riskConfig),
    };
  }
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
