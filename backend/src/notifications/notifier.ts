import { Injectable } from '@nestjs/common';
import type { NotificationChannel, NotificationEvent, NotificationStatus, Prisma } from '@prisma/client';
import { Errors } from '../common/errors/api-error';
import { formatLkr, toCents } from '../common/money/money';
import { revisedRent } from '../common/domain/rules';
import { addDays, colomboAt, dbDate, diffDays, isoDate } from '../common/time/dates';
import type { IsoDate } from '../contract/types';
import { LIVE_LEASE_STATUSES } from '../leases/lease-status';
import type { Db } from '../prisma/prisma.service';
import { channelAllowed, reminderEventFor, renderTemplate, type TemplateVars } from './templates';

/** Values of `Notification.relatedType`, matching the frontend's `relatedHref`. */
export type RelatedType = 'INVOICE' | 'RECEIPT' | 'LEASE' | 'RENT_REVISION' | 'MAINTENANCE_JOB' | 'INSPECTION' | 'SETTLEMENT';

export interface Related {
  type: RelatedType;
  id: string;
}

export interface TenantMessage {
  event: NotificationEvent;
  tenantId: string;
  vars: TemplateVars;
  related?: Related;
  /** Business date of the send, part of the dedupe key. */
  date: IsoDate;
  /** Moment the row is created. */
  at: Date;
  /**
   * Seed history only: store the rows as already delivered at `at`. Real sends start QUEUED and
   * the dispatcher moves them on.
   */
  delivered?: boolean;
  /** Extra part of the dedupe key, when one entity can trigger the event more than once a day. */
  dedupeTag?: string;
  /** A line added under the email body. */
  emailFooter?: string;
  /** A stored document attached to the email copy (statements, settlement letters). */
  emailAttachmentFileId?: string;
}

export interface StaffAlert {
  event: NotificationEvent;
  userIds: string[];
  subject: string;
  body: string;
  related?: Related;
  at: Date;
  /** Optional: makes a retried job alert a no op. */
  dedupe?: string;
}

const TENANT_SELECT = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  whatsapp: true,
  preferences: { select: { email: true, sms: true, whatsapp: true } },
  user: { select: { id: true, email: true, status: true } },
} satisfies Prisma.TenantSelect;
type TenantForSend = Prisma.TenantGetPayload<{ select: typeof TENANT_SELECT }>;

const EXPIRY_EVENTS: Record<number, { event: NotificationEvent; key: 'expiry90' | 'expiry60' | 'expiry30' }> = {
  90: { event: 'LEASE_EXPIRY_90', key: 'expiry90' },
  60: { event: 'LEASE_EXPIRY_60', key: 'expiry60' },
  30: { event: 'LEASE_EXPIRY_30', key: 'expiry30' },
};

/** Where a message for this channel goes, or null when the tenant cannot receive it there. */
function recipientFor(tenant: TenantForSend, channel: NotificationChannel): { recipient: string; userId: string | null } | null {
  switch (channel) {
    case 'EMAIL':
      return { recipient: tenant.email, userId: null };
    case 'SMS':
      return { recipient: tenant.phone, userId: null };
    case 'WHATSAPP':
      return { recipient: tenant.whatsapp ?? tenant.phone, userId: null };
    case 'IN_APP':
      // In app needs a login to show up in. Tenants without one simply get no in app copy.
      return tenant.user && tenant.user.status !== 'DISABLED' ? { recipient: tenant.user.email, userId: tenant.user.id } : null;
  }
}

/**
 * The one notification sender (handover 7). It writes rows only, inside the caller's transaction:
 * a message is created on every channel with an active template for the event, minus the channels
 * the tenant switched off. The dispatcher delivers QUEUED rows after commit. A dedupe key per
 * (event, related entity, channel, date) means a retried job never sends twice.
 */
