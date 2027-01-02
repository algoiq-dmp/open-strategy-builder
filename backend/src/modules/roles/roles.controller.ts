import { Controller, Get, Post, Put, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { RolesService } from './roles.service';
import { CreateRoleDto, UpdateRoleDto } from './dto/roles.dto';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuditLog } from '../../common/audit/audit-log.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';

@ApiTags('roles')
@Controller('roles')
@UseGuards(AuthGuard('jwt'))
export class RolesController {
  constructor(private readonly service: RolesService) {}

  @Get()
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'List all roles' })
  list() {
    return this.service.list();
  }

  @Get(':id')
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'Get a role by ID' })
  getById(@Param('id') id: string) {
    return this.service.getById(id);
  }

  @Post()
  @Roles('admin')
  @Permissions('roles:write')
  @AuditLog({ action: 'create', entity: 'role' })
  @ApiOperation({ summary: 'Create a new role' })
  create(@Body() dto: CreateRoleDto) {
    return this.service.create(dto);
  }

  @Put(':id')
  @Roles('admin')
  @Permissions('roles:write')
  @AuditLog({ action: 'update', entity: 'role' })
  @ApiOperation({ summary: 'Update a role' })
  update(@Param('id') id: string, @Body() dto: UpdateRoleDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @Roles('admin')
  @Permissions('roles:write')
  @AuditLog({ action: 'delete', entity: 'role' })
  @ApiOperation({ summary: 'Delete a role' })
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
