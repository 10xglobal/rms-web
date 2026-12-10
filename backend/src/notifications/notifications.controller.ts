import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Notification, NotificationTemplate, Paginated, TemplatePreview } from '../contract/types';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { uuidParam } from '../properties/properties.controller';
import { MineQueryDto, NotificationFiltersDto, PreviewTemplateDto, SendNotificationDto, UpdateTemplateDto } from './notifications.dto';
import { NotificationsService } from './notifications.service';

const EVERYONE = ['SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'MAINTENANCE', 'TENANT'] as const;

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Roles(...EVERYONE)
  @Get()
  list(@Query() query: NotificationFiltersDto, @CurrentUser() user: AuthUser): Promise<Paginated<Notification>> {
    return this.notifications.list(query, user);
  }

  /** `mine` is accepted for the contract; read-all always works on the caller's own inbox. */
  @Roles(...EVERYONE)
  @Post('read-all')
  @HttpCode(204)
  async readAll(@Query() _query: MineQueryDto, @CurrentUser() user: AuthUser): Promise<void> {
    await this.notifications.readAll(user);
  }

  @Roles('SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT')
  @Post('send')
  send(@Body() body: SendNotificationDto): Promise<Notification> {
    return this.notifications.send(body);
  }

  @Roles(...EVERYONE)
  @Post(':id/read')
  @HttpCode(200)
  read(@Param('id', uuidParam('Notification')) id: string, @CurrentUser() user: AuthUser): Promise<Notification> {
    return this.notifications.read(id, user);
  }
}

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notification-templates')
export class NotificationTemplatesController {
  constructor(private readonly notifications: NotificationsService) {}

  @Roles('SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT')
  @Get()
  list(): Promise<NotificationTemplate[]> {
    return this.notifications.templates();
  }

  @Roles('SUPER_ADMIN', 'MANAGER')
  @Patch(':id')
  update(@Param('id', uuidParam('Template')) id: string, @Body() body: UpdateTemplateDto): Promise<NotificationTemplate> {
    return this.notifications.updateTemplate(id, body);
  }

  @Roles('SUPER_ADMIN', 'MANAGER')
  @Post(':id/preview')
  @HttpCode(200)
  preview(@Param('id', uuidParam('Template')) id: string, @Body() body: PreviewTemplateDto): Promise<TemplatePreview> {
    return this.notifications.preview(id, body);
  }
}
