import type { NotificationChannel, NotificationEvent } from '@prisma/client';
import { formatDisplayDate } from '../common/time/dates';

/** Placeholders a template may use (handover 7.2). Values are already formatted for people. */
export const PLACEHOLDERS = [
  'tenant_name',
  'unit_no',
  'amount',
  'due_date',
  'invoice_no',
  'effective_date',
  'old_rent',
  'new_rent',
  'end_date',
  'days',
  'receipt_no',
  'status',
  'outcome',
  'refund',
] as const;
export type Placeholder = (typeof PLACEHOLDERS)[number];
export type TemplateVars = Partial<Record<Placeholder, string>>;

/** Critical notices always go out by email, whatever the tenant's preferences say (D10). */
export const CRITICAL_EVENTS: readonly NotificationEvent[] = ['OVERDUE_NOTICE', 'RENT_REVISION_NOTICE', 'SETTLEMENT_STATEMENT'];

const PLACEHOLDER = /\{\{\s*([a-z0-9_]+)\s*\}\}/gi;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Fills `{{snake_case}}` placeholders (inner spaces allowed). Unknown placeholders become an empty
 * string and any ISO date value is shown as "02 Dec 2026", so previews and sends always agree.
 */
export function renderTemplate(template: string, vars: TemplateVars): string {
  return template.replace(PLACEHOLDER, (_match, key: string) => {
    const value = (vars as Record<string, string | undefined>)[key.toLowerCase()] ?? '';
    return ISO_DATE.test(value) ? formatDisplayDate(value) : value;
  });
}

/** The distinct placeholder names used in a subject and body, in order of first use. */
export function templateVariables(...texts: string[]): string[] {
  const names: string[] = [];
  for (const text of texts) {
    for (const match of text.matchAll(PLACEHOLDER)) {
      const name = match[1].toLowerCase();
      if (!names.includes(name)) names.push(name);
    }
  }
  return names;
}

/** Email bodies go out as HTML, so tenant supplied values must be escaped there. */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export interface ChannelPreferences {
  email: boolean;
  sms: boolean;
  whatsapp: boolean;
}

/**
 * True when the tenant has not switched this channel off. In app is always on, and so is email for
 * a critical event (its other channels still follow the preferences). No row means all on.
 */
export function channelAllowed(prefs: ChannelPreferences | null, channel: NotificationChannel, event: NotificationEvent): boolean {
  if (channel === 'IN_APP') return true;
  if (channel === 'EMAIL' && CRITICAL_EVENTS.includes(event)) return true;
  if (!prefs) return true;
  if (channel === 'EMAIL') return prefs.email;
  if (channel === 'SMS') return prefs.sms;
  return prefs.whatsapp;
}

export interface ReminderSettings {
  daysBeforeDue: number;
  onDueDate: boolean;
  overdueEveryDays: number;
}

/** The reminder an unpaid rent invoice gets today, from `dueDate - today` in days (handover 7.3). */
export function reminderEventFor(offsetDays: number, schedule: ReminderSettings): NotificationEvent | null {
  if (schedule.daysBeforeDue > 0 && offsetDays === schedule.daysBeforeDue) return 'PAYMENT_REMINDER';
  if (offsetDays === 0) return schedule.onDueDate ? 'PAYMENT_DUE_TODAY' : null;
  const overdueDay = -offsetDays - 1;
  if (overdueDay < 0) return null;
  if (overdueDay === 0) return 'OVERDUE_NOTICE';
  return schedule.overdueEveryDays > 0 && overdueDay % schedule.overdueEveryDays === 0 ? 'OVERDUE_NOTICE' : null;
}
