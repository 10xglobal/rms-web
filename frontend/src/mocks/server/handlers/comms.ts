import { z } from "zod";
import type { Notification } from "@/lib/api/types";
import { NOTIFICATION_CHANNELS, NOTIFICATION_EVENTS } from "@/lib/api/types";
import { formatMoney } from "@/lib/utils/money";
import { type Db, channelAllowed, notify, renderTemplate } from "../../domain/db";
import {
  arrearsReport,
  incomeExpenseReport,
  occupancyReport,
  profitLossReport,
  tenantStatement,
} from "../../domain/analytics";
import { invalid, leaseBalance, mustFind } from "../../domain/engine";
import { addMonths, diffDays } from "../../util/dates";
import { ALL, SA_MG, SA_MG_AC, SA_MG_AC_TN } from "../access";
import { buildCsv } from "../pdf";
import {
  type Ctx,
  assertLeaseAccess,
  created,
  forbidden,
  isoDate,
  pdfResponse,
  respondList,
  route,
} from "../http";

/** Sample figures for a tenant, used to fill template placeholders. */
function templateVars(db: Db, tenantId: string, today: string): Record<string, string> {
  const tenant = mustFind(db.tenants, tenantId, "Tenant");
  const lease = db.leases.find(
    (l) => l.tenantId === tenantId && ["ACTIVE", "MOVE_OUT", "EXPIRED"].includes(l.status),
  );
  const open = lease
    ? db.invoices
        .filter((i) => i.leaseId === lease.id && i.balanceCents > 0 && i.status !== "VOID")
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0]
    : undefined;
  const balance = lease ? leaseBalance(db, lease.id) : null;
  return {
    tenantName: tenant.fullName,
    unitNo: lease?.unitNo ?? "n/a",
    amount: formatMoney(open?.balanceCents ?? lease?.monthlyRentCents ?? 0),
    dueDate: open?.dueDate ?? today,
    invoiceNo: open?.number ?? "n/a",
    effectiveDate: lease?.nextRevisionDate ?? today,
    oldRent: formatMoney(lease?.monthlyRentCents ?? 0),
    newRent: formatMoney(Math.round(((lease?.monthlyRentCents ?? 0) * 11) / 10)),
    endDate: lease?.endDate ?? today,
    days: String(lease ? diffDays(lease.endDate, today) : 0),
    receiptNo: "RCT-0000-000000",
    status: "IN PROGRESS",
    outcome: "Refund",
    refund: formatMoney(balance ? Math.max(0, lease?.depositCents ?? 0) : 0),
  };
}

/** Notifications the caller may see: tenants their own, staff everything or just their in app inbox. */
function visible(ctx: Ctx): Notification[] {
  const mine = ctx.query.get("mine") === "true";
  return ctx.db.notifications.filter((n) => {
    if (ctx.user?.role === "TENANT") return n.tenantId === ctx.user.tenantId;
    if (mine) return n.channel === "IN_APP" && n.userId === ctx.user?.id;
    return true;
  });
}

function sendFile(
  format: string,
  title: string,
  lines: string[],
  rows: (string | number)[][],
  filename: string,
): Response {
  if (format === "pdf") return pdfResponse(title, lines, `${filename}.pdf`);
  // The mock has no Excel writer, so xlsx requests get CSV that Excel opens directly.
  return new Response(buildCsv(rows), {
    headers: {
      "Content-Type": "text/csv",
      "Content-Disposition": `attachment; filename="${filename}.csv"`,
    },
  });
}

function reportFormat(ctx: Ctx): "json" | "pdf" | "xlsx" {
  const format = ctx.query.get("format") ?? "json";
  if (format !== "json" && format !== "pdf" && format !== "xlsx")
    throw invalid("Format must be json, pdf or xlsx");
  return format;
}

const money = (cents: number) => formatMoney(cents);

