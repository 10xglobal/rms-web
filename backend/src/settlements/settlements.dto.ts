import { ApiPropertyOptional } from '@nestjs/swagger';
import { SettlementStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import type { SettlementFilters } from '../contract/types';
import { ListQueryDto } from '../common/pagination/pagination';

export class SettlementFiltersDto extends ListQueryDto implements SettlementFilters {
  @ApiPropertyOptional({ enum: SettlementStatus }) @IsOptional() @IsEnum(SettlementStatus) status?: SettlementStatus;
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') leaseId?: string;
}
