import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsInt, Max, Min, ValidateIf } from 'class-validator';
import type { UpdateBillingSettingsRequest, UpdateReminderScheduleRequest } from '../contract/types';

const whole = (label: string) => ({ message: `${label} must be a whole number` });

export class UpdateBillingSettingsDto implements UpdateBillingSettingsRequest {
  @ApiProperty({ minimum: 1, maximum: 28, example: 25 })
  @IsInt(whole('Billing day'))
  @Min(1, { message: 'Billing day must be between 1 and 28' })
  @Max(28, { message: 'Billing day must be between 1 and 28' })
  billingDay!: number;

  @ApiProperty({ minimum: 0, maximum: 10000, example: 100, description: 'Basis points, 100 = 1% per day' })
  @IsInt(whole('Penalty rate'))
  @Min(0, { message: 'Penalty rate must be between 0% and 100%' })
  @Max(10_000, { message: 'Penalty rate must be between 0% and 100%' })
  penaltyRateBps!: number;

  @ApiProperty({ minimum: 0, maximum: 90, example: 5 })
  @IsInt(whole('Grace days'))
  @Min(0, { message: 'Grace days must be between 0 and 90' })
  @Max(90, { message: 'Grace days must be between 0 and 90' })
  penaltyGraceDays!: number;

  @ApiProperty({ nullable: true, minimum: 0, maximum: 1000, example: 30 })
  @ValidateIf((_o, value) => value !== null)
  @IsInt(whole('Penalty cap'))
  @Min(0, { message: 'Penalty cap must be between 0% and 1000%' })
  @Max(1000, { message: 'Penalty cap must be between 0% and 1000%' })
  penaltyCapPct!: number | null;

  @ApiProperty({ minimum: 0, maximum: 10000, example: 1000, description: 'Basis points, 1000 = 10%' })
  @IsInt(whole('Annual increase'))
  @Min(0, { message: 'Annual increase must be between 0% and 100%' })
  @Max(10_000, { message: 'Annual increase must be between 0% and 100%' })
  rentIncreaseBps!: number;
}

export class UpdateReminderScheduleDto implements UpdateReminderScheduleRequest {
  @ApiProperty({ minimum: 0, maximum: 30, example: 3 })
  @IsInt(whole('Days before due'))
  @Min(0, { message: 'Days before due must be between 0 and 30' })
  @Max(30, { message: 'Days before due must be between 0 and 30' })
  daysBeforeDue!: number;

  @ApiProperty()
  @IsBoolean()
  onDueDate!: boolean;

  @ApiProperty({ minimum: 0, maximum: 30, example: 0 })
  @IsInt(whole('Overdue repeat'))
  @Min(0, { message: 'Overdue repeat must be between 0 and 30 days' })
  @Max(30, { message: 'Overdue repeat must be between 0 and 30 days' })
  overdueEveryDays!: number;

  @ApiProperty()
  @IsBoolean()
  expiry90!: boolean;

  @ApiProperty()
  @IsBoolean()
  expiry60!: boolean;

  @ApiProperty()
  @IsBoolean()
  expiry30!: boolean;
}
