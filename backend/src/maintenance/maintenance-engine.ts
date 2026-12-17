import { Injectable } from '@nestjs/common';
import type { CostLineType, MaintenancePriority, Prisma } from '@prisma/client';
import { BillingEngine } from '../billing/billing-engine';
import { Errors } from '../common/errors/api-error';
import { type Cents, fromCents, toCents } from '../common/money/money';
import { DocumentSequenceService } from '../common/sequences/document-sequence.service';
import { addDays, colomboDateOf, dbDate, type IsoDate } from '../common/time/dates';
import { LIVE_LEASE_STATUSES } from '../leases/lease-status';

type Tx = Prisma.TransactionClient;

/** Category that non chargeable repairs are posted to (handover 4.7). Seeded and never deleted. */
export const REPAIRS_CATEGORY = 'Repairs';
/** Days a maintenance invoice gives the tenant to pay. */
export const MAINTENANCE_DUE_DAYS = 14;

export interface NewJob {
  unitId: string;
  title: string;
  description: string;
  priority: MaintenancePriority;
  chargeableToTenant: boolean;
  assignedToId: string | null;
  requestedById: string | null;
  reportedAt: Date;
}

export interface NewCostLine {
  type: CostLineType;
  description: string;
  quantity: number;
  unitCostCents: Cents;
}

export interface CompletionResult {
  invoiceId: string | null;
  expenseId: string | null;
}

/** quantity x unit cost, rounded to whole cents. */
export function costLineTotal(quantity: number, unitCostCents: Cents): Cents {
  return Math.round(quantity * unitCostCents);
}

/**
 * Maintenance money rules (handover 4.7), shared by the API and the seed. Callers pass a
 * transaction. Invoices go through the billing engine, so the ledger stays the single truth.
 */
@Injectable()
export class MaintenanceEngine {
  constructor(
    private readonly billing: BillingEngine,
    private readonly sequences: DocumentSequenceService,
  ) {}

  /** The unit's live lease right now, which the job is linked to (null for an empty unit). */
  async liveLeaseForUnit(db: Tx, unitId: string): Promise<{ id: string; tenantId: string } | null> {
    return db.lease.findFirst({
      where: { unitId, status: { in: LIVE_LEASE_STATUSES } },
      orderBy: { startDate: 'desc' },
      select: { id: true, tenantId: true },
    });
  }

  /** REQUESTED, or APPROVED when created with an assignee. Numbered MJ-YYYY-NNNN. */
  async createJob(tx: Tx, input: NewJob): Promise<string> {
    const unit = await tx.unit.findUnique({ where: { id: input.unitId }, select: { id: true } });
    if (!unit) throw Errors.invalid('Choose a unit', { unitId: ['Unit not found'] });
    const lease = await this.liveLeaseForUnit(tx, unit.id);
    const year = Number(colomboDateOf(input.reportedAt).slice(0, 4));
    const job = await tx.maintenanceJob.create({
      data: {
        number: await this.sequences.next(tx, 'MJ', year),
        unitId: unit.id,
        leaseId: lease?.id ?? null,
        title: input.title,
        description: input.description,
        priority: input.priority,
        status: input.assignedToId ? 'APPROVED' : 'REQUESTED',
        chargeableToTenant: input.chargeableToTenant,
        assignedToId: input.assignedToId,
        requestedById: input.requestedById,
        reportedAt: input.reportedAt,
      },
    });
    return job.id;
  }

