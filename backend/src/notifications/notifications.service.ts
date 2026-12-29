import { Injectable } from '@nestjs/common';
import type { Notification as NotificationRow, NotificationTemplate as TemplateRow, Prisma } from '@prisma/client';
import type { Notification, NotificationTemplate, Paginated, TemplatePreview } from '../contract/types';
import { AuditService } from '../common/audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { Errors } from '../common/errors/api-error';
import { orderByFor, pageWindow, toPaginated } from '../common/pagination/pagination';
import { ClockService } from '../common/time/clock.service';
import { isoDateTime, isoDateTimeOrNull } from '../common/time/dates';
import { LIVE_LEASE_STATUSES } from '../leases/lease-status';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationDispatcher } from './dispatcher.service';
import { Notifier } from './notifier';
import type { NotificationFiltersDto, PreviewTemplateDto, SendNotificationDto, UpdateTemplateDto } from './notifications.dto';
import { renderTemplate, templateVariables } from './templates';

const SORT = {
  createdAt: (d: Prisma.SortOrder) => ({ createdAt: d }),
  sentAt: (d: Prisma.SortOrder) => ({ sentAt: { sort: d, nulls: 'last' as const } }),
  status: (d: Prisma.SortOrder) => ({ status: d }),
  channel: (d: Prisma.SortOrder) => ({ channel: d }),
  event: (d: Prisma.SortOrder) => ({ event: d }),
  recipient: (d: Prisma.SortOrder) => ({ recipient: d }),
};

export function toNotification(row: NotificationRow): Notification {
  return {
    id: row.id,
    channel: row.channel,
    event: row.event,
    tenantId: row.tenantId,
    userId: row.userId,
    recipient: row.recipient,
    subject: row.subject,
    body: row.body,
    status: row.status,
    failureReason: row.failureReason,
    relatedRef: row.relatedType && row.relatedId ? { type: row.relatedType, id: row.relatedId } : null,
    createdAt: isoDateTime(row.createdAt),
    sentAt: isoDateTimeOrNull(row.sentAt),
    readAt: isoDateTimeOrNull(row.readAt),
  };
}

export function toTemplate(row: TemplateRow): NotificationTemplate {
  return {
    id: row.id,
    event: row.event,
    channel: row.channel,
    name: row.name,
    subject: row.subject,
    body: row.body,
    active: row.active,
    variables: templateVariables(row.subject, row.body),
    updatedAt: isoDateTime(row.updatedAt),
  };
}

/**
 * The caller's own in app inbox: a tenant's rows carry their tenant id, staff rows their user id.
 * Maintenance staff and tenants only ever see their own alerts (handover 7.4).
 */
function inbox(user: AuthUser): Prisma.NotificationWhereInput {
  return user.role === 'TENANT' ? { tenantId: user.tenantId ?? '', channel: 'IN_APP' } : { userId: user.id, channel: 'IN_APP' };
}

