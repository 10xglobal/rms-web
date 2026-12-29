import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import type { CreateRentRevisionRequest, RentRevisionFilters } from '../contract/types';
import { ListQueryDto } from '../common/pagination/pagination';
import { IsIsoDate } from '../common/validation/validators';

const RATE = { message: 'Use a rate from 0.01% to 100%' };

export class CreateRentRevisionDto implements CreateRentRevisionRequest {
  @ApiProperty({ example: '2027-01-01' }) @IsIsoDate() effectiveDate!: string;
  @ApiProperty({ minimum: 1, maximum: 10_000, description: 'Basis points, 1000 is 10%' })
  @IsInt(RATE)
  @Min(1, RATE)
  @Max(10_000, RATE)
  rateBps!: number;
}

export class RentRevisionFiltersDto extends ListQueryDto implements RentRevisionFilters {
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') leaseId?: string;
  @ApiPropertyOptional() @IsOptional() @IsIsoDate() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsIsoDate() to?: string;
}
