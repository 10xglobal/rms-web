import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuditLog, Paginated, RoleRecord, User } from '../contract/types';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import {
  AuditLogFiltersDto,
  CreateUserDto,
  UpdateRolePermissionsDto,
  UpdateUserDto,
  UserFiltersDto,
} from './users.dto';
import { UsersService } from './users.service';

const uuid = new ParseUUIDPipe({ version: undefined });

@ApiTags('users')
@ApiBearerAuth()
@Roles('SUPER_ADMIN')
@Controller()
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('users')
  list(@Query() query: UserFiltersDto): Promise<Paginated<User>> {
    return this.users.list(query);
  }

  @Get('users/:id')
  get(@Param('id', uuid) id: string): Promise<User> {
    return this.users.get(id);
  }

  @Post('users')
  create(@Body() body: CreateUserDto): Promise<User> {
    return this.users.create(body);
  }

  @Patch('users/:id')
  update(@CurrentUser() actor: AuthUser, @Param('id', uuid) id: string, @Body() body: UpdateUserDto): Promise<User> {
    return this.users.update(actor, id, body);
  }

  @Get('roles')
  roles(): Promise<RoleRecord[]> {
    return this.users.roles();
  }

  @Put('roles/:id/permissions')
  updatePermissions(@Param('id', uuid) id: string, @Body() body: UpdateRolePermissionsDto): Promise<RoleRecord> {
    return this.users.updateRolePermissions(id, body.permissions);
  }

  @Get('audit-logs')
  auditLogs(@Query() query: AuditLogFiltersDto): Promise<Paginated<AuditLog>> {
    return this.users.auditLogs(query);
  }
}