export const commsHandlers = [
  // Notifications
  route("get", "/notifications", ALL, (ctx) => {
    const q = ctx.query;
    const unread = q.get("unreadOnly") === "true";
    const items = visible(ctx).filter(
      (n) =>
        (!q.get("channel") || n.channel === q.get("channel")) &&
        (!q.get("status") || n.status === q.get("status")) &&
        (!q.get("event") || n.event === q.get("event")) &&
        (!q.get("tenantId") || n.tenantId === q.get("tenantId")) &&
        (!unread || n.readAt === null),
    );
    return respondList(ctx, items, {
      search: (n) => [n.subject, n.body, n.recipient],
      defaultSort: "-createdAt",
    });
  }),
  route("post", "/notifications/read-all", ALL, (ctx) => {
    for (const n of visible(ctx)) {
      if (n.readAt === null && n.channel === "IN_APP") {
        n.readAt = ctx.now;
        n.status = "READ";
      }
    }
  }),
  route("post", "/notifications/send", SA_MG_AC, async (ctx) => {
    const body = await ctx.json(
      z.object({
        tenantId: z.string().min(1),
        channel: z.enum(NOTIFICATION_CHANNELS),
        event: z.enum(NOTIFICATION_EVENTS),
        body: z.string().min(1).optional(),
      }),
    );
    const tenant = mustFind(ctx.db.tenants, body.tenantId, "Tenant");
    if (!channelAllowed(ctx.db, tenant.id, body.channel, body.event)) {
      throw invalid(`${tenant.fullName} has switched off ${body.channel.toLowerCase()} messages`, {
        channel: ["This tenant opted out of this channel"],
      });
    }
    const sent = notify(ctx.db, {
      event: body.event,
      channel: body.channel,
      tenant,
      vars: templateVars(ctx.db, tenant.id, ctx.today),
      date: ctx.today,
      force: true,
      bodyOverride: body.body,
    });
    if (!sent)
      throw invalid("No active template exists for this event and channel", {
        event: ["Create or activate a template first"],
      });
    ctx.audit("CREATE", "Notification", sent.id, { event: sent.event, channel: sent.channel });
    return created(sent);
  }),
  route("post", "/notifications/:id/read", ALL, (ctx) => {
    const notification = mustFind(ctx.db.notifications, ctx.params.id, "Notification");
    if (ctx.user?.role === "TENANT" && notification.tenantId !== ctx.user.tenantId)
      throw forbidden();
    notification.readAt ??= ctx.now;
    notification.status = "READ";
    return notification;
  }),

  // Templates
  route("get", "/notification-templates", SA_MG_AC, (ctx) => ctx.db.templates),
  route("patch", "/notification-templates/:id", SA_MG, async (ctx) => {
    const template = mustFind(ctx.db.templates, ctx.params.id, "Template");
    const body = await ctx.json(
      z.object({
        subject: z.string().optional(),
        body: z.string().min(1).optional(),
        active: z.boolean().optional(),
      }),
    );
    const before = { subject: template.subject, body: template.body, active: template.active };
    Object.assign(
      template,
      Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)),
      { updatedAt: ctx.now },
    );
    ctx.audit("UPDATE", "NotificationTemplate", template.id, { ...body }, before);
    return template;
  }),
  route("post", "/notification-templates/:id/preview", SA_MG, async (ctx) => {
    const template = mustFind(ctx.db.templates, ctx.params.id, "Template");
    const body = await ctx.json(
      z.object({ subject: z.string().optional(), body: z.string().optional() }),
    );
    const tenant = ctx.db.tenants.find((t) => t.status === "ACTIVE") ?? ctx.db.tenants[0];
    const vars = tenant ? templateVars(ctx.db, tenant.id, ctx.today) : {};
    return {
      subject: renderTemplate(body.subject ?? template.subject, vars),
      body: renderTemplate(body.body ?? template.body, vars),
    };
  }),

  // Reports. JSON by default, `format=pdf` or `format=xlsx` returns a file.
  route("get", "/reports/tenant-statement", SA_MG_AC_TN, (ctx) => {
    const leaseId = ctx.query.get("leaseId");
    if (!leaseId) throw invalid("leaseId is required", { leaseId: ["Required"] });
    assertLeaseAccess(ctx, leaseId);
    const lease = mustFind(ctx.db.leases, leaseId, "Lease");
    const from =
      ctx.query.get("from") ??
      (lease.startDate > addMonths(ctx.today, -12) ? lease.startDate : addMonths(ctx.today, -12));
    const to = ctx.query.get("to") ?? ctx.today;
    isoDate.parse(from);
    isoDate.parse(to);
    const report = tenantStatement(ctx.db, leaseId, from, to);
    const format = reportFormat(ctx);
    if (format === "json") return report;
    return sendFile(
      format,
      `Statement ${lease.unitNo} ${lease.tenantName}`,
      [
        `Period ${from} to ${to}`,
        `Opening balance ${money(report.openingBalanceCents)}`,
        ...report.entries
          .slice(-40)
          .map(
            (e) =>
              `${e.createdAt.slice(0, 10)}  ${e.description}  ${money(e.debitCents - e.creditCents)}`,
          ),
        `Closing balance ${money(report.closingBalanceCents)}`,
      ],
      [
        ["Date", "Description", "Debit", "Credit", "Balance"],
        ...report.entries.map((e) => [
          e.createdAt.slice(0, 10),
          e.description,
          e.debitCents / 100,
          e.creditCents / 100,
          e.balanceAfterCents / 100,
        ]),
      ],
      `statement-${lease.unitNo}`,
    );
  }),
  route("get", "/reports/income-expense", SA_MG_AC, (ctx) => {
    const month = ctx.query.get("month");
    if (!month || !/^\d{4}-\d{2}$/.test(month))
      throw invalid("month is required as YYYY-MM", { month: ["Use the format YYYY-MM"] });
    const report = incomeExpenseReport(ctx.db, month);
    const format = reportFormat(ctx);
    if (format === "json") return report;
    return sendFile(
      format,
      `Income and expenses ${month}`,
      [
        `Rent ${money(report.income.rentCents)}`,
        `Maintenance ${money(report.income.maintenanceCents)}`,
        `Penalties ${money(report.income.penaltiesCents)}`,
        `Total income ${money(report.income.totalCents)}`,
        ...report.expensesByCategory.map((c) => `${c.categoryName} ${money(c.amountCents)}`),
        `Total expenses ${money(report.totalExpensesCents)}`,
        `Net ${money(report.netCents)}`,
      ],
      [
        ["Section", "Item", "Amount"],
        ["Income", "Rent", report.income.rentCents / 100],
        ["Income", "Maintenance", report.income.maintenanceCents / 100],
        ["Income", "Penalties", report.income.penaltiesCents / 100],
        ...report.expensesByCategory.map((c) => ["Expense", c.categoryName, c.amountCents / 100]),
      ],
      `income-expense-${month}`,
    );
  }),
  route("get", "/reports/profit-loss", SA_MG_AC, (ctx) => {
    const year = Number(ctx.query.get("year"));
    if (!Number.isInteger(year) || year < 2000 || year > 2100)
      throw invalid("year is required", { year: ["Enter a four digit year"] });
    const report = profitLossReport(ctx.db, year);
    const format = reportFormat(ctx);
    if (format === "json") return report;
    return sendFile(
      format,
      `Profit and loss ${year}`,
      [
        ...report.months.map(
          (m) =>
            `${m.month}  income ${money(m.incomeCents)}  expenses ${money(m.expensesCents)}  net ${money(m.netCents)}`,
        ),
        `Net profit ${money(report.netProfitCents)}`,
      ],
      [
        ["Month", "Income", "Expenses", "Net"],
        ...report.months.map((m) => [
          m.month,
          m.incomeCents / 100,
          m.expensesCents / 100,
          m.netCents / 100,
        ]),
      ],
      `profit-loss-${year}`,
    );
  }),
  route("get", "/reports/occupancy", SA_MG_AC, (ctx) => {
    const report = occupancyReport(ctx.db, ctx.today);
    const format = reportFormat(ctx);
    if (format === "json") return report;
    return sendFile(
      format,
      `Occupancy as of ${report.asOf}`,
      [
        `Occupied ${report.occupiedUnits} of ${report.totalUnits} units (${report.occupancyPct}%)`,
        `Vacant ${report.vacantUnits}, under maintenance ${report.maintenanceUnits}`,
        `Rent not earned each month ${money(report.potentialRentLostCents)}`,
        ...report.byBlock.map(
          (b) => `Block ${b.block}: ${b.occupiedUnits} of ${b.totalUnits} (${b.occupancyPct}%)`,
        ),
        ...report.vacant
          .slice(0, 30)
          .map((u) => `${u.unitNo} ${u.status.toLowerCase()} ${money(u.baseRentCents)}`),
      ],
      [
        ["Block", "Units", "Occupied", "Vacant", "Maintenance", "Occupancy %"],
        ...report.byBlock.map((b) => [
          b.block,
          b.totalUnits,
          b.occupiedUnits,
          b.vacantUnits,
          b.maintenanceUnits,
          b.occupancyPct,
        ]),
        [],
        ["Unit", "Status", "Type", "Floor", "Advertised rent"],
        ...report.vacant.map((u) => [u.unitNo, u.status, u.type, u.floor, u.baseRentCents / 100]),
      ],
      `occupancy-${report.asOf}`,
    );
  }),
  route("get", "/reports/arrears", SA_MG_AC, (ctx) => {
    const report = arrearsReport(ctx.db, ctx.today);
    const format = reportFormat(ctx);
    if (format === "json") return report;
    return sendFile(
      format,
      `Arrears as of ${report.asOf}`,
      [
        ...report.rows
          .slice(0, 45)
          .map((r) => `${r.unitNo} ${r.tenantName}  ${money(r.totalCents)}`),
        `Total ${money(report.totalCents)}`,
      ],
      [
        ["Unit", "Tenant", "Current", "1-30", "31-60", "61+", "Penalties", "Total"],
        ...report.rows.map((r) => [
          r.unitNo,
          r.tenantName,
          r.currentCents / 100,
          r.days1to30Cents / 100,
          r.days31to60Cents / 100,
          r.days61PlusCents / 100,
          r.penaltiesCents / 100,
          r.totalCents / 100,
        ]),
      ],
      `arrears-${report.asOf}`,
    );
  }),
];
