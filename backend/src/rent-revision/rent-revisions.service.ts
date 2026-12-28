import { Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import { BillingEngine } from '../billing/billing-engine';
import { assertLeaseAccess, ownLeases } from '../billing/access';
import type { Env } from '../config/env';
import type { Paginated, RentRevision } from '../contract/types';
import { AuditService } from '../common/audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { Errors } from '../common/errors/api-error';
import { formatLkr, toCents } from '../common/money/money';
import { orderByFor, pageWindow, toPaginated } from '../common/pagination/pagination';
import { ClockService } from '../common/time/clock.service';
import { colomboDateOf, dbDate, formatDisplayDate, isoDate, isoDateTime, isoDateTimeOrNull } from '../common/time/dates';
import { DocumentsService } from '../documents/documents.service';
import { NotificationDispatcher } from '../notifications/dispatcher.service';
import { Notifier } from '../notifications/notifier';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateRentRevisionDto, RentRevisionFiltersDto } from './rent-revisions.dto';

const INCLUDE = {
  lease: { select: { tenant: { select: { fullName: true } }, unit: { select: { unitNo: true } } } },
} satisfies Prisma.RentRevisionInclude;
type RevisionRow = Prisma.RentRevisionGetPayload<{ include: typeof INCLUDE }>;

const SORT = {
  effectiveDate: (d: Prisma.SortOrder) => ({ effectiveDate: d }),
  createdAt: (d: Prisma.SortOrder) => ({ createdAt: d }),
  rateBps: (d: Prisma.SortOrder) => ({ rateBps: d }),
  newRentCents: (d: Prisma.SortOrder) => ({ newRent: d }),
  oldRentCents: (d: Prisma.SortOrder) => ({ oldRent: d }),
  unitNo: (d: Prisma.SortOrder) => ({ lease: { unit: { unitNo: d } } }),
  tenantName: (d: Prisma.SortOrder) => ({ lease: { tenant: { fullName: d } } }),
};

function percent(bps: number): string {
  return `${Number((bps / 100).toFixed(2))}%`;
}

/** Rent revisions (handover 4.2): history, the admin override and the notice PDF. */
@Injectable()
export class RentRevisionsService implements OnModuleInit {
  private readonly apiUrl: string;

  constructor(
    private readonly documents: DocumentsService,
    private readonly prisma: PrismaService,
    private readonly engine: BillingEngine,
    private readonly notifier: Notifier,
    private readonly dispatcher: NotificationDispatcher,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
    config: ConfigService<Env, true>,
  ) {
    this.apiUrl = config.get('PUBLIC_API_URL', { infer: true });
  }

  private toRevision(row: RevisionRow): RentRevision {
    const unitNo = row.lease.unit.unitNo;
    const effectiveDate = isoDate(row.effectiveDate);
    return {
      id: row.id,
      leaseId: row.leaseId,
      unitNo,
      tenantName: row.lease.tenant.fullName,
      effectiveDate,
      oldRentCents: toCents(row.oldRent),
      newRentCents: toCents(row.newRent),
      rateBps: row.rateBps,
      // The notice is rendered on request from the stored revision, so its url is the PDF endpoint.
      noticeDocument: {
        id: row.id,
        name: `Rent revision notice ${unitNo} ${effectiveDate}.pdf`,
        contentType: 'application/pdf',
        sizeBytes: 0,
        url: `${this.apiUrl}/api/v1/rent-revisions/${row.id}/notice/pdf`,
      },
      noticeSentAt: isoDateTimeOrNull(row.noticeSentAt),
      createdAt: isoDateTime(row.createdAt),
    };
  }