@Injectable()
export class Notifier {
  async notifyTenant(db: Db, message: TenantMessage): Promise<number> {
    const [templates, tenant] = await Promise.all([
      db.notificationTemplate.findMany({ where: { event: message.event, active: true }, orderBy: { channel: 'asc' } }),
      db.tenant.findUnique({ where: { id: message.tenantId }, select: TENANT_SELECT }),
    ]);
    if (!tenant || templates.length === 0) return 0;
    const vars: TemplateVars = { tenant_name: tenant.fullName, ...message.vars };
    const rows: Prisma.NotificationCreateManyInput[] = [];
    for (const template of templates) {
      if (!channelAllowed(tenant.preferences, template.channel, message.event)) continue;
      const to = recipientFor(tenant, template.channel);
      if (!to) continue;
      rows.push({
        channel: template.channel,
        event: message.event,
        tenantId: tenant.id,
        userId: to.userId,
        recipient: to.recipient,
        subject: renderTemplate(template.subject, vars),
        body: renderTemplate(template.body, vars) + (template.channel === 'EMAIL' && message.emailFooter ? `\n\n${message.emailFooter}` : ''),
        ...this.initialState(template.channel, message.at, message.delivered),
        relatedType: message.related?.type ?? null,
        relatedId: message.related?.id ?? null,
        attachmentFileId: template.channel === 'EMAIL' ? (message.emailAttachmentFileId ?? null) : null,
        dedupeKey: [message.event, message.related?.type ?? 'TENANT', message.related?.id ?? tenant.id, template.channel, message.date, ...(message.dedupeTag ? [message.dedupeTag] : [])].join(':'),
        createdAt: message.at,
      });
    }
    if (rows.length === 0) return 0;
    const { count } = await db.notification.createMany({ data: rows, skipDuplicates: true });
    return count;
  }

  /** POST /notifications/send: one channel, the tenant's current figures, preferences respected (D10). */
  async sendManual(
    db: Db,
    input: { tenantId: string; channel: NotificationChannel; event: NotificationEvent; body?: string; today: IsoDate; at: Date },
  ): Promise<string> {
    const tenant = await db.tenant.findUnique({ where: { id: input.tenantId }, select: TENANT_SELECT });
    if (!tenant) throw Errors.invalid('Choose a tenant', { tenantId: ['Tenant not found'] });
    if (!channelAllowed(tenant.preferences, input.channel, input.event)) {
      throw Errors.invalid(`${tenant.fullName} has switched off ${input.channel.toLowerCase()} messages`, {
        channel: ['This tenant opted out of this channel'],
      });
    }
    const template = await db.notificationTemplate.findUnique({
      where: { event_channel: { event: input.event, channel: input.channel } },
    });
    const usable = template?.active ? template : null;
    if (!usable && !input.body) {
      throw Errors.invalid('No active template exists for this event and channel', { event: ['Create or activate a template first'] });
    }
    const to = recipientFor(tenant, input.channel);
    if (!to) throw Errors.invalid('This tenant has no login to receive in app messages', { channel: ['Choose another channel'] });
    const vars = await this.tenantVars(db, tenant.id, input.today);
    const row = await db.notification.create({
      data: {
        channel: input.channel,
        event: input.event,
        tenantId: tenant.id,
        userId: to.userId,
        recipient: to.recipient,
        subject: renderTemplate(usable?.subject ?? '', vars),
        body: input.body ?? renderTemplate(usable?.body ?? '', vars),
        ...this.initialState(input.channel, input.at, false),
        createdAt: input.at,
      },
    });
    return row.id;
  }

  /** In app alerts for staff (D9): new maintenance request, job assigned, failed scheduled job. */
  async notifyUsers(db: Db, alert: StaffAlert): Promise<number> {
    const users = await db.user.findMany({
      where: { id: { in: alert.userIds }, status: { not: 'DISABLED' } },
      select: { id: true, email: true },
    });
    if (users.length === 0) return 0;
    const { count } = await db.notification.createMany({
      skipDuplicates: true,
      data: users.map((user) => ({
        channel: 'IN_APP' as const,
        event: alert.event,
        userId: user.id,
        recipient: user.email,
        subject: alert.subject,
        body: alert.body,
        ...this.initialState('IN_APP', alert.at, false),
        relatedType: alert.related?.type ?? null,
        relatedId: alert.related?.id ?? null,
        dedupeKey: alert.dedupe ? `${alert.dedupe}:${user.id}` : null,
        createdAt: alert.at,
      })),
    });
    return count;
  }

