import { Body, Controller, Get, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { DepositSettlement, Paginated, SettlementDetail, Signature } from '../contract/types';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { sendPdf } from '../documents/simple-pdf';
import { CreateSignatureDto } from '../inventory/inventory.dto';
import { uuidParam } from '../properties/properties.controller';
import { SettlementFiltersDto } from './settlements.dto';
import { SettlementsService } from './settlements.service';

const READERS = ['SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'TENANT'] as const;

/** `POST /settlements/{leaseId}` takes a lease id, every other `{id}` is a settlement id. */
@ApiTags('settlements')
@ApiBearerAuth()
@Controller('settlements')
export class SettlementsController {
  constructor(private readonly settlements: SettlementsService) {}

  @Roles(...READERS)
  @Get()
  list(@Query() query: SettlementFiltersDto, @CurrentUser() user: AuthUser): Promise<Paginated<DepositSettlement>> {
    return this.settlements.list(query, user);
  }

  @Roles(...READERS)
  @Get(':id')
  get(@Param('id', uuidParam('Settlement')) id: string, @CurrentUser() user: AuthUser): Promise<SettlementDetail> {
    return this.settlements.get(id, user);
  }

  @Roles('SUPER_ADMIN', 'MANAGER')
  @Post(':leaseId')
  calculate(@Param('leaseId', uuidParam('Lease')) leaseId: string): Promise<SettlementDetail> {
    return this.settlements.calculate(leaseId);
  }

  @Roles('SUPER_ADMIN', 'MANAGER', 'TENANT')
  @Post(':id/signatures')
  sign(@Param('id', uuidParam('Settlement')) id: string, @Body() body: CreateSignatureDto, @CurrentUser() user: AuthUser): Promise<Signature> {
    return this.settlements.sign(id, body, user);
  }

  @Roles('SUPER_ADMIN', 'MANAGER')
  @Post(':id/approve')
  @HttpCode(200)
  approve(@Param('id', uuidParam('Settlement')) id: string, @CurrentUser() user: AuthUser): Promise<SettlementDetail> {
    return this.settlements.approve(id, user);
  }

  @Roles('SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT')
  @Post(':id/complete')
  @HttpCode(200)
  complete(@Param('id', uuidParam('Settlement')) id: string, @CurrentUser() user: AuthUser): Promise<SettlementDetail> {
    return this.settlements.complete(id, user);
  }

  @Roles(...READERS)
  @Get(':id/statement/pdf')
  async pdf(@Param('id', uuidParam('Settlement')) id: string, @CurrentUser() user: AuthUser, @Res() res: Response): Promise<void> {
    const file = await this.settlements.pdf(id, user);
    sendPdf(res, file.bytes, file.filename);
  }
}
