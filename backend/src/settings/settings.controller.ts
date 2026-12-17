import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { BillingSettings, ReminderSchedule } from '../contract/types';
import { Roles } from '../common/auth/decorators';
import { UpdateBillingSettingsDto, UpdateReminderScheduleDto } from './settings.dto';
import { SettingsService } from './settings.service';

@ApiTags('settings')
@ApiBearerAuth()
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Roles('SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT')
  @Get('billing')
  billing(): Promise<BillingSettings> {
    return this.settings.billing();
  }

  @Roles('SUPER_ADMIN')
  @Put('billing')
  updateBilling(@Body() body: UpdateBillingSettingsDto): Promise<BillingSettings> {
    return this.settings.updateBilling(body);
  }

  @Roles('SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT')
  @Get('reminders')
  reminders(): Promise<ReminderSchedule> {
    return this.settings.reminders();
  }

  @Roles('SUPER_ADMIN', 'MANAGER')
  @Put('reminders')
  updateReminders(@Body() body: UpdateReminderScheduleDto): Promise<ReminderSchedule> {
    return this.settings.updateReminders(body);
  }
}
