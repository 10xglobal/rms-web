import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UnitStatus, UnitType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import type {
  BankDetails,
  CreatePropertyRequest,
  CreateUnitRequest,
  UnitFilters,
  UpdatePropertyRequest,
  UpdateUnitRequest,
} from '../contract/types';
import { ListQueryDto } from '../common/pagination/pagination';
import { IntQuery, IsCents, IsPhone, Trim } from '../common/validation/validators';

export class BankDetailsDto implements BankDetails {
  @ApiProperty() @Trim() @IsString() @MinLength(2, { message: 'Enter the bank name' }) bankName!: string;
  @ApiProperty() @Trim() @IsString() @MinLength(2, { message: 'Enter the account name' }) accountName!: string;
  @ApiProperty() @Trim() @IsString() @MinLength(4, { message: 'Enter the account number' }) accountNumber!: string;
  @ApiProperty() @Trim() @IsString() @MinLength(2, { message: 'Enter the branch' }) branch!: string;
}

export class CreatePropertyDto implements CreatePropertyRequest {
  @ApiProperty() @Trim() @IsString() @MinLength(2, { message: 'Enter the property name' }) name!: string;
  @ApiProperty() @Trim() @IsString() @MinLength(2, { message: 'Enter the address' }) address!: string;
  @ApiProperty() @Trim() @IsString() @MinLength(2, { message: 'Enter the city' }) city!: string;
  @ApiProperty() @Trim() @IsString() @MinLength(2, { message: 'Enter the district' }) district!: string;
  @ApiProperty() @Trim() @IsPhone() contactPhone!: string;
  @ApiProperty() @Trim() @IsEmail({}, { message: 'Enter a valid email address' }) contactEmail!: string;

  @ApiPropertyOptional({ type: BankDetailsDto, nullable: true })
  @IsOptional()
  @ValidateIf((_o, value) => value !== null)
  @ValidateNested()
  @Type(() => BankDetailsDto)
  bank?: BankDetailsDto | null;
}

export class UpdatePropertyDto implements UpdatePropertyRequest {
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MinLength(2, { message: 'Enter the property name' }) name?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MinLength(2, { message: 'Enter the address' }) address?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MinLength(2, { message: 'Enter the city' }) city?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MinLength(2, { message: 'Enter the district' }) district?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsPhone() contactPhone?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsEmail({}, { message: 'Enter a valid email address' }) contactEmail?: string;

  @ApiPropertyOptional({ type: BankDetailsDto, nullable: true })
  @IsOptional()
  @ValidateIf((_o, value) => value !== null)
  @ValidateNested()
  @Type(() => BankDetailsDto)
  bank?: BankDetailsDto | null;
}

const whole = (label: string) => ({ message: `${label} must be a whole number` });

export class CreateUnitDto implements CreateUnitRequest {
  @ApiProperty() @IsUUID('all', { message: 'Choose a property' }) propertyId!: string;

  @ApiProperty({ example: 'A-101' })
  @Trim()
  @IsString()
  @MinLength(1, { message: 'Enter the unit number' })
  @MaxLength(12, { message: 'Use 12 characters or fewer' })
  unitNo!: string;

  @ApiProperty({ enum: UnitType }) @IsEnum(UnitType, { message: 'Choose a unit type' }) type!: UnitType;

  @ApiProperty() @IsInt(whole('The floor')) @Min(0, { message: 'The floor must be 0 to 60' }) @Max(60, { message: 'The floor must be 0 to 60' }) floor!: number;

  @ApiProperty()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Enter the size in square feet' })
  @Min(0.01, { message: 'Size must be greater than zero' })
  sizeSqft!: number;

  @ApiProperty() @IsInt(whole('The bedrooms')) @Min(0, { message: 'The bedrooms must be 0 to 10' }) @Max(10, { message: 'The bedrooms must be 0 to 10' }) bedrooms!: number;

  @ApiProperty({ description: 'Cents' }) @IsCents() @Min(1, { message: 'Enter a valid amount greater than zero' }) baseRentCents!: number;
}

export class UpdateUnitDto implements UpdateUnitRequest {
  @ApiPropertyOptional() @IsOptional() @IsUUID('all', { message: 'Choose a property' }) propertyId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MinLength(1, { message: 'Enter the unit number' })
  @MaxLength(12, { message: 'Use 12 characters or fewer' })
  unitNo?: string;

  @ApiPropertyOptional({ enum: UnitType }) @IsOptional() @IsEnum(UnitType, { message: 'Choose a unit type' }) type?: UnitType;
  @ApiPropertyOptional() @IsOptional() @IsInt(whole('The floor')) @Min(0, { message: 'The floor must be 0 to 60' }) @Max(60, { message: 'The floor must be 0 to 60' }) floor?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Enter the size in square feet' }) @Min(0.01, { message: 'Size must be greater than zero' }) sizeSqft?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt(whole('The bedrooms')) @Min(0, { message: 'The bedrooms must be 0 to 10' }) @Max(10, { message: 'The bedrooms must be 0 to 10' }) bedrooms?: number;
  @ApiPropertyOptional() @IsOptional() @IsCents() @Min(1, { message: 'Enter a valid amount greater than zero' }) baseRentCents?: number;
  @ApiPropertyOptional({ enum: UnitStatus }) @IsOptional() @IsEnum(UnitStatus, { message: 'Choose a status' }) status?: UnitStatus;
}

export class UnitFiltersDto extends ListQueryDto implements UnitFilters {
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') propertyId?: string;
  @ApiPropertyOptional({ enum: UnitStatus }) @IsOptional() @IsEnum(UnitStatus) status?: UnitStatus;
  @ApiPropertyOptional({ enum: UnitType }) @IsOptional() @IsEnum(UnitType) type?: UnitType;
  @ApiPropertyOptional() @IsOptional() @IntQuery() @IsInt() floor?: number;
}
