import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { CreateUserDto, UpdateUserDto } from './dto/users.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuditLog } from '../../common/audit/audit-log.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';

@ApiTags('users')
@Controller('users')
@UseGuards(AuthGuard('jwt'))
export class UsersController {
  constructor(private readonly service: UsersService) {}

  @Get()
  @Roles('admin')
  @Permissions('users:read')
  @ApiOperation({ summary: 'List all users' })
  list(@Query('search') search?: string) {
    return this.service.list(search);
  }

  @Get(':id')
  @Roles('admin', 'trader')
  @ApiOperation({ summary: 'Get a user by ID' })
  getById(@Param('id') id: string) {
    return this.service.getById(id);
  }

  @Post()
  @Roles('admin')
  @Permissions('users:write')
  @AuditLog({ action: 'create', entity: 'user' })
  @ApiOperation({ summary: 'Create a new user' })
  create(@Body() dto: CreateUserDto) {
    return this.service.create(dto);
  }

  @Put(':id')
  @Roles('admin')
  @Permissions('users:write')
  @AuditLog({ action: 'update', entity: 'user' })
  @ApiOperation({ summary: 'Update a user' })
  update(@Param('id') id: string, @Body() dto: UpdateUserDto, @CurrentUser('sub') actorId?: string) {
    return this.service.update(id, dto, actorId);
  }

  @Delete(':id')
  @Roles('admin')
  @Permissions('users:write')
  @AuditLog({ action: 'delete', entity: 'user' })
  @ApiOperation({ summary: 'Delete a user' })
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