  /** In app rows need no provider: they are SENT the moment they exist. */
  private initialState(
    channel: NotificationChannel,
    at: Date,
    delivered: boolean | undefined,
  ): { status: NotificationStatus; sentAt: Date | null; attempts: number } {
    if (channel === 'IN_APP') return { status: 'SENT', sentAt: at, attempts: 0 };
    if (delivered) return { status: 'DELIVERED', sentAt: at, attempts: 1 };
    return { status: 'QUEUED', sentAt: null, attempts: 0 };
  }

  // -------------------------------------------------------------------------
  // Events
  // -------------------------------------------------------------------------

  /** RECEIPT_ISSUED, right after a payment (not for deposit adjustments). */
  async receiptIssued(db: Db, paymentId: string, opts: { date: IsoDate; at: Date; delivered?: boolean }): Promise<number> {
    const payment = await db.payment.findUniqueOrThrow({
      where: { id: paymentId },
      select: {
        method: true,
        amount: true,
        receipt: { select: { id: true, number: true } },
        lease: { select: { tenantId: true, unit: { select: { unitNo: true } } } },
      },
    });
    if (payment.method === 'DEPOSIT_ADJUSTMENT' || !payment.receipt) return 0;
    return this.notifyTenant(db, {
      event: 'RECEIPT_ISSUED',
      tenantId: payment.lease.tenantId,
      vars: { unit_no: payment.lease.unit.unitNo, amount: formatLkr(toCents(payment.amount)), receipt_no: payment.receipt.number },
      related: { type: 'RECEIPT', id: payment.receipt.id },
      date: opts.date,
      at: opts.at,
      delivered: opts.delivered,
    });
  }

  /** RENT_REVISION_NOTICE for each revision (job or admin override). */
  async rentRevisionNotice(db: Db, revisionId: string, opts: { date: IsoDate; at: Date; delivered?: boolean }): Promise<number> {
    const revision = await db.rentRevision.findUniqueOrThrow({
      where: { id: revisionId },
      select: {
        effectiveDate: true,
        oldRent: true,
        newRent: true,
        lease: { select: { tenantId: true, unit: { select: { unitNo: true } } } },
      },
    });
    return this.notifyTenant(db, {
      event: 'RENT_REVISION_NOTICE',
      tenantId: revision.lease.tenantId,
      vars: {
        unit_no: revision.lease.unit.unitNo,
        effective_date: isoDate(revision.effectiveDate),
        old_rent: formatLkr(toCents(revision.oldRent)),
        new_rent: formatLkr(toCents(revision.newRent)),
      },
      related: { type: 'RENT_REVISION', id: revisionId },
      date: opts.date,
      at: opts.at,
      delivered: opts.delivered,
    });
  }

  /** Daily `payment-reminders` (handover 7.3): reminders, due today notices and overdue notices. */
  async paymentReminders(db: Db, today: IsoDate, opts: { at?: Date; delivered?: boolean } = {}): Promise<number> {
    const schedule = await db.reminderSchedule.findUnique({ where: { id: 1 } });
    if (!schedule) return 0;
    const invoices = await db.invoice.findMany({
      where: {
        type: 'RENT',
        status: { notIn: ['VOID', 'PAID'] },
        lease: { status: { in: LIVE_LEASE_STATUSES } },
        // Nothing fires before `daysBeforeDue`, so later invoices can be skipped up front.
        dueDate: { lte: dbDate(addDays(today, Math.max(schedule.daysBeforeDue, 0))) },
      },
      select: {
        id: true,
        number: true,
        amount: true,
        paid: true,
        dueDate: true,
        lease: { select: { tenantId: true, unit: { select: { unitNo: true } } } },
      },
      orderBy: [{ dueDate: 'asc' }, { number: 'asc' }],
    });
    const at = opts.at ?? colomboAt(today, '09:05:00');
    let sent = 0;
    for (const invoice of invoices) {
      const balance = toCents(invoice.amount) - toCents(invoice.paid);
      if (balance <= 0) continue;
      const dueDate = isoDate(invoice.dueDate);
      const event = reminderEventFor(diffDays(dueDate, today), schedule);
      if (!event) continue;
      sent += await this.notifyTenant(db, {
        event,
        tenantId: invoice.lease.tenantId,
        vars: { unit_no: invoice.lease.unit.unitNo, amount: formatLkr(balance), due_date: dueDate, invoice_no: invoice.number },
        related: { type: 'INVOICE', id: invoice.id },
        date: today,
        at,
        delivered: opts.delivered,
      });
    }
    return sent;
  }