function visibleTo(user: AuthUser, mine: boolean | undefined): Prisma.NotificationWhereInput {
  if (user.role === 'TENANT') return { tenantId: user.tenantId ?? '' };
  if (mine || user.role === 'MAINTENANCE') return inbox(user);
  return {};
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifier: Notifier,
    private readonly dispatcher: NotificationDispatcher,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
  ) {}

  async list(query: NotificationFiltersDto, user: AuthUser): Promise<Paginated<Notification>> {
    const and: Prisma.NotificationWhereInput[] = [visibleTo(user, query.mine)];
    if (query.channel) and.push({ channel: query.channel });
    if (query.status) and.push({ status: query.status });
    if (query.event) and.push({ event: query.event });
    if (query.tenantId) and.push({ tenantId: query.tenantId });
    if (query.unreadOnly) and.push({ readAt: null });
    if (query.search) {
      const contains = { contains: query.search, mode: 'insensitive' as const };
      and.push({ OR: [{ subject: contains }, { body: contains }, { recipient: contains }] });
    }
    const where: Prisma.NotificationWhereInput = { AND: and };
    const window = pageWindow(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        orderBy: orderByFor<Prisma.NotificationOrderByWithRelationInput>(query.sort, SORT, '-createdAt'),
        skip: window.skip,
        take: window.take,
      }),
      this.prisma.notification.count({ where }),
    ]);
    return toPaginated(rows.map(toNotification), total, window);
  }

  /** Marks the caller's unread in app notifications read. */
  async readAll(user: AuthUser): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { ...inbox(user), readAt: null },
      data: { readAt: this.clock.now(), status: 'READ' },
    });
  }

  /** Idempotent. Only the recipient may mark a message read. */
  async read(id: string, user: AuthUser): Promise<Notification> {
    const row = await this.prisma.notification.findUnique({ where: { id } });
    if (!row) throw Errors.notFound('Notification');
    const own = user.role === 'TENANT' ? row.tenantId !== null && row.tenantId === user.tenantId : row.userId === user.id;
    if (!own) throw Errors.forbidden();
    if (row.readAt) return toNotification(row);
    const updated = await this.prisma.notification.update({
      where: { id },
      // Email and SMS keep their delivery status, only in app messages move to READ.
      data: { readAt: this.clock.now(), ...(row.channel === 'IN_APP' ? { status: 'READ' as const } : {}) },
    });
    return toNotification(updated);
  }

  async send(body: SendNotificationDto): Promise<Notification> {
    const id = await this.prisma.$transaction(async (tx) => {
      const created = await this.notifier.sendManual(tx, {
        tenantId: body.tenantId,
        channel: body.channel,
        event: body.event,
        body: body.body?.trim() || undefined,
        today: this.clock.today(),
        at: this.clock.now(),
      });
      await this.audit.record(tx, { action: 'CREATE', entity: 'Notification', entityId: created, after: { event: body.event, channel: body.channel } });
      return created;
    });
    // Read before kicking the dispatcher: the reply shows the message as created (QUEUED), never a
    // state the background send happened to reach first.
    const row = await this.prisma.notification.findUniqueOrThrow({ where: { id } });
    this.dispatcher.kick();
    return toNotification(row);
  }

  // Templates --------------------------------------------------------------

  async templates(): Promise<NotificationTemplate[]> {
    const rows = await this.prisma.notificationTemplate.findMany({ orderBy: [{ event: 'asc' }, { channel: 'asc' }] });
    return rows.map(toTemplate);
  }

  async updateTemplate(id: string, body: UpdateTemplateDto): Promise<NotificationTemplate> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.notificationTemplate.findUnique({ where: { id } });
      if (!before) throw Errors.notFound('Template');
      const data: Prisma.NotificationTemplateUpdateInput = {};
      if (body.subject !== undefined) data.subject = body.subject;
      if (body.body !== undefined) data.body = body.body;
      if (body.active !== undefined) data.active = body.active;
      const row = await tx.notificationTemplate.update({ where: { id }, data });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'NotificationTemplate',
        entityId: id,
        before: { subject: before.subject, body: before.body, active: before.active },
        after: { subject: row.subject, body: row.body, active: row.active },
      });
      return toTemplate(row);
    });
  }

  /** Renders unsaved text with an active tenant's real figures, so the editor shows a live preview. */
  async preview(id: string, body: PreviewTemplateDto): Promise<TemplatePreview> {
    const template = await this.prisma.notificationTemplate.findUnique({ where: { id } });
    if (!template) throw Errors.notFound('Template');
    // Prefer a tenant who owes something, so invoice placeholders show real values, not "n/a".
    const owing = await this.prisma.invoice.findFirst({
      where: { status: { notIn: ['VOID', 'PAID'] }, lease: { status: { in: LIVE_LEASE_STATUSES }, tenant: { status: 'ACTIVE' } } },
      orderBy: [{ dueDate: 'asc' }, { number: 'asc' }],
      select: { lease: { select: { tenantId: true } } },
    });
    const sample = owing
      ? { id: owing.lease.tenantId }
      : await this.prisma.tenant.findFirst({
          where: { status: 'ACTIVE', leases: { some: { status: { in: LIVE_LEASE_STATUSES } } } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { id: true },
        });
    const vars = sample ? await this.notifier.tenantVars(this.prisma, sample.id, this.clock.today()) : {};
    return {
      subject: renderTemplate(body.subject ?? template.subject, vars),
      body: renderTemplate(body.body ?? template.body, vars),
    };
  }
}
