import {
  AlarmClock,
  BellRing,
  CalendarClock,
  Handshake,
  Mail,
  MessageCircle,
  MessageSquare,
  Receipt,
  TrendingUp,
  Wrench,
  FileText,
  Smartphone,
  type LucideIcon,
} from "lucide-react";
import { formatDistanceToNowStrict } from "date-fns";
import type {
  EntityRef,
  NotificationChannel,
  NotificationEvent,
  NotificationTemplate,
} from "@/lib/api/types";
import type { Tone } from "@/components/ui/tones";

export const CHANNEL_LABELS: Record<NotificationChannel, string> = {
  EMAIL: "Email",
  SMS: "SMS",
  WHATSAPP: "WhatsApp",
  IN_APP: "In app",
};

export const CHANNEL_ICONS: Record<NotificationChannel, LucideIcon> = {
  EMAIL: Mail,
  SMS: MessageSquare,
  WHATSAPP: MessageCircle,
  IN_APP: Smartphone,
};

export const CHANNEL_TONES: Record<NotificationChannel, Tone> = {
  EMAIL: "blue",
  SMS: "teal",
  WHATSAPP: "green",
  IN_APP: "amber",
};

export const EVENT_LABELS: Record<NotificationEvent, string> = {
  PAYMENT_REMINDER: "Payment reminder",
  PAYMENT_DUE_TODAY: "Payment due today",
  OVERDUE_NOTICE: "Overdue notice",
  RENT_REVISION_NOTICE: "Rent revision notice",
  LEASE_EXPIRY_90: "Lease expiry, 90 days",
  LEASE_EXPIRY_60: "Lease expiry, 60 days",
  LEASE_EXPIRY_30: "Lease expiry, 30 days",
  RECEIPT_ISSUED: "Receipt issued",
  MONTHLY_STATEMENT: "Monthly statement",
  MAINTENANCE_UPDATE: "Maintenance update",
  SETTLEMENT_STATEMENT: "Settlement statement",
};

export const EVENT_ICONS: Record<NotificationEvent, { icon: LucideIcon; tone: Tone }> = {
  PAYMENT_REMINDER: { icon: AlarmClock, tone: "blue" },
  PAYMENT_DUE_TODAY: { icon: BellRing, tone: "amber" },
  OVERDUE_NOTICE: { icon: BellRing, tone: "red" },
  RENT_REVISION_NOTICE: { icon: TrendingUp, tone: "purple" },
  LEASE_EXPIRY_90: { icon: CalendarClock, tone: "teal" },
  LEASE_EXPIRY_60: { icon: CalendarClock, tone: "orange" },
  LEASE_EXPIRY_30: { icon: CalendarClock, tone: "red" },
  RECEIPT_ISSUED: { icon: Receipt, tone: "green" },
  MONTHLY_STATEMENT: { icon: FileText, tone: "blue" },
  MAINTENANCE_UPDATE: { icon: Wrench, tone: "orange" },
  SETTLEMENT_STATEMENT: { icon: Handshake, tone: "green" },
};

/** Where tapping a notification should go, or null when it does not point at a record. */
export function relatedHref(ref: EntityRef | null): string | null {
  if (!ref) return null;
  switch (ref.type) {
    case "INVOICE":
      return `/billing/invoices/${ref.id}`;
    case "RECEIPT":
      return `/billing/receipts/${ref.id}`;
    case "LEASE":
      return `/leases/${ref.id}`;
    case "RENT_REVISION":
      return "/billing/rent-revisions";
    case "MAINTENANCE_JOB":
      return `/maintenance/${ref.id}`;
    case "INSPECTION":
      return `/inventory/inspections/${ref.id}`;
    default:
      return null;
  }
}

/** "5 min ago", "2 days ago". */
export function timeAgo(iso: string): string {
  return formatDistanceToNowStrict(new Date(iso), { addSuffix: true });
}

/** What each placeholder stands for, shown on the insert chips of the template editor. */
export const VARIABLE_HELP: Record<string, string> = {
  tenant_name: "Tenant full name",
  unit_no: "Unit number",
  amount: "Amount in Rs.",
  due_date: "Invoice due date",
  invoice_no: "Invoice number",
  effective_date: "Rent revision date",
  old_rent: "Rent before the revision",
  new_rent: "Rent after the revision",
  end_date: "Lease end date",
  days: "Days until the lease ends",
  receipt_no: "Receipt number",
  status: "Job status",
  outcome: "Refund or balance due",
  refund: "Settlement amount",
};

/** The same message in the three delivery channels, one template per event and channel. */
export interface TemplateGroup {
  event: NotificationEvent;
  templates: NotificationTemplate[];
}

export function groupTemplates(templates: readonly NotificationTemplate[]): TemplateGroup[] {
  const order = Object.keys(EVENT_LABELS) as NotificationEvent[];
  return order
    .map((event) => ({
      event,
      templates: templates
        .filter((t) => t.event === event)
        .sort((a, b) => a.channel.localeCompare(b.channel)),
    }))
    .filter((g) => g.templates.length > 0);
}

/** Inserts `text` at the cursor (or replaces the selection) and returns the new value and caret. */
export function insertAt(
  value: string,
  start: number,
  end: number,
  text: string,
): { value: string; caret: number } {
  return { value: value.slice(0, start) + text + value.slice(end), caret: start + text.length };
}
