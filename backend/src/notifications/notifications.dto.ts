import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationChannel, NotificationEvent, NotificationStatus } from '@prisma/client';
import { IsBoolean, IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import type { NotificationFilters, SendNotificationRequest, UpdateNotificationTemplateRequest } from '../contract/types';
import { ListQueryDto } from '../common/pagination/pagination';
import { BooleanQuery } from '../common/validation/validators';

export class NotificationFiltersDto extends ListQueryDto implements NotificationFilters {
  @ApiPropertyOptional({ enum: NotificationChannel }) @IsOptional() @IsEnum(NotificationChannel) channel?: NotificationChannel;
  @ApiPropertyOptional({ enum: NotificationStatus }) @IsOptional() @IsEnum(NotificationStatus) status?: NotificationStatus;
  @ApiPropertyOptional({ enum: NotificationEvent }) @IsOptional() @IsEnum(NotificationEvent) event?: NotificationEvent;
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') tenantId?: string;
  @ApiPropertyOptional() @IsOptional() @BooleanQuery() @IsBoolean() unreadOnly?: boolean;
  @ApiPropertyOptional({ description: 'Staff: only the in app notifications addressed to the caller' })
  @IsOptional()
  @BooleanQuery()
  @IsBoolean()
  mine?: boolean;
}

export class MineQueryDto {
  @ApiPropertyOptional() @IsOptional() @BooleanQuery() @IsBoolean() mine?: boolean;
}

export class SendNotificationDto implements SendNotificationRequest {
  @ApiProperty() @IsUUID('all', { message: 'Choose a tenant' }) tenantId!: string;
  @ApiProperty({ enum: NotificationChannel }) @IsEnum(NotificationChannel, { message: 'Choose a channel' }) channel!: NotificationChannel;
  @ApiProperty({ enum: NotificationEvent }) @IsEnum(NotificationEvent, { message: 'Choose an event' }) event!: NotificationEvent;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(1, { message: 'Write a message' }) @MaxLength(5000) body?: string;
}

export class UpdateTemplateDto implements UpdateNotificationTemplateRequest {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) subject?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(1, { message: 'The message cannot be empty' }) @MaxLength(5000) body?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() active?: boolean;
}

/** Preview takes unsaved text, so an empty body is fine there. */
export class PreviewTemplateDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) subject?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(5000) body?: string;
}