  async addCostLine(tx: Tx, jobId: string, input: NewCostLine, at: Date): Promise<string> {
    const job = await tx.maintenanceJob.findUnique({ where: { id: jobId }, select: { status: true, invoiceId: true } });
    if (!job) throw Errors.notFound('Maintenance job');
    if (job.status === 'CANCELLED') throw Errors.conflict('Cannot add costs to a cancelled job');
    if (job.invoiceId) throw Errors.conflict('The maintenance invoice has been issued, costs are locked');
    // Lines are listed and invoiced in entry order, so two lines never share a timestamp.
    const last = await tx.costLine.findFirst({ where: { jobId }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
    const createdAt = last && last.createdAt >= at ? new Date(last.createdAt.getTime() + 1) : at;
    const line = await tx.costLine.create({
      data: {
        jobId,
        type: input.type,
        description: input.description,
        quantity: input.quantity,
        unitCost: fromCents(input.unitCostCents),
        total: fromCents(costLineTotal(input.quantity, input.unitCostCents)),
        createdAt,
      },
    });
    return line.id;
  }

  async removeCostLine(tx: Tx, jobId: string, lineId: string): Promise<void> {
    const job = await tx.maintenanceJob.findUnique({ where: { id: jobId }, select: { invoiceId: true } });
    if (!job) throw Errors.notFound('Maintenance job');
    if (job.invoiceId) throw Errors.conflict('The maintenance invoice has been issued, costs are locked');
    const { count } = await tx.costLine.deleteMany({ where: { id: lineId, jobId } });
    if (count === 0) throw Errors.notFound('Cost line');
  }

  async totalCost(tx: Tx, jobId: string): Promise<Cents> {
    const lines = await tx.costLine.findMany({ where: { jobId }, select: { total: true } });
    return lines.reduce((sum, l) => sum + toCents(l.total), 0);
  }

  /**
   * Completes a job and locks its costs. Chargeable with a lease and costs: a MAINTENANCE invoice
   * due in 14 days with a line per cost. Not chargeable with costs: a Repairs expense.
   */
  async complete(tx: Tx, jobId: string, opts: { at: Date; today: IsoDate; userId: string }): Promise<CompletionResult> {
    const job = await tx.maintenanceJob.findUnique({
      where: { id: jobId },
      include: { assignedTo: { select: { name: true } }, unit: { select: { unitNo: true } } },
    });
    if (!job) throw Errors.notFound('Maintenance job');
    if (job.status === 'COMPLETED') throw Errors.conflict('Job is already completed');
    if (job.status === 'CANCELLED') throw Errors.conflict('A cancelled job cannot be completed');
    await tx.maintenanceJob.update({ where: { id: jobId }, data: { status: 'COMPLETED', completedAt: opts.at } });
    const total = await this.totalCost(tx, jobId);
    const date = colomboDateOf(opts.at);
    if (job.chargeableToTenant && job.leaseId && total > 0 && !job.invoiceId) {
      return { invoiceId: await this.invoice(tx, jobId, { date, today: opts.today, at: opts.at }), expenseId: null };
    }
    if (!job.chargeableToTenant && total > 0) {
      const category = await tx.expenseCategory.findFirst({ where: { name: { equals: REPAIRS_CATEGORY, mode: 'insensitive' } } });
      if (!category) throw Errors.conflict(`The "${REPAIRS_CATEGORY}" expense category is missing, add it before completing this job`);
      const expense = await tx.expense.create({
        data: {
          categoryId: category.id,
          amount: fromCents(total),
          date: dbDate(date),
          vendor: job.assignedTo?.name ?? 'Contractor',
          description: `${job.number} ${job.title} (unit ${job.unit.unitNo})`,
          recurring: false,
          createdById: opts.userId,
          createdAt: opts.at,
        },
      });
      return { invoiceId: null, expenseId: expense.id };
    }
    return { invoiceId: null, expenseId: null };
  }

  /** The MAINTENANCE invoice for a chargeable job, with a snapshot of its cost lines. */
  async invoice(tx: Tx, jobId: string, opts: { date: IsoDate; today: IsoDate; at: Date }): Promise<string> {
    const job = await tx.maintenanceJob.findUnique({ where: { id: jobId } });
    if (!job) throw Errors.notFound('Maintenance job');
    if (!job.leaseId) throw Errors.conflict('The job has no lease to bill');
    if (!job.chargeableToTenant) throw Errors.conflict('The job is not chargeable to the tenant');
    if (job.invoiceId) throw Errors.conflict('A maintenance invoice already exists for this job');
    const lines = await tx.costLine.findMany({ where: { jobId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    const total = lines.reduce((sum, l) => sum + toCents(l.total), 0);
    if (total <= 0) throw Errors.conflict('Add cost lines before invoicing');
    await this.billing.lockLease(tx, job.leaseId);
    const invoiceId = await this.billing.createInvoice(
      tx,
      {
        leaseId: job.leaseId,
        type: 'MAINTENANCE',
        period: null,
        description: `Maintenance ${job.number}: ${job.title}`,
        amountCents: total,
        issueDate: opts.date,
        dueDate: addDays(opts.date, MAINTENANCE_DUE_DAYS),
        maintenanceJobId: job.id,
      },
      { today: opts.today, sent: true, at: opts.at },
    );
    await tx.invoiceLine.createMany({
      data: lines.map((line, position) => ({
        invoiceId,
        position,
        type: line.type,
        description: line.description,
        quantity: line.quantity,
        unitCost: line.unitCost,
        total: line.total,
      })),
    });
    await tx.maintenanceJob.update({ where: { id: jobId }, data: { invoiceId } });
    return invoiceId;
  }
}
