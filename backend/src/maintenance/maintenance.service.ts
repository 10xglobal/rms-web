import { Injectable } from '@nestjs/common';
import type { MaintenanceStatus, Prisma } from '@prisma/client';
import { INVOICE_INCLUDE, toInvoice } from '../billing/billing.mappers';
import type { CostLine, FileRef, Invoice, MaintenanceJob, MaintenanceJobDetail, MaintenanceStaff, Paginated } from '../contract/types';
import { AuditService } from '../common/audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { Errors } from '../common/errors/api-error';
import { toCents } from '../common/money/money';
import { orderByFor, pageWindow, toPaginated } from '../common/pagination/pagination';
import { ClockService } from '../common/time/clock.service';
import { colomboDateOf } from '../common/time/dates';
import { FilesService, type UploadedFileLike } from '../files/files.service';
import { NotificationDispatcher } from '../notifications/dispatcher.service';
import { Notifier } from '../notifications/notifier';
import type { Db } from '../prisma/prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { MaintenanceEngine } from './maintenance-engine';
import type { CreateCostLineDto, CreateMaintenanceJobDto, MaintenanceFiltersDto, UpdateMaintenanceJobDto } from './maintenance.dto';
import { JOB_INCLUDE, type JobRow, toMaintenanceJob } from './maintenance.mappers';

const SORT = {
  reportedAt: (d: Prisma.SortOrder) => ({ reportedAt: d }),
  completedAt: (d: Prisma.SortOrder) => ({ completedAt: { sort: d, nulls: 'last' as const } }),
  number: (d: Prisma.SortOrder) => ({ number: d }),
  title: (d: Prisma.SortOrder) => ({ title: d }),
  status: (d: Prisma.SortOrder) => ({ status: d }),
  priority: (d: Prisma.SortOrder) => ({ priority: d }),
  unitNo: (d: Prisma.SortOrder) => ({ unit: { unitNo: d } }),
  assignedToName: (d: Prisma.SortOrder) => ({ assignedTo: { name: d } }),
};

