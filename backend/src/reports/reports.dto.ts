import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { EXPORT_FORMATS, type ExportFormat, type IncomeExpenseQuery, type ProfitLossQuery, type TenantStatementQuery } from '../contract/types';
import { IntQuery, IsIsoDate, IsMonth } from '../common/validation/validators';

export class ReportQueryDto {
  @ApiPropertyOptional({ enum: EXPORT_FORMATS, default: 'json' })
  @IsOptional()
  @IsIn(EXPORT_FORMATS, { message: 'Choose json, pdf or xlsx' })
  format?: ExportFormat;
}

export class TenantStatementQueryDto extends ReportQueryDto implements TenantStatementQuery {
  @ApiProperty() @IsUUID('all', { message: 'Choose a lease' }) @IsNotEmpty({ message: 'Required' }) leaseId!: string;
  @ApiPropertyOptional() @IsOptional() @IsIsoDate() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsIsoDate() to?: string;
}

export class IncomeExpenseQueryDto extends ReportQueryDto implements IncomeExpenseQuery {
  @ApiProperty({ example: '2026-11' }) @IsNotEmpty({ message: 'Use the format YYYY-MM' }) @IsMonth() month!: string;
}

export class ProfitLossQueryDto extends ReportQueryDto implements ProfitLossQuery {
  @ApiProperty({ example: 2026 })
  @IntQuery()
  @IsInt({ message: 'Enter a four digit year' })
  @Min(2000, { message: 'Enter a four digit year' })
  @Max(2100, { message: 'Enter a four digit year' })
  year!: number;
}
