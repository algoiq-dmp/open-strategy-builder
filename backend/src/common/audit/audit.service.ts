import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

/**
 * Service for recording and querying audit logs for entity mutations.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Records an audit log entry for a mutation action.
   * @param params.action - The action performed (e.g. create, update, delete)
   * @param params.entity - The entity type (e.g. strategy, user)
   * @param params.entityId - The ID of the affected entity
   * @param params.userId - The ID of the user who performed the action
   * @param params.metadata - Optional old/new values for change tracking
   */
  async log(params: {
    action: string;
    entity: string;
    entityId: string;
    userId?: string;
    metadata?: Record<string, unknown>;
  }) {
    const rawUserId = params.userId && !['system', 'anonymous'].includes(params.userId)
      ? params.userId
      : null;
    const data = {
      strategyId: params.entity === 'strategy' && params.entityId !== 'unknown' ? params.entityId : null,
      action: `${params.entity}.${params.action}`,
      field: (params.metadata?.field as string) || params.entity,
      oldValue: params.metadata?.oldValue !== undefined && params.metadata?.oldValue !== null
        ? JSON.stringify(params.metadata.oldValue)
        : null,
      newValue: params.metadata?.newValue !== undefined && params.metadata?.newValue !== null
        ? JSON.stringify(params.metadata.newValue)
        : null,
      userId: rawUserId,
    };

    try {
      await this.prisma.auditLog.create({ data });
    } catch (err) {
      // A delete audit is written after the row is gone, and legacy callers may
      // pass a non-existent user id; retry without FK references as a last resort.
      try {
        await this.prisma.auditLog.create({ data: { ...data, strategyId: null } });
      } catch (retryErr) {
        try {
          await this.prisma.auditLog.create({ data: { ...data, strategyId: null, userId: null } });
        } catch (finalErr) {
          this.logger.error(
            `Failed to write audit log: ${finalErr instanceof Error ? finalErr.message : 'unknown error'}`,
          );
        }
      }
    }
  }

  /**
   * Finds audit log entries for a specific entity.
   * @param entity - The entity type
   * @param entityId - The entity ID
   * @returns Up to 100 most recent audit log entries in descending order
   */
  async findByEntity(entity: string, entityId: string) {
    return this.prisma.auditLog.findMany({
      where: {
        action: { startsWith: `${entity}.` },
        ...(entity === 'strategy' ? { strategyId: entityId } : { newValue: { contains: entityId } }),
      },
      orderBy: { timestamp: 'desc' },
      take: 100,
    });
  }

  /**
   * Finds audit log entries for a specific user.
   * @param userId - The user ID
   * @returns Up to 50 most recent audit log entries in descending order
   */
  async findByUser(userId: string) {
    return this.prisma.auditLog.findMany({
      where: { userId },
      orderBy: { timestamp: 'desc' },
      take: 50,
    });
  }
}
