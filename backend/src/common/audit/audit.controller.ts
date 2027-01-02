import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { AuditService } from './audit.service';
import { Roles } from '../decorators/roles.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { PrismaService } from '../prisma.service';
import { parseClampedInt } from '../query-params';

@ApiTags('audit')
@Controller('audit')
@UseGuards(AuthGuard('jwt'))
@Roles('admin', 'trader', 'analyst')
export class AuditController {
  constructor(
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @Roles('admin', 'trader', 'analyst')
  @ApiOperation({ summary: 'List recent audit log entries (own entries for non-admins)' })
  async findAll(
    @CurrentUser() user: { sub?: string; role?: string },
    @Query('action') action?: string,
    @Query('strategyId') strategyId?: string,
    @Query('limit') limit?: string,
  ) {
    const isAdmin = user?.role === 'admin';
    const take = parseClampedInt(limit, { name: 'limit', defaultValue: 100, min: 1, max: 500 });
    const where: Record<string, unknown> = {};
    if (action) where.action = { contains: action, mode: 'insensitive' };
    if (strategyId) where.strategyId = strategyId;
    if (!isAdmin) where.userId = user?.sub;
    return this.prisma.auditLog.findMany({
      where,
      orderBy: { timestamp: 'desc' },
      take,
      include: { strategy: { select: { name: true } } },
    });
  }
}
