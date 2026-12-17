import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CostLineType, MaintenancePriority, MaintenanceStatus } from '@prisma/client';
import { IsBoolean, IsEnum, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import type { CreateCostLineRequest, CreateMaintenanceJobRequest, MaintenanceFilters, UpdateMaintenanceJobRequest } from '../contract/types';
import { ListQueryDto } from '../common/pagination/pagination';
import { BooleanQuery, IsCents, Trim } from '../common/validation/validators';

const TITLE = { message: 'Give the job a short title' };
const DESCRIPTION = { message: 'Describe the problem' };

export class CreateMaintenanceJobDto implements CreateMaintenanceJobRequest {
  @ApiProperty() @IsUUID('all', { message: 'Choose a unit' }) unitId!: string;
  @ApiProperty() @Trim() @IsString(TITLE) @MinLength(3, TITLE) @MaxLength(120) title!: string;
  @ApiProperty() @Trim() @IsString(DESCRIPTION) @MinLength(3, DESCRIPTION) @MaxLength(2000) description!: string;
  @ApiProperty({ enum: MaintenancePriority }) @IsEnum(MaintenancePriority, { message: 'Choose a priority' }) priority!: MaintenancePriority;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() chargeableToTenant?: boolean;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsUUID('all', { message: 'Choose a technician' })
  assignedToId?: string | null;
}

export class UpdateMaintenanceJobDto implements UpdateMaintenanceJobRequest {
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString(TITLE) @MinLength(3, TITLE) @MaxLength(120) title?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString(DESCRIPTION) @MinLength(3, DESCRIPTION) @MaxLength(2000) description?: string;
  @ApiPropertyOptional({ enum: MaintenancePriority }) @IsOptional() @IsEnum(MaintenancePriority) priority?: MaintenancePriority;
  @ApiPropertyOptional({ enum: MaintenanceStatus }) @IsOptional() @IsEnum(MaintenanceStatus) status?: MaintenanceStatus;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() chargeableToTenant?: boolean;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsUUID('all', { message: 'Choose a technician' })
  assignedToId?: string | null;
}

export class CreateCostLineDto implements CreateCostLineRequest {
  @ApiProperty({ enum: CostLineType }) @IsEnum(CostLineType, { message: 'Choose labour or material' }) type!: CostLineType;
  @ApiProperty() @Trim() @IsString() @MinLength(2, { message: 'Describe the cost' }) @MaxLength(200) description!: string;
  @ApiProperty({ example: 2 })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Enter a quantity' })
  @Min(0.01, { message: 'Quantity must be above zero' })
  @Max(100_000)
  quantity!: number;
  @ApiProperty({ example: 450_000 }) @IsCents() @Min(0, { message: 'Unit cost cannot be negative' }) unitCostCents!: number;
}

export class MaintenanceFiltersDto extends ListQueryDto implements MaintenanceFilters {
  @ApiPropertyOptional({ enum: MaintenanceStatus }) @IsOptional() @IsEnum(MaintenanceStatus) status?: MaintenanceStatus;
  @ApiPropertyOptional({ enum: MaintenancePriority }) @IsOptional() @IsEnum(MaintenancePriority) priority?: MaintenancePriority;
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') unitId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') assignedToId?: string;
  @ApiPropertyOptional() @IsOptional() @BooleanQuery() @IsBoolean() chargeableToTenant?: boolean;
}