/** Moves a PATCH may make (handover 4.7 recommendation). Completing has its own action. */
const NEXT: Record<MaintenanceStatus, MaintenanceStatus[]> = {
  REQUESTED: ['APPROVED', 'CANCELLED'],
  APPROVED: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

const STATUS_WORDS: Partial<Record<MaintenanceStatus, string>> = {
  APPROVED: 'assigned to a technician',
  IN_PROGRESS: 'in progress',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
};

const PHOTO_RULES = {
  accept: ['image' as const],
  missingMessage: 'Attach a photo',
  wrongTypeMessage: 'Photos must be images',
  wrongTypeField: 'Choose an image',
};

function toCostLine(row: Prisma.CostLineGetPayload<object>): CostLine {
  return {
    id: row.id,
    jobId: row.jobId,
    type: row.type,
    description: row.description,
    quantity: Number(row.quantity),
    unitCostCents: toCents(row.unitCost),
    totalCents: toCents(row.total),
  };
}

/** Who may see a job (handover 2.5): staff all, maintenance their own, tenants their lease or request. */
function visibleTo(user: AuthUser): Prisma.MaintenanceJobWhereInput {
  if (user.role === 'MAINTENANCE') return { assignedToId: user.id };
  if (user.role === 'TENANT') return { OR: [{ lease: { tenantId: user.tenantId ?? '' } }, { requestedById: user.id }] };
  return {};
}

@Injectable()
export class MaintenanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: MaintenanceEngine,
    private readonly files: FilesService,
    private readonly notifier: Notifier,
    private readonly dispatcher: NotificationDispatcher,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
  ) {}

  async list(query: MaintenanceFiltersDto, user: AuthUser): Promise<Paginated<MaintenanceJob>> {
    const and: Prisma.MaintenanceJobWhereInput[] = [visibleTo(user)];
    if (query.status) and.push({ status: query.status });
    if (query.priority) and.push({ priority: query.priority });
    if (query.unitId) and.push({ unitId: query.unitId });
    if (query.assignedToId) and.push({ assignedToId: query.assignedToId });
    if (query.chargeableToTenant !== undefined) and.push({ chargeableToTenant: query.chargeableToTenant });
    if (query.search) {
      const contains = { contains: query.search, mode: 'insensitive' as const };
      and.push({
        OR: [{ number: contains }, { title: contains }, { unit: { unitNo: contains } }, { lease: { tenant: { fullName: contains } } }],
      });
    }
    const where: Prisma.MaintenanceJobWhereInput = { AND: and };
    const window = pageWindow(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.maintenanceJob.findMany({
        where,
        include: JOB_INCLUDE,
        orderBy: orderByFor<Prisma.MaintenanceJobOrderByWithRelationInput>(query.sort, SORT, '-reportedAt'),
        skip: window.skip,
        take: window.take,
      }),
      this.prisma.maintenanceJob.count({ where }),
    ]);
    return toPaginated(rows.map(toMaintenanceJob), total, window);
  }

  /** 404 for an unknown job, 403 for one the caller may not see. */
  private async visibleJob(db: Db, id: string, user: AuthUser): Promise<JobRow> {
    const row = await db.maintenanceJob.findUnique({ where: { id }, include: { ...JOB_INCLUDE, lease: { select: { tenantId: true, tenant: { select: { fullName: true } } } } } });
    if (!row) throw Errors.notFound('Maintenance job');
    const ok =
      user.role === 'MAINTENANCE'
        ? row.assignedToId === user.id
        : user.role === 'TENANT'
          ? row.lease?.tenantId === user.tenantId || row.requestedById === user.id
          : true;
    if (!ok) throw Errors.forbidden();
    return row;
  }

  private async job(db: Db, id: string): Promise<MaintenanceJob> {
    return toMaintenanceJob(await db.maintenanceJob.findUniqueOrThrow({ where: { id }, include: JOB_INCLUDE }));
  }

  async get(id: string, user: AuthUser): Promise<MaintenanceJobDetail> {
    await this.visibleJob(this.prisma, id, user);
    const row = await this.prisma.maintenanceJob.findUniqueOrThrow({
      where: { id },
      include: {
        ...JOB_INCLUDE,
        costLines: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
        photos: { include: { file: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
      },
    });
    return {
      ...toMaintenanceJob(row),
      costLines: row.costLines.map(toCostLine),
      photos: row.photos.map((p) => this.files.toRef(p.file)),
    };
  }

  /** Active maintenance users, for the assign picker. */
  async staff(): Promise<MaintenanceStaff[]> {
    const users = await this.prisma.user.findMany({
      where: { role: 'MAINTENANCE', status: 'ACTIVE' },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true },
    });
    return users;
  }

  private async assertTechnician(db: Db, id: string): Promise<{ id: string; name: string }> {
    const user = await db.user.findUnique({ where: { id }, select: { id: true, name: true, role: true, status: true } });
    if (!user || user.role !== 'MAINTENANCE' || user.status !== 'ACTIVE') {
      throw Errors.invalid('Choose an active maintenance technician', { assignedToId: ['Choose a technician'] });
    }
    return user;
  }

  async create(body: CreateMaintenanceJobDto, user: AuthUser): Promise<MaintenanceJob> {
    const tenant = user.role === 'TENANT';
    const at = this.clock.now();
    const today = this.clock.today();
    const id = await this.prisma.$transaction(async (tx) => {
      if (tenant) {
        // A tenant reports only for the unit they live in, never chargeable, never assigned.
        const lease = await this.engine.liveLeaseForUnit(tx, body.unitId);
        if (!lease || lease.tenantId !== user.tenantId) throw Errors.forbidden();
      }
      const assignee = !tenant && body.assignedToId ? await this.assertTechnician(tx, body.assignedToId) : null;
      const jobId = await this.engine.createJob(tx, {
        unitId: body.unitId,
        title: body.title,
        description: body.description,
        priority: body.priority,
        chargeableToTenant: tenant ? false : (body.chargeableToTenant ?? false),
        assignedToId: assignee?.id ?? null,
        requestedById: user.id,
        reportedAt: at,
      });
      const job = await this.job(tx, jobId);
      await this.audit.record(tx, { action: 'CREATE', entity: 'MaintenanceJob', entityId: jobId, after: { number: job.number, unitNo: job.unitNo } });
      // D9 staff alerts: managers hear about tenant requests, the technician about an assignment.
      if (tenant) await this.alertManagers(tx, job, at);
      if (assignee) await this.alertAssignee(tx, job, assignee.id, at);
      if (assignee) await this.tellTenant(tx, job, 'APPROVED', today, at);
      return jobId;
    });
    this.dispatcher.kick();
    return this.job(this.prisma, id);
  }

  async update(id: string, body: UpdateMaintenanceJobDto, user: AuthUser): Promise<MaintenanceJob> {
    if (body.status === 'COMPLETED') {
      throw Errors.invalid('Use the complete action so costs are locked and billed', { status: ['Use the complete action'] });
    }
    if (user.role === 'MAINTENANCE' && (body.assignedToId !== undefined || body.chargeableToTenant !== undefined || body.status === 'CANCELLED')) {
      throw Errors.forbidden();
    }
    const at = this.clock.now();
    const today = this.clock.today();
    await this.prisma.$transaction(async (tx) => {
      const current = await this.visibleJob(tx, id, user);
      if (current.status === 'COMPLETED') throw Errors.conflict('A completed job cannot be edited');
      if (current.status === 'CANCELLED') throw Errors.conflict('A cancelled job cannot be edited');
      const data: Prisma.MaintenanceJobUncheckedUpdateInput = {};
      if (body.title !== undefined) data.title = body.title;
      if (body.description !== undefined) data.description = body.description;
      if (body.priority !== undefined) data.priority = body.priority;
      if (body.chargeableToTenant !== undefined) data.chargeableToTenant = body.chargeableToTenant;
      let status: MaintenanceStatus = current.status;
      let assignee: { id: string; name: string } | null = null;
      if (body.assignedToId !== undefined) {
        assignee = body.assignedToId ? await this.assertTechnician(tx, body.assignedToId) : null;
        data.assignedToId = assignee?.id ?? null;
        if (assignee && status === 'REQUESTED') status = 'APPROVED';
      }
      if (body.status !== undefined && body.status !== status) {
        if (!NEXT[status].includes(body.status)) {
          throw Errors.conflict(`A ${status.toLowerCase().replace('_', ' ')} job cannot move to ${body.status.toLowerCase().replace('_', ' ')}`);
        }
        if (body.status === 'APPROVED' && !(assignee ?? current.assignedToId)) {
          throw Errors.invalid('Assign a technician to approve the job', { assignedToId: ['Choose a technician'] });
        }
        status = body.status;
      }
      if (status !== current.status) data.status = status;
      await tx.maintenanceJob.update({ where: { id }, data });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'MaintenanceJob',
        entityId: id,
        before: { status: current.status, priority: current.priority, assignedToId: current.assignedToId, chargeableToTenant: current.chargeableToTenant },
        after: { ...body, status },
      });
      const job = await this.job(tx, id);
      if (assignee && assignee.id !== current.assignedToId) await this.alertAssignee(tx, job, assignee.id, at);
      if (status !== current.status) await this.tellTenant(tx, job, status, today, at);
    });
    this.dispatcher.kick();
    return this.job(this.prisma, id);
  }

  async addCostLine(id: string, body: CreateCostLineDto, user: AuthUser): Promise<CostLine> {
    return this.prisma.$transaction(async (tx) => {
      await this.visibleJob(tx, id, user);
      const lineId = await this.engine.addCostLine(tx, id, body, this.clock.now());
      const line = toCostLine(await tx.costLine.findUniqueOrThrow({ where: { id: lineId } }));
      await this.audit.record(tx, { action: 'UPDATE', entity: 'MaintenanceJob', entityId: id, after: { addedCostLine: line.description, totalCents: line.totalCents } });
      return line;
    });
  }

  async removeCostLine(id: string, lineId: string, user: AuthUser): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.visibleJob(tx, id, user);
      await this.engine.removeCostLine(tx, id, lineId);
      await this.audit.record(tx, { action: 'UPDATE', entity: 'MaintenanceJob', entityId: id, after: { removedCostLine: lineId } });
    });
  }

  async addPhoto(id: string, file: UploadedFileLike | undefined, user: AuthUser): Promise<FileRef> {
    return this.prisma.$transaction(async (tx) => {
      const job = await this.visibleJob(tx, id, user);
      if (user.role === 'TENANT' && job.requestedById !== user.id) throw Errors.forbidden();
      if (job.status === 'CANCELLED') throw Errors.conflict('Cannot add photos to a cancelled job');
      const stored = await this.files.store(tx, file, PHOTO_RULES, user.id);
      await tx.maintenanceJobPhoto.create({ data: { jobId: id, fileId: stored.id, createdAt: this.clock.now() } });
      await this.audit.record(tx, { action: 'UPDATE', entity: 'MaintenanceJob', entityId: id, after: { addedPhoto: stored.name } });
      return this.files.toRef(stored);
    });
  }

  async complete(id: string, user: AuthUser): Promise<MaintenanceJob> {
    const at = this.clock.now();
    const today = this.clock.today();
    await this.prisma.$transaction(async (tx) => {
      await this.visibleJob(tx, id, user);
      const result = await this.engine.complete(tx, id, { at, today, userId: user.id });
      await this.audit.record(tx, { action: 'UPDATE', entity: 'MaintenanceJob', entityId: id, after: { status: 'COMPLETED', ...result } });
      await this.tellTenant(tx, await this.job(tx, id), 'COMPLETED', today, at);
    });
    this.dispatcher.kick();
    return this.job(this.prisma, id);
  }

  /** For a chargeable completed job whose invoice was not created on completion. */
  async invoice(id: string): Promise<Invoice> {
    const at = this.clock.now();
    const today = this.clock.today();
    const invoiceId = await this.prisma.$transaction(async (tx) => {
      const exists = await tx.maintenanceJob.findUnique({ where: { id }, select: { status: true } });
      if (!exists) throw Errors.notFound('Maintenance job');
      if (exists.status !== 'COMPLETED') throw Errors.conflict('Complete the job before invoicing it');
      const created = await this.engine.invoice(tx, id, { date: colomboDateOf(at), today, at });
      await this.audit.record(tx, { action: 'CREATE', entity: 'Invoice', entityId: created, after: { maintenanceJobId: id } });
      return created;
    });
    return toInvoice(await this.prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: INVOICE_INCLUDE }), today);
  }

  // Messages ----------------------------------------------------------------

  /** MAINTENANCE_UPDATE to the tenant of the job's lease, on assignment, start, completion and cancellation. */
  private async tellTenant(db: Db, job: MaintenanceJob, status: MaintenanceStatus, today: string, at: Date): Promise<void> {
    const words = STATUS_WORDS[status];
    if (!job.leaseId || !words) return;
    const lease = await db.lease.findUnique({ where: { id: job.leaseId }, select: { tenantId: true } });
    if (!lease) return;
    await this.notifier.notifyTenant(db, {
      event: 'MAINTENANCE_UPDATE',
      tenantId: lease.tenantId,
      vars: { unit_no: job.unitNo, status: words },
      related: { type: 'MAINTENANCE_JOB', id: job.id },
      date: today,
      at,
      dedupeTag: status,
    });
  }

  private async alertManagers(db: Db, job: MaintenanceJob, at: Date): Promise<void> {
    const managers = await db.user.findMany({ where: { role: 'MANAGER', status: 'ACTIVE' }, select: { id: true } });
    await this.notifier.notifyUsers(db, {
      event: 'MAINTENANCE_UPDATE',
      userIds: managers.map((m) => m.id),
      subject: 'New maintenance request',
      body: `Unit ${job.unitNo}: ${job.title} (${job.number}). Assign a technician.`,
      related: { type: 'MAINTENANCE_JOB', id: job.id },
      at,
    });
  }

  private async alertAssignee(db: Db, job: MaintenanceJob, userId: string, at: Date): Promise<void> {
    await this.notifier.notifyUsers(db, {
      event: 'MAINTENANCE_UPDATE',
      userIds: [userId],
      subject: 'New job assigned',
      body: `${job.number}: ${job.title}, unit ${job.unitNo}. Priority ${job.priority.toLowerCase()}.`,
      related: { type: 'MAINTENANCE_JOB', id: job.id },
      at,
    });
  }
}