  /** Daily `lease-expiry-alerts`: ACTIVE leases exactly 90, 60 or 30 days from their end date. */
  async leaseExpiryAlerts(db: Db, today: IsoDate, opts: { at?: Date; delivered?: boolean } = {}): Promise<number> {
    const schedule = await db.reminderSchedule.findUnique({ where: { id: 1 } });
    if (!schedule) return 0;
    const ends = Object.keys(EXPIRY_EVENTS)
      .map(Number)
      .filter((days) => schedule[EXPIRY_EVENTS[days].key])
      .map((days) => dbDate(addDays(today, days)));
    if (ends.length === 0) return 0;
    const leases = await db.lease.findMany({
      where: { status: 'ACTIVE', endDate: { in: ends } },
      select: { id: true, tenantId: true, endDate: true, unit: { select: { unitNo: true } } },
    });
    const at = opts.at ?? colomboAt(today, '09:10:00');
    let sent = 0;
    for (const lease of leases) {
      const endDate = isoDate(lease.endDate);
      const days = diffDays(endDate, today);
      sent += await this.notifyTenant(db, {
        event: EXPIRY_EVENTS[days].event,
        tenantId: lease.tenantId,
        vars: { unit_no: lease.unit.unitNo, end_date: endDate, days: String(days) },
        related: { type: 'LEASE', id: lease.id },
        date: today,
        at,
        delivered: opts.delivered,
      });
    }
    return sent;
  }

  // -------------------------------------------------------------------------
  // Sample data
  // -------------------------------------------------------------------------

  /**
   * The tenant's current figures for every placeholder, used by manual sends and template
   * previews: their live lease, oldest open invoice, next revision and lease end.
   */
  async tenantVars(db: Db, tenantId: string, today: IsoDate): Promise<TemplateVars> {
    const tenant = await db.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { fullName: true } });
    const lease = await db.lease.findFirst({
      where: { tenantId, status: { in: LIVE_LEASE_STATUSES } },
      orderBy: { startDate: 'desc' },
      select: {
        id: true,
        endDate: true,
        nextRevisionDate: true,
        monthlyRent: true,
        rentIncreaseBps: true,
        deposit: true,
        unit: { select: { unitNo: true } },
      },
    });
    const open = lease
      ? await db.invoice.findFirst({
          where: { leaseId: lease.id, status: { notIn: ['VOID', 'PAID'] } },
          orderBy: [{ dueDate: 'asc' }, { number: 'asc' }],
          select: { number: true, amount: true, paid: true, dueDate: true },
        })
      : null;
    const receipt = lease
      ? await db.receipt.findFirst({ where: { payment: { leaseId: lease.id } }, orderBy: { issuedAt: 'desc' }, select: { number: true } })
      : null;
    const settings = await db.billingSettings.findUnique({ where: { id: 1 }, select: { rentIncreaseBps: true } });
    const rentCents = lease ? toCents(lease.monthlyRent) : 0;
    const bps = lease?.rentIncreaseBps ?? settings?.rentIncreaseBps ?? 1000;
    const endDate = lease ? isoDate(lease.endDate) : today;
    return {
      tenant_name: tenant.fullName,
      unit_no: lease?.unit.unitNo ?? 'n/a',
      amount: formatLkr(open ? toCents(open.amount) - toCents(open.paid) : rentCents),
      due_date: open ? isoDate(open.dueDate) : today,
      invoice_no: open?.number ?? 'n/a',
      effective_date: lease ? isoDate(lease.nextRevisionDate) : today,
      old_rent: formatLkr(rentCents),
      new_rent: formatLkr(revisedRent(rentCents, bps)),
      end_date: endDate,
      days: String(Math.max(0, diffDays(endDate, today))),
      receipt_no: receipt?.number ?? 'n/a',
      status: 'completed',
      outcome: 'refund',
      refund: formatLkr(lease ? toCents(lease.deposit) : 0),
    };
  }
}
