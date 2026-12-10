import { Body, Controller, Get, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type {
  CreatePaymentResponse,
  GenerateInvoicesResponse,
  Invoice,
  InvoiceDetail,
  LeaseBalance,
  LedgerEntry,
  OutstandingCharge,
  Paginated,
  Payment,
  PaymentDetail,
  Penalty,
  Receipt,
} from '../contract/types';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { sendPdf } from '../documents/simple-pdf';
import { uuidParam } from '../properties/properties.controller';
import {
  CreateInvoiceDto,
  CreatePaymentDto,
  GenerateInvoicesDto,
  InvoiceFiltersDto,
  LedgerFiltersDto,
  PaymentFiltersDto,
  PenaltyFiltersDto,
  ReceiptFiltersDto,
  ReversePaymentDto,
  VoidInvoiceDto,
  WaivePenaltyDto,
} from './billing.dto';
import { InvoicesService } from './invoices.service';
import { LeaseAccountsService } from './lease-accounts.service';
import { PaymentsService } from './payments.service';
import { PenaltiesService } from './penalties.service';

const READERS = ['SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'TENANT'] as const;

@ApiTags('invoices')
@ApiBearerAuth()
@Controller('invoices')
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Roles(...READERS)
  @Get()
  list(@Query() query: InvoiceFiltersDto, @CurrentUser() user: AuthUser): Promise<Paginated<Invoice>> {
    return this.invoices.list(query, user);
  }

  @Roles('SUPER_ADMIN', 'ACCOUNTANT')
  @Post()
  create(@Body() body: CreateInvoiceDto): Promise<Invoice> {
    return this.invoices.create(body);
  }

  @Roles('SUPER_ADMIN', 'ACCOUNTANT')
  @Post('generate')
  @HttpCode(200)
  generate(@Body() body: GenerateInvoicesDto): Promise<GenerateInvoicesResponse> {
    return this.invoices.generate(body.period);
  }

  @Roles(...READERS)
  @Get(':id')
  get(@Param('id', uuidParam('Invoice')) id: string, @CurrentUser() user: AuthUser): Promise<InvoiceDetail> {
    return this.invoices.get(id, user);
  }

  @Roles('SUPER_ADMIN', 'ACCOUNTANT')
  @Post(':id/send')
  @HttpCode(200)
  send(@Param('id', uuidParam('Invoice')) id: string): Promise<Invoice> {
    return this.invoices.send(id);
  }

  @Roles('SUPER_ADMIN', 'ACCOUNTANT')
  @Post(':id/void')
  @HttpCode(200)
  void(@Param('id', uuidParam('Invoice')) id: string, @Body() body: VoidInvoiceDto): Promise<Invoice> {
    return this.invoices.void(id, body.reason);
  }

  @Roles(...READERS)
  @Get(':id/pdf')
  async pdf(@Param('id', uuidParam('Invoice')) id: string, @CurrentUser() user: AuthUser, @Res() res: Response): Promise<void> {
    const file = await this.invoices.pdf(id, user);
    sendPdf(res, file.bytes, file.filename);
  }
}

@ApiTags('payments')
@ApiBearerAuth()
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Roles(...READERS)
  @Get()
  list(@Query() query: PaymentFiltersDto, @CurrentUser() user: AuthUser): Promise<Paginated<Payment>> {
    return this.payments.list(query, user);
  }

  @Roles('SUPER_ADMIN', 'ACCOUNTANT')
  @Post()
  create(@Body() body: CreatePaymentDto, @CurrentUser() user: AuthUser): Promise<CreatePaymentResponse> {
    return this.payments.create(body, user);
  }

  @Roles(...READERS)
  @Get(':id')
  get(@Param('id', uuidParam('Payment')) id: string, @CurrentUser() user: AuthUser): Promise<PaymentDetail> {
    return this.payments.get(id, user);
  }

  @Roles('SUPER_ADMIN', 'ACCOUNTANT')
  @Post(':id/reverse')
  @HttpCode(200)
  reverse(
    @Param('id', uuidParam('Payment')) id: string,
    @Body() body: ReversePaymentDto,
    @CurrentUser() user: AuthUser,
  ): Promise<PaymentDetail> {
    return this.payments.reverse(id, body, user);
  }
}

@ApiTags('receipts')
@ApiBearerAuth()
@Controller('receipts')
export class ReceiptsController {
  constructor(private readonly payments: PaymentsService) {}

  @Roles(...READERS)
  @Get()
  list(@Query() query: ReceiptFiltersDto, @CurrentUser() user: AuthUser): Promise<Paginated<Receipt>> {
    return this.payments.receipts(query, user);
  }

  @Roles(...READERS)
  @Get(':id')
  get(@Param('id', uuidParam('Receipt')) id: string, @CurrentUser() user: AuthUser): Promise<Receipt> {
    return this.payments.receipt(id, user);
  }

  @Roles(...READERS)
  @Get(':id/pdf')
  async pdf(@Param('id', uuidParam('Receipt')) id: string, @CurrentUser() user: AuthUser, @Res() res: Response): Promise<void> {
    const file = await this.payments.receiptPdf(id, user);
    sendPdf(res, file.bytes, file.filename);
  }
}

@ApiTags('penalties')
@ApiBearerAuth()
@Controller('penalties')
export class PenaltiesController {
  constructor(private readonly penalties: PenaltiesService) {}

  @Roles(...READERS)
  @Get()
  list(@Query() query: PenaltyFiltersDto, @CurrentUser() user: AuthUser): Promise<Paginated<Penalty>> {
    return this.penalties.list(query, user);
  }

  @Roles(...READERS)
  @Get(':id')
  get(@Param('id', uuidParam('Penalty')) id: string, @CurrentUser() user: AuthUser): Promise<Penalty> {
    return this.penalties.get(id, user);
  }

  @Roles('SUPER_ADMIN')
  @Post(':id/waive')
  @HttpCode(200)
  waive(@Param('id', uuidParam('Penalty')) id: string, @Body() body: WaivePenaltyDto, @CurrentUser() user: AuthUser): Promise<Penalty> {
    return this.penalties.waive(id, body.reason, user);
  }
}

/** Money views of one lease, next to the lease routes (handover 3.5). */
@ApiTags('leases')
@ApiBearerAuth()
@Controller('leases')
export class LeaseAccountsController {
  constructor(private readonly accounts: LeaseAccountsService) {}

  @Roles(...READERS)
  @Get(':id/balance')
  balance(@Param('id', uuidParam('Lease')) id: string, @CurrentUser() user: AuthUser): Promise<LeaseBalance> {
    return this.accounts.balance(id, user);
  }

  @Roles(...READERS)
  @Get(':id/outstanding-charges')
  outstanding(@Param('id', uuidParam('Lease')) id: string, @CurrentUser() user: AuthUser): Promise<OutstandingCharge[]> {
    return this.accounts.outstandingCharges(id, user);
  }

  @Roles(...READERS)
  @Get(':id/ledger')
  ledger(
    @Param('id', uuidParam('Lease')) id: string,
    @Query() query: LedgerFiltersDto,
    @CurrentUser() user: AuthUser,
  ): Promise<Paginated<LedgerEntry>> {
    return this.accounts.ledger(id, query, user);
  }
}
