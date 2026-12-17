import { Injectable } from '@nestjs/common';
import type { BillingSettings, ReminderSchedule } from '../contract/types';
import { AuditService } from '../common/audit/audit.service';
import type { Db } from '../prisma/prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import type { UpdateBillingSettingsDto, UpdateReminderScheduleDto } from './settings.dto';

/**
 * Single row settings (id 1). Jobs call these getters every run, never caching, so a change
 * applies from the next run (handover 4.3 and 5).
 */
@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async billing(db: Db = this.prisma): Promise<BillingSettings> {
    const row = await db.billingSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
    return {
      billingDay: row.billingDay,
      penaltyRateBps: row.penaltyRateBps,
      penaltyGraceDays: row.penaltyGraceDays,
      penaltyCapPct: row.penaltyCapPct,
      rentIncreaseBps: row.rentIncreaseBps,
    };
  }

  async updateBilling(body: UpdateBillingSettingsDto): Promise<BillingSettings> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.billing(tx);
      const data: BillingSettings = {
        billingDay: body.billingDay,
        penaltyRateBps: body.penaltyRateBps,
        penaltyGraceDays: body.penaltyGraceDays,
        penaltyCapPct: body.penaltyCapPct,
        rentIncreaseBps: body.rentIncreaseBps,
      };
      await tx.billingSettings.update({ where: { id: 1 }, data });
      await this.audit.record(tx, { action: 'UPDATE', entity: 'BillingSettings', entityId: '1', before, after: data });
      return data;
    });
  }

  async reminders(db: Db = this.prisma): Promise<ReminderSchedule> {
    const row = await db.reminderSchedule.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
    return {
      daysBeforeDue: row.daysBeforeDue,
      onDueDate: row.onDueDate,
      overdueEveryDays: row.overdueEveryDays,
      expiry90: row.expiry90,
      expiry60: row.expiry60,
      expiry30: row.expiry30,
    };
  }

  async updateReminders(body: UpdateReminderScheduleDto): Promise<ReminderSchedule> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.reminders(tx);
      const data: ReminderSchedule = {
        daysBeforeDue: body.daysBeforeDue,
        onDueDate: body.onDueDate,
        overdueEveryDays: body.overdueEveryDays,
        expiry90: body.expiry90,
        expiry60: body.expiry60,
        expiry30: body.expiry30,
      };
      await tx.reminderSchedule.update({ where: { id: 1 }, data });
      await this.audit.record(tx, { action: 'UPDATE', entity: 'ReminderSchedule', entityId: '1', before, after: data });
      return data;
    });
  }
}
