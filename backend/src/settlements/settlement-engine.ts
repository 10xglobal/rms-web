import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { BillingEngine } from '../billing/billing-engine';
import { Errors } from '../common/errors/api-error';
import { type Cents, fromCents, toCents } from '../common/money/money';
import type { IsoDate } from '../common/time/dates';
import { settlementRefund } from '../inventory/inspection-rules';
import { LIVE_LEASE_STATUSES } from '../leases/lease-status';

type Tx = Prisma.TransactionClient;

export interface CompletedSettlement {
  settlementId: string;
  leaseId: string;
  tenantId: string;
  unitNo: string;
  refundCents: Cents;
}

/**
 * Deposit settlement rules (handover 4.10), shared by the API and the seed. Callers pass a
 * transaction. Money moves only through the billing engine, so the ledger stays the single truth.
 */
@Injectable()
export class SettlementEngine {
  constructor(private readonly billing: BillingEngine) {}

  /**
   * Creates the DRAFT, or recalculates it in place while DRAFT or PENDING_APPROVAL (signatures are
   * kept). Figures come from the lease balance now and the latest move-out inspection.
   */
  async calculate(tx: Tx, leaseId: string, today: IsoDate, at: Date): Promise<string> {
    await this.billing.lockLease(tx, leaseId);
    const lease = await tx.lease.findUniqueOrThrow({ where: { id: leaseId }, select: { status: true, deposit: true } });
    if (lease.status !== 'MOVE_OUT') throw Errors.conflict('Start the move-out first: the lease must be in MOVE_OUT status');
    const inspection = await tx.inspection.findFirst({
      where: { leaseId, type: 'MOVE_OUT' },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      select: { id: true, status: true, totalDeduction: true },
    });
    if (!inspection || (inspection.status !== 'COMPLETED' && inspection.status !== 'SIGNED')) {
      throw Errors.conflict('Complete the move-out inspection before calculating the settlement');
    }
    const existing = await tx.depositSettlement.findUnique({ where: { leaseId }, select: { id: true, status: true } });
    if (existing && (existing.status === 'APPROVED' || existing.status === 'COMPLETED')) {
      throw Errors.conflict('The settlement has been approved and can no longer be recalculated');
    }
    const balance = await this.billing.leaseBalance(tx, leaseId, today);
    const figures = {
      depositCents: toCents(lease.deposit),
      outstandingRentCents: balance.rentDueCents,
      penaltiesCents: balance.penaltiesDueCents,
      maintenanceCents: balance.maintenanceDueCents,
      damagesCents: toCents(inspection.totalDeduction),
    };
    const data = {
      deposit: fromCents(figures.depositCents),
      outstandingRent: fromCents(figures.outstandingRentCents),
      penalties: fromCents(figures.penaltiesCents),
      maintenance: fromCents(figures.maintenanceCents),
      damages: fromCents(figures.damagesCents),
      refund: fromCents(settlementRefund(figures)),
      moveOutInspectionId: inspection.id,
    };
    if (existing) {
      await tx.depositSettlement.update({ where: { id: existing.id }, data });
      return existing.id;
    }
    const created = await tx.depositSettlement.create({ data: { leaseId, ...data, status: 'DRAFT', createdAt: at } });
    return created.id;
  }

  async approve(tx: Tx, id: string, userId: string, at: Date): Promise<void> {
    const row = await tx.depositSettlement.findUnique({ where: { id }, select: { status: true } });
    if (!row) throw Errors.notFound('Settlement');
    if (row.status !== 'PENDING_APPROVAL') throw Errors.conflict('Both the tenant and the manager must sign before approval');
    await tx.depositSettlement.update({ where: { id }, data: { status: 'APPROVED', approvedById: userId, approvedAt: at } });
  }

  /**
   * Posts damages, applies the deposit and records the refund, then closes the lease (handover
   * 4.10, completion steps 1 to 4). The status check runs after the lease lock, so a second call
   * waits for the first and then fails with 409 instead of posting twice.
   */
  async complete(tx: Tx, id: string, opts: { userId: string; today: IsoDate; at: Date }): Promise<CompletedSettlement> {
    const head = await tx.depositSettlement.findUnique({ where: { id }, select: { leaseId: true } });
    if (!head) throw Errors.notFound('Settlement');
    await this.billing.lockLease(tx, head.leaseId);
    const s = await tx.depositSettlement.findUniqueOrThrow({
      where: { id },
      include: { lease: { select: { id: true, tenantId: true, unitId: true, unit: { select: { unitNo: true } } } } },
    });
    if (s.status !== 'APPROVED') throw Errors.conflict('Only an approved settlement can be completed');

    const deposit = toCents(s.deposit);
    const damages = toCents(s.damages);
    const refund = toCents(s.refund);
    const totalOwed = toCents(s.outstandingRent) + toCents(s.penalties) + toCents(s.maintenance) + damages;
    const base = { leaseId: s.leaseId, sourceType: 'SETTLEMENT', sourceId: s.id, at: opts.at };

    if (damages > 0) {
      await this.billing.postLedger(tx, { ...base, type: 'ADJUSTMENT', debitCents: damages, description: 'Damage charges from move-out inspection' });
    }
    const applied = Math.min(deposit, totalOwed);
    if (applied > 0) {
      await this.billing.recordPayment(
        tx,
        {
          leaseId: s.leaseId,
          amountCents: applied,
          method: 'DEPOSIT_ADJUSTMENT',
          reference: `Settlement ${s.id}`,
          paidAt: opts.at,
          mode: 'AUTO',
          recordedById: opts.userId,
          noReceipt: true,
        },
        opts.today,
      );
    }
    if (refund > 0) {
      // The deposit is held outside the ledger, so the unused part is credited before it is paid
      // out. Without the credit a refunded lease would close showing the refund as owed.
      await this.billing.postLedger(tx, { ...base, type: 'ADJUSTMENT', creditCents: refund, description: 'Security deposit balance returned' });
      await this.billing.postLedger(tx, { ...base, type: 'ADJUSTMENT', debitCents: refund, description: 'Deposit refund paid to tenant' });
    }

    await tx.depositSettlement.update({ where: { id }, data: { status: 'COMPLETED', completedAt: opts.at } });
    await tx.lease.update({ where: { id: s.leaseId }, data: { status: 'CLOSED' } });
    const [otherUnitLease, otherTenantLease] = await Promise.all([
      tx.lease.count({ where: { unitId: s.lease.unitId, id: { not: s.leaseId }, status: { in: LIVE_LEASE_STATUSES } } }),
      tx.lease.count({ where: { tenantId: s.lease.tenantId, id: { not: s.leaseId }, status: { in: LIVE_LEASE_STATUSES } } }),
    ]);
    if (otherUnitLease === 0) await tx.unit.update({ where: { id: s.lease.unitId }, data: { status: 'VACANT' } });
    if (otherTenantLease === 0) await tx.tenant.update({ where: { id: s.lease.tenantId }, data: { status: 'FORMER' } });
    return { settlementId: s.id, leaseId: s.leaseId, tenantId: s.lease.tenantId, unitNo: s.lease.unit.unitNo, refundCents: refund };
  }
}
