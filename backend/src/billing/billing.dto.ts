import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AllocationTarget, InvoiceStatus, InvoiceType, PaymentMethod, PenaltyStatus, ReversalReasonType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  NotEquals,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import type {
  CreateInvoiceRequest,
  CreatePaymentRequest,
  GenerateInvoicesRequest,
  InvoiceFilters,
  LedgerFilters,
  ManualAllocation,
  PaymentFilters,
  PenaltyFilters,
  ReceiptFilters,
  ReversePaymentRequest,
  VoidInvoiceRequest,
  WaivePenaltyRequest,
} from '../contract/types';
import { ListQueryDto } from '../common/pagination/pagination';
import { IsCents, IsIsoDate, IsIsoDateTime, IsMonth, Trim } from '../common/validation/validators';

const ABOVE_ZERO = { message: 'Amount must be above zero' };
/** Reasons for money corrections are stored in the audit log (handover 4.3 and 4.4). */
export const MIN_REASON = 5;
const REASON = { message: `Give a reason of at least ${MIN_REASON} characters` };

export class CreateInvoiceDto implements CreateInvoiceRequest {
  @ApiProperty() @IsUUID('all', { message: 'Choose a lease' }) leaseId!: string;
  @ApiProperty({ enum: InvoiceType }) @IsEnum(InvoiceType) type!: InvoiceType;
  @ApiProperty() @Trim() @IsString() @MinLength(2, { message: 'Describe what the invoice is for' }) @MaxLength(200) description!: string;
  @ApiProperty() @IsCents() @Min(1, ABOVE_ZERO) amountCents!: number;
  @ApiProperty({ example: '2026-12-01' }) @IsIsoDate() issueDate!: string;
  @ApiProperty({ example: '2026-12-15' }) @IsIsoDate() dueDate!: string;

  @ApiPropertyOptional({ nullable: true, example: '2026-12' })
  @IsOptional()
  @ValidateIf((_o, value) => value !== null)
  @IsMonth()
  period?: string | null;
}

export class VoidInvoiceDto implements VoidInvoiceRequest {
  @ApiProperty() @Trim() @IsString() @MinLength(2, { message: 'Give a reason' }) @MaxLength(300) reason!: string;
}

export class GenerateInvoicesDto implements GenerateInvoicesRequest {
  @ApiProperty({ example: '2026-12' }) @IsMonth() period!: string;
}

export class InvoiceFiltersDto extends ListQueryDto implements InvoiceFilters {
  @ApiPropertyOptional({ enum: InvoiceStatus }) @IsOptional() @IsEnum(InvoiceStatus) status?: InvoiceStatus;
  @ApiPropertyOptional({ enum: InvoiceType }) @IsOptional() @IsEnum(InvoiceType) type?: InvoiceType;
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') leaseId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') tenantId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') unitId?: string;
  @ApiPropertyOptional() @IsOptional() @IsMonth() period?: string;
  @ApiPropertyOptional() @IsOptional() @IsIsoDate() dueFrom?: string;
  @ApiPropertyOptional() @IsOptional() @IsIsoDate() dueTo?: string;
}

export class ManualAllocationDto implements ManualAllocation {
  @ApiProperty({ enum: AllocationTarget }) @IsEnum(AllocationTarget) targetType!: AllocationTarget;
  @ApiPropertyOptional() @ValidateIf((o: ManualAllocationDto) => o.targetType === 'INVOICE') @IsUUID('all', { message: 'Choose an invoice' }) invoiceId?: string;
  @ApiPropertyOptional() @ValidateIf((o: ManualAllocationDto) => o.targetType === 'PENALTY') @IsUUID('all', { message: 'Choose a penalty' }) penaltyId?: string;
  @ApiProperty() @IsCents() @Min(1, ABOVE_ZERO) amountCents!: number;
}

export class CreatePaymentDto implements CreatePaymentRequest {
  @ApiProperty() @IsUUID('all', { message: 'Choose a lease' }) leaseId!: string;
  @ApiProperty() @IsCents() @Min(1, ABOVE_ZERO) amountCents!: number;

  @ApiProperty({ enum: PaymentMethod })
  @IsEnum(PaymentMethod, { message: 'Choose a payment method' })
  @NotEquals('DEPOSIT_ADJUSTMENT', { message: 'Deposit adjustments are created by settlements' })
  method!: PaymentMethod;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_o, value) => value !== null)
  @Trim()
  @IsString()
  @MaxLength(60, { message: 'Keep the reference under 60 characters' })
  reference?: string | null;

  @ApiPropertyOptional({ example: '2026-12-02T12:00:00+05:30' }) @IsOptional() @IsIsoDateTime() paidAt?: string;
  @ApiProperty({ enum: ['AUTO', 'MANUAL'] }) @IsIn(['AUTO', 'MANUAL'], { message: 'Choose AUTO or MANUAL' }) allocationMode!: 'AUTO' | 'MANUAL';

  @ApiPropertyOptional({ type: [ManualAllocationDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ManualAllocationDto)
  allocations?: ManualAllocationDto[];
}

export class ReversePaymentDto implements ReversePaymentRequest {
  @ApiProperty({ enum: ReversalReasonType }) @IsEnum(ReversalReasonType, { message: 'Choose why the payment is reversed' }) reasonType!: ReversalReasonType;
  @ApiProperty() @Trim() @IsString(REASON) @MinLength(MIN_REASON, REASON) @MaxLength(300) reason!: string;
}

export class PaymentFiltersDto extends ListQueryDto implements PaymentFilters {
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') leaseId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') tenantId?: string;
  @ApiPropertyOptional({ enum: PaymentMethod }) @IsOptional() @IsEnum(PaymentMethod) method?: PaymentMethod;
  @ApiPropertyOptional() @IsOptional() @IsIsoDate() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsIsoDate() to?: string;
}

export class ReceiptFiltersDto extends ListQueryDto implements ReceiptFilters {
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') leaseId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') tenantId?: string;
  @ApiPropertyOptional() @IsOptional() @IsIsoDate() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsIsoDate() to?: string;
}

export class LedgerFiltersDto extends ListQueryDto implements LedgerFilters {
  @ApiPropertyOptional() @IsOptional() @IsIsoDate() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsIsoDate() to?: string;
}

export class PenaltyFiltersDto extends ListQueryDto implements PenaltyFilters {
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') leaseId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') tenantId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID('all') invoiceId?: string;
  @ApiPropertyOptional({ enum: PenaltyStatus }) @IsOptional() @IsEnum(PenaltyStatus) status?: PenaltyStatus;
  @ApiPropertyOptional() @IsOptional() @IsIsoDate() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsIsoDate() to?: string;
}

export class WaivePenaltyDto implements WaivePenaltyRequest {
  @ApiProperty() @Trim() @IsString(REASON) @MinLength(MIN_REASON, REASON) @MaxLength(300) reason!: string;
}