  async list(query: RentRevisionFiltersDto, user: AuthUser): Promise<Paginated<RentRevision>> {
    const and: Prisma.RentRevisionWhereInput[] = [];
    const own = ownLeases(user);
    if (own) and.push({ lease: own });
    if (query.leaseId) and.push({ leaseId: query.leaseId });
    if (query.from) and.push({ effectiveDate: { gte: dbDate(query.from) } });
    if (query.to) and.push({ effectiveDate: { lte: dbDate(query.to) } });
    if (query.search) {
      const contains = { contains: query.search, mode: 'insensitive' as const };
      and.push({ OR: [{ lease: { unit: { unitNo: contains } } }, { lease: { tenant: { fullName: contains } } }] });
    }
    const where: Prisma.RentRevisionWhereInput = { AND: and };
    const window = pageWindow(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.rentRevision.findMany({
        where,
        include: INCLUDE,
        orderBy: orderByFor<Prisma.RentRevisionOrderByWithRelationInput>(query.sort, SORT, '-effectiveDate'),
        skip: window.skip,
        take: window.take,
      }),
      this.prisma.rentRevision.count({ where }),
    ]);
    return toPaginated(
      rows.map((row) => this.toRevision(row)),
      total,
      window,
    );
  }

  async forLease(leaseId: string, user: AuthUser): Promise<RentRevision[]> {
    await assertLeaseAccess(this.prisma, leaseId, user);
    const rows = await this.prisma.rentRevision.findMany({
      where: { leaseId },
      include: INCLUDE,
      orderBy: [{ effectiveDate: 'desc' }, { createdAt: 'desc' }],
    });
    return rows.map((row) => this.toRevision(row));
  }

  /**
   * Admin override (SA, MG): a one off revision with a custom rate, dated today or earlier, applied
   * to the rent now and announced to the tenant. The yearly anniversary is not moved (handover 4.2).
   */
  async create(leaseId: string, body: CreateRentRevisionDto): Promise<RentRevision> {
    const today = this.clock.today();
    const at = this.clock.now();
    const id = await this.prisma.$transaction(async (tx) => {
      const lease = await tx.lease.findUnique({ where: { id: leaseId }, select: { id: true } });
      if (!lease) throw Errors.notFound('Lease');
      await this.engine.lockLease(tx, leaseId);
      const current = await tx.lease.findUniqueOrThrow({ where: { id: leaseId }, select: { status: true, startDate: true, endDate: true } });
      if (current.status !== 'ACTIVE') throw Errors.conflict('Only an active lease can have its rent revised');
      const start = isoDate(current.startDate);
      const end = isoDate(current.endDate);
      // The override changes the rent now, so a future date would bill the new rent too early (D1).
      if (body.effectiveDate > today) {
        throw Errors.invalid('An override applies straight away, so its date cannot be in the future', {
          effectiveDate: ['Choose today or an earlier date'],
        });
      }
      if (body.effectiveDate <= start || body.effectiveDate > end) {
        throw Errors.invalid('The revision must fall inside the lease', {
          effectiveDate: [`Choose a date after ${formatDisplayDate(start)} and up to ${formatDisplayDate(end)}`],
        });
      }
      const exists = await tx.rentRevision.findUnique({
        where: { leaseId_effectiveDate: { leaseId, effectiveDate: dbDate(body.effectiveDate) } },
        select: { id: true },
      });
      if (exists) throw Errors.conflict(`This lease already has a revision on ${formatDisplayDate(body.effectiveDate)}`);
      const revisionId = await this.engine.createRevision(tx, leaseId, body.effectiveDate, body.rateBps, at);
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'RentRevision',
        entityId: revisionId,
        after: { leaseId, effectiveDate: body.effectiveDate, rateBps: body.rateBps },
      });
      await this.notifier.rentRevisionNotice(tx, revisionId, { date: today, at });
      return revisionId;
    });
    this.dispatcher.kick();
    return this.toRevision(await this.prisma.rentRevision.findUniqueOrThrow({ where: { id }, include: INCLUDE }));
  }

  /** The rent revision email carries the notice letter (handover 4.2), job or admin override alike. */
  onModuleInit(): void {
    this.dispatcher.registerAttachment('RENT_REVISION_NOTICE', async (revisionId) => {
      const { bytes, filename } = await this.noticePdf(revisionId, null);
      return { filename, contentType: 'application/pdf', content: bytes };
    });
  }

  /** `user` null: an internal caller (the notice email), no tenant scoping. */
  async noticePdf(id: string, user: AuthUser | null): Promise<{ bytes: Buffer; filename: string }> {
    const row = await this.prisma.rentRevision.findUnique({
      where: { id },
      include: {
        lease: {
          select: { tenantId: true, endDate: true, tenant: { select: { fullName: true } }, unit: { select: { unitNo: true } } },
        },
      },
    });
    if (!row) throw Errors.notFound('Rent revision');
    if (user?.role === 'TENANT' && row.lease.tenantId !== user.tenantId) throw Errors.forbidden();
    const property = await this.prisma.property.findFirst({ select: { name: true, address: true, city: true, contactPhone: true, contactEmail: true } });
    const unitNo = row.lease.unit.unitNo;
    const oldRent = toCents(row.oldRent);
    const newRent = toCents(row.newRent);
    const lines = [
      ...(property ? [property.name, `${property.address}, ${property.city}`, `${property.contactPhone}  ${property.contactEmail}`, ''] : []),
      `Date: ${formatDisplayDate(colomboDateOf(row.noticeSentAt ?? row.createdAt))}`,
      `To: ${row.lease.tenant.fullName}`,
      `Unit: ${unitNo}`,
      '',
      `As set out in your lease, your monthly rent is revised from ${formatDisplayDate(isoDate(row.effectiveDate))}.`,
      '',
      `Current rent: ${formatLkr(oldRent)}`,
      `New rent: ${formatLkr(newRent)}`,
      `Increase: ${percent(row.rateBps)} (${formatLkr(newRent - oldRent)} a month)`,
      `Effective date: ${formatDisplayDate(isoDate(row.effectiveDate))}`,
      '',
      'The new rent applies from the first invoice due on or after the effective date.',
      'Please contact the office if you have any questions.',
    ];
    return { bytes: await this.documents.pdf('Rent revision notice', lines), filename: `rent-revision-${unitNo}.pdf` };
  }
}
