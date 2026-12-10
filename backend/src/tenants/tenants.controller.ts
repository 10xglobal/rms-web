import { Body, Controller, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { NotificationPreferences, Paginated, Tenant } from '../contract/types';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { uuidParam } from '../properties/properties.controller';
import { CreateTenantDto, NotificationPreferencesDto, TenantFiltersDto, UpdateMyContactDto, UpdateTenantDto } from './tenants.dto';
import { TenantsService } from './tenants.service';

@ApiTags('tenants')
@ApiBearerAuth()
@Controller()
export class TenantsController {
  constructor(private readonly tenants: TenantsService) {}

  @Roles('SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'TENANT')
  @Get('tenants')
  list(@Query() query: TenantFiltersDto, @CurrentUser() user: AuthUser): Promise<Paginated<Tenant>> {
    return this.tenants.list(query, user);
  }

  @Roles('SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'TENANT')
  @Get('tenants/:id')
  get(@Param('id', uuidParam('Tenant')) id: string, @CurrentUser() user: AuthUser): Promise<Tenant> {
    return this.tenants.get(id, user);
  }

  @Roles('SUPER_ADMIN', 'MANAGER')
  @Post('tenants')
  create(@Body() body: CreateTenantDto): Promise<Tenant> {
    return this.tenants.create(body);
  }

  @Roles('SUPER_ADMIN', 'MANAGER')
  @Patch('tenants/:id')
  update(@Param('id', uuidParam('Tenant')) id: string, @Body() body: UpdateTenantDto): Promise<Tenant> {
    return this.tenants.update(id, body);
  }

  @Roles('TENANT')
  @Get('me/tenant')
  me(@CurrentUser() user: AuthUser): Promise<Tenant> {
    return this.tenants.me(user);
  }

  @Roles('TENANT')
  @Patch('me/tenant')
  updateMe(@CurrentUser() user: AuthUser, @Body() body: UpdateMyContactDto): Promise<Tenant> {
    return this.tenants.updateMe(user, body);
  }

  @Roles('TENANT')
  @Get('me/notification-preferences')
  preferences(@CurrentUser() user: AuthUser): Promise<NotificationPreferences> {
    return this.tenants.preferences(user);
  }

  @Roles('TENANT')
  @Put('me/notification-preferences')
  updatePreferences(@CurrentUser() user: AuthUser, @Body() body: NotificationPreferencesDto): Promise<NotificationPreferences> {
    return this.tenants.updatePreferences(user, body);
  }
}
