import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LeaseStatus } from '@prisma/client';
import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import type {
  CreateLeaseRequest,
  LeaseFilters,
  RenewLeaseRequest,
  TerminateLeaseRequest,
  UpdateLeaseRequest,
} from '../contract/types';
import { ListQueryDto } from '../common/pagination/pagination';
import { IntQuery, IsCents, IsIsoDate, Trim } from '../common/validation/validators';

const DUE_DAY = { message: 'Choose a day from 1 to 28' };
const BPS = { message: 'Use a rate from 0% to 100%' };

export class CreateLeaseDto implements CreateLeaseRequest {
  @ApiProperty() @IsUUID('all', { message: 'Choose a unit' }) unitId!: string;
  @ApiProperty() @IsUUID('all', { message: 'Choose a tenant' }) tenantId!: string;
  @ApiProperty({ example: '2026-12-01' }) @IsIsoDate() startDate!: string;
  @ApiProperty({ example: '2027-11-30' }) @IsIsoDate() endDate!: string;
  @ApiProperty() @IsCents() @Min(1, { message: 'Enter an amount greater than zero' }) monthlyRentCents!: number;
  @ApiProperty() @IsCents() depositCents!: number;
  @ApiProperty({ minimum: 1, maximum: 28 }) @IsInt(DUE_DAY) @Min(1, DUE_DAY) @Max(28, DUE_DAY) dueDay!: number;

  @ApiPropertyOptional({ nullable: true, type: Number })
  @IsOptional()
  @ValidateIf((_o, value) => value !== null)
  @IsInt(BPS)
  @Min(0, BPS)
  @Max(10_000, BPS)
  rentIncreaseBps?: number | null;
}

export class UpdateLeaseDto implements UpdateLeaseRequest {
  @ApiPropertyOptional() @IsOptional() @IsIsoDate() endDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt(DUE_DAY) @Min(1, DUE_DAY) @Max(28, DUE_DAY) dueDay?: number;
  @ApiPropertyOptional() @IsOptional() @IsCents() depositCents?: number;

  @ApiPropertyOptional({ nullable: true, type: Number })
  @IsOptional()
  @ValidateIf((_o, value) => value !== null)
  @IsInt(BPS)
  @Min(0, BPS)
  @Max(10_000, BPS)
  rentIncreaseBps?: number | null;
}

export class RenewLeaseDto implements RenewLeaseRequest {
  @ApiProperty() @IsIsoDate() endDate!: string;
  @ApiPropertyOptional() @IsOptional() @IsCents() @Min(1, { message: 'Enter an amount greater than zero' }) monthlyRentCents?: number;
}

export class TerminateLeaseDto implements TerminateLeaseRequest {
  @ApiProperty() @IsIsoDate() moveOutDate!: string;
  @ApiProperty() @Trim() @IsString() @MinLength(2, { message: 'Give a short reason' }) reason!: string;
}

export class LeaseFiltersDto extends ListQueryDto implements LeaseFilters {
  @ApiPropertyOptional({ enum: LeaseStatus }) @IsOptional() @IsEnum(LeaseStatus) status?: LeaseStatus;
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') tenantId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') unitId?: string;
  @ApiPropertyOptional() @IsOptional() @IntQuery() @IsInt() @Min(0) expiringWithinDays?: number;
}

/** Multipart text field that travels with the agreement file. */
export class AgreementUploadDto {
  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(300, { message: 'Keep the note under 300 characters' })
  notes?: string;
}
