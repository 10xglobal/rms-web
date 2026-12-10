import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength } from 'class-validator';
import type {
  CreateExpenseCategoryRequest,
  CreateExpenseRequest,
  ExpenseFilters,
  UpdateExpenseCategoryRequest,
  UpdateExpenseRequest,
} from '../contract/types';
import { ListQueryDto } from '../common/pagination/pagination';
import { BooleanQuery, IsCents, IsIsoDate, Trim } from '../common/validation/validators';

const NAME = { message: 'Name the category (at least 2 characters)' };
const AMOUNT = { message: 'Amount must be above zero' };
const VENDOR = { message: 'Enter the vendor' };
const DESCRIPTION = { message: 'Describe the expense' };

export class CreateExpenseCategoryDto implements CreateExpenseCategoryRequest {
  @ApiProperty() @Trim() @IsString(NAME) @MinLength(2, NAME) @MaxLength(80) name!: string;
  @ApiProperty() @IsBoolean() recurringDefault!: boolean;
}

export class UpdateExpenseCategoryDto implements UpdateExpenseCategoryRequest {
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString(NAME) @MinLength(2, NAME) @MaxLength(80) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() recurringDefault?: boolean;
}

export class CreateExpenseDto implements CreateExpenseRequest {
  @ApiProperty() @IsUUID('all', { message: 'Choose a category' }) categoryId!: string;
  @ApiProperty({ example: 9_500_000 }) @IsCents() @Min(1, AMOUNT) amountCents!: number;
  @ApiProperty({ example: '2026-12-01' }) @IsIsoDate() date!: string;
  @ApiProperty() @Trim() @IsString(VENDOR) @MinLength(1, VENDOR) @MaxLength(120) vendor!: string;
  @ApiProperty() @Trim() @IsString(DESCRIPTION) @MinLength(1, DESCRIPTION) @MaxLength(500) description!: string;
  @ApiProperty() @IsBoolean() recurring!: boolean;
}

export class UpdateExpenseDto implements UpdateExpenseRequest {
  @ApiPropertyOptional() @IsOptional() @IsUUID('all', { message: 'Choose a category' }) categoryId?: string;
  @ApiPropertyOptional() @IsOptional() @IsCents() @Min(1, AMOUNT) amountCents?: number;
  @ApiPropertyOptional() @IsOptional() @IsIsoDate() date?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString(VENDOR) @MinLength(1, VENDOR) @MaxLength(120) vendor?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString(DESCRIPTION) @MinLength(1, DESCRIPTION) @MaxLength(500) description?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() recurring?: boolean;
}

export class ExpenseFiltersDto extends ListQueryDto implements ExpenseFilters {
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') categoryId?: string;
  @ApiPropertyOptional() @IsOptional() @BooleanQuery() @IsBoolean() recurring?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsIsoDate() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsIsoDate() to?: string;
}
