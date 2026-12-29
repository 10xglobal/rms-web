import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import type { DashboardQuery, DashboardSummary } from '../contract/types';
import { Roles } from '../common/auth/decorators';
import { DashboardService } from './dashboard.service';

/** Months "YYYY-MM". Invalid values fall back to the default range, like the mock. */
export class DashboardQueryDto implements DashboardQuery {
  @ApiPropertyOptional({ example: '2026-01' }) @IsOptional() @IsString() from?: string;
  @ApiPropertyOptional({ example: '2026-12' }) @IsOptional() @IsString() to?: string;
}

@ApiTags('dashboard')
@ApiBearerAuth()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Roles('SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'MAINTENANCE')
  @Get('summary')
  summary(@Query() query: DashboardQueryDto): Promise<DashboardSummary> {
    return this.dashboard.summary(query);
  }
}
