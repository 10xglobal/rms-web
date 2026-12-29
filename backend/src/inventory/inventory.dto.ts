import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { InspectionStatus, InspectionType, InventoryCategory, ItemCondition } from '@prisma/client';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import {
  SIGNER_TYPES,
  type CreateInspectionRequest,
  type CreateInventoryItemRequest,
  type CreateSignatureRequest,
  type InspectionFilters,
  type InventoryFilters,
  type SignerType,
  type UpdateInspectionLineRequest,
  type UpdateInventoryItemRequest,
} from '../contract/types';
import { ListQueryDto } from '../common/pagination/pagination';
import { IsCents, IsIsoDate, Trim } from '../common/validation/validators';

const NAME = { message: 'Name the item' };
const QUANTITY = { message: 'Quantity must be at least 1' };

export class CreateInventoryItemDto implements CreateInventoryItemRequest {
  @ApiProperty() @IsUUID('all', { message: 'Choose a unit' }) unitId!: string;
  @ApiProperty({ enum: InventoryCategory }) @IsEnum(InventoryCategory, { message: 'Choose a category' }) category!: InventoryCategory;
  @ApiProperty() @Trim() @IsString(NAME) @MinLength(1, NAME) @MaxLength(120) name!: string;
  @ApiProperty() @IsInt(QUANTITY) @Min(1, QUANTITY) quantity!: number;
  @ApiProperty({ enum: ItemCondition }) @IsEnum(ItemCondition, { message: 'Choose a condition' }) condition!: ItemCondition;
  @ApiProperty({ nullable: true }) @IsOptional() @ValidateIf((_o, v) => v !== null) @Trim() @IsString() @MaxLength(500) remarks!: string | null;
  @ApiProperty() @IsCents() @Min(0, { message: 'Replacement cost cannot be negative' }) replacementCostCents!: number;
}

export class UpdateInventoryItemDto implements UpdateInventoryItemRequest {
  @ApiPropertyOptional({ enum: InventoryCategory }) @IsOptional() @IsEnum(InventoryCategory) category?: InventoryCategory;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString(NAME) @MinLength(1, NAME) @MaxLength(120) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt(QUANTITY) @Min(1, QUANTITY) quantity?: number;
  @ApiPropertyOptional({ enum: ItemCondition }) @IsOptional() @IsEnum(ItemCondition) condition?: ItemCondition;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @ValidateIf((_o, v) => v !== null) @Trim() @IsString() @MaxLength(500) remarks?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsCents() @Min(0, { message: 'Replacement cost cannot be negative' }) replacementCostCents?: number;
}

export class InventoryFiltersDto extends ListQueryDto implements InventoryFilters {
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') unitId?: string;
  @ApiPropertyOptional({ enum: InventoryCategory }) @IsOptional() @IsEnum(InventoryCategory) category?: InventoryCategory;
  @ApiPropertyOptional({ enum: ItemCondition }) @IsOptional() @IsEnum(ItemCondition) condition?: ItemCondition;
}

export class CreateInspectionDto implements CreateInspectionRequest {
  @ApiProperty() @IsUUID('all', { message: 'Choose a lease' }) leaseId!: string;
  @ApiProperty({ enum: InspectionType }) @IsEnum(InspectionType, { message: 'Choose move in or move out' }) type!: InspectionType;
  @ApiProperty({ example: '2026-12-10' }) @IsIsoDate() date!: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID('all', { message: 'Choose an inspector' }) inspectorId?: string;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @ValidateIf((_o, v) => v !== null) @Trim() @IsString() @MaxLength(2000) notes?: string | null;
}

export class UpdateInspectionLineDto implements UpdateInspectionLineRequest {
  @ApiPropertyOptional() @IsOptional() @IsInt({ message: 'Quantity found must be zero or more' }) @Min(0, { message: 'Quantity found must be zero or more' }) quantityFound?: number;
  @ApiPropertyOptional({ enum: ItemCondition }) @IsOptional() @IsEnum(ItemCondition, { message: 'Choose a condition' }) condition?: ItemCondition;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @ValidateIf((_o, v) => v !== null) @Trim() @IsString() @MaxLength(500) remarks?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsCents() @Min(0, { message: 'A deduction cannot be negative' }) deductionCents?: number;
}

export class InspectionFiltersDto extends ListQueryDto implements InspectionFilters {
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') leaseId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') unitId?: string;
  @ApiPropertyOptional({ enum: InspectionType }) @IsOptional() @IsEnum(InspectionType) type?: InspectionType;
  @ApiPropertyOptional({ enum: InspectionStatus }) @IsOptional() @IsEnum(InspectionStatus) status?: InspectionStatus;
}

export class CreateSignatureDto implements CreateSignatureRequest {
  @ApiProperty({ enum: SIGNER_TYPES }) @IsIn(SIGNER_TYPES, { message: 'Choose tenant or manager' }) signerType!: SignerType;
  @ApiProperty() @Trim() @IsString({ message: "Enter the signer's name" }) @MinLength(2, { message: "Enter the signer's name" }) @MaxLength(120) signerName!: string;
  @ApiProperty({ description: 'PNG data URL from the signature pad' })
  @IsString({ message: 'Draw a signature first' })
  @MinLength(30, { message: 'Draw a signature first' })
  @MaxLength(4_000_000)
  imageDataUrl!: string;
}
