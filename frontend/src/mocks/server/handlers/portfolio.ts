import { z } from "zod";
import type {
  AgreementDocument,
  Lease,
  NotificationPreferences,
  OutstandingCharge,
  PaymentInfo,
  Property,
  Tenant,
  Unit,
} from "@/lib/api/types";
import { ID_TYPES, TENANT_STATUSES, UNIT_STATUSES, UNIT_TYPES } from "@/lib/api/types";
import { nextId } from "../../domain/db";
import {
  activeLeaseForUnit,
  conflict,
  createRevision,
  invalid,
  leaseBalance,
  mustFind,
  outstandingCharges,
  renewLease,
  startMoveOut,
} from "../../domain/engine";
import { orderedCharges } from "../../domain/rules";
import { addMonths } from "../../util/dates";
import { ALL, SA_MG, SA_MG_AC_TN, STAFF } from "../access";
import { getBlob, readFormFile, storeUpload } from "../blobs";
import {
  assertLeaseAccess,
  bps,
  cents,
  created,
  fileResponse,
  forbidden,
  inRange,
  isoDate,
  pdfResponse,
  respondList,
  route,
  scopedLeaseIds,
} from "../http";
import { formatMoney } from "@/lib/utils/money";

const propertyBody = z.object({
  name: z.string().min(2),
  address: z.string().min(2),
  city: z.string().min(2),
  district: z.string().min(2),
  contactPhone: z.string().min(5),
  contactEmail: z.string().email("Enter a valid email address"),
  bank: z
    .object({
      bankName: z.string().min(2, "Enter the bank name"),
      accountName: z.string().min(2, "Enter the account name"),
      accountNumber: z.string().min(4, "Enter the account number"),
      branch: z.string().min(2, "Enter the branch"),
    })
    .nullable()
    .optional(),
});

const myContactBody = z.object({
  phone: z.string().min(7, "Enter a phone number").optional(),
  email: z.string().email("Enter a valid email address").optional(),
  whatsapp: z.string().nullable().optional(),
});

const preferencesBody = z.object({ email: z.boolean(), sms: z.boolean(), whatsapp: z.boolean() });

const unitBody = z.object({
  propertyId: z.string().min(1),
  unitNo: z.string().min(1),
  type: z.enum(UNIT_TYPES),
  floor: z.number().int().min(0).max(60),
  sizeSqft: z.number().positive(),
  bedrooms: z.number().int().min(0).max(10),
  baseRentCents: cents,
});

const tenantBody = z.object({
  fullName: z.string().min(2, "Enter the full name"),
  idType: z.enum(ID_TYPES),
  idNumber: z.string().min(5, "Enter the ID number"),
  phone: z.string().min(7, "Enter a phone number"),
  email: z.string().email("Enter a valid email address"),
  whatsapp: z.string().nullable(),
  address: z.string().nullable(),
  emergencyContact: z.object({
    name: z.string().min(1),
    phone: z.string().min(1),
    relationship: z.string().min(1),
  }),
});

const leaseBody = z.object({
  unitId: z.string().min(1),
  tenantId: z.string().min(1),
  startDate: isoDate,
  endDate: isoDate,
  monthlyRentCents: cents.refine((v) => v > 0, "Rent must be greater than zero"),
  depositCents: cents,
  dueDay: z.number().int().min(1).max(28),
  rentIncreaseBps: bps.nullable().optional(),
});

export const portfolioHandlers = [
  // Properties
  route("get", "/properties", STAFF, (ctx) =>
    respondList(ctx, ctx.db.properties, { search: (p) => [p.name, p.city], defaultSort: "name" }),
  ),
  route("get", "/properties/:id", STAFF, (ctx) =>
    mustFind(ctx.db.properties, ctx.params.id, "Property"),
  ),
  route("post", "/properties", SA_MG, async (ctx) => {
    const body = await ctx.json(propertyBody);
    const property: Property = {
      id: nextId(ctx.db, "prp"),
      ...body,
      bank: body.bank ?? null,
      logo: null,
      totalUnits: 0,
    };
    ctx.db.properties.push(property);
    ctx.audit("CREATE", "Property", property.id, { ...body });
    return created(property);
  }),
  route("patch", "/properties/:id", SA_MG, async (ctx) => {
    const property = mustFind(ctx.db.properties, ctx.params.id, "Property");
    const body = await ctx.json(propertyBody.partial());
    Object.assign(
      property,
      Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)),
    );
    ctx.audit("UPDATE", "Property", property.id, { ...body });
    return property;
  }),
  route("post", "/properties/:id/logo", SA_MG, async (ctx) => {
    const property = mustFind(ctx.db.properties, ctx.params.id, "Property");
    const file = readFormFile(await ctx.form());
    if (!file) throw invalid("Attach a logo", { file: ["A file is required"] });
    if (!file.type.startsWith("image/"))
      throw invalid("Only images are accepted", { file: ["Choose a PNG, JPG or SVG image"] });
    property.logo = storeUpload(ctx.db, file);
    ctx.audit("UPDATE", "Property", property.id, { logo: file.name });
    return property;
  }),

  // Units
  route("get", "/units", ALL, (ctx) => {
    const own = scopedLeaseIds(ctx);
    const ownUnits = own
      ? new Set(ctx.db.leases.filter((l) => own.has(l.id)).map((l) => l.unitId))
      : null;
    const q = ctx.query;
    const floor = q.get("floor");
    const items = ctx.db.units.filter(
      (u) =>
        (!ownUnits || ownUnits.has(u.id)) &&
        (!q.get("propertyId") || u.propertyId === q.get("propertyId")) &&
        (!q.get("status") || u.status === q.get("status")) &&
        (!q.get("type") || u.type === q.get("type")) &&
        (floor === null || u.floor === Number(floor)),
    );
    return respondList(ctx, items, {
      search: (u) => [u.unitNo, u.currentTenantName],
      defaultSort: "unitNo",
    });
  }),
  route("get", "/units/:id", ALL, (ctx) => {
    const unit = mustFind(ctx.db.units, ctx.params.id, "Unit");
    const own = scopedLeaseIds(ctx);
    if (own && !(unit.currentLeaseId && own.has(unit.currentLeaseId))) throw forbidden();
    return unit;
  }),
  route("post", "/units", SA_MG, async (ctx) => {
    const body = await ctx.json(unitBody);
    mustFind(ctx.db.properties, body.propertyId, "Property");
    if (
      ctx.db.units.some(
        (u) =>
          u.propertyId === body.propertyId && u.unitNo.toLowerCase() === body.unitNo.toLowerCase(),
      )
    ) {
      throw conflict(`Unit ${body.unitNo} already exists`);
    }
    const unit: Unit = {
      id: nextId(ctx.db, "unt"),
      ...body,
      status: "VACANT",
      currentLeaseId: null,
      currentTenantName: null,
    };
    ctx.db.units.push(unit);
    ctx.audit("CREATE", "Unit", unit.id, { unitNo: unit.unitNo });
    return created(unit);
  }),
  route("patch", "/units/:id", SA_MG, async (ctx) => {
    const unit = mustFind(ctx.db.units, ctx.params.id, "Unit");
    const body = await ctx.json(
      unitBody.partial().extend({ status: z.enum(UNIT_STATUSES).optional() }),
    );
    if (body.status && body.status !== unit.status && unit.currentLeaseId) {
      throw conflict("The unit has a live lease. Move the tenant out before changing its status");
    }
    const before = { status: unit.status, baseRentCents: unit.baseRentCents };
    Object.assign(
      unit,
      Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)),
    );
    ctx.audit("UPDATE", "Unit", unit.id, { ...body }, before);
    return unit;
  }),

  route("get", "/property/payment-info", ALL, (ctx): PaymentInfo => {
    const p = ctx.db.properties[0];
    return {
      propertyName: p.name,
      contactPhone: p.contactPhone,
      contactEmail: p.contactEmail,
      bank: p.bank,
    };
  }),

  // The signed in tenant's own profile
  route("get", "/me/tenant", ["TENANT"], (ctx) =>
    mustFind(ctx.db.tenants, ctx.user?.tenantId ?? "", "Tenant"),
  ),
  route("patch", "/me/tenant", ["TENANT"], async (ctx) => {
    const tenant = mustFind(ctx.db.tenants, ctx.user?.tenantId ?? "", "Tenant");
    const body = await ctx.json(myContactBody);
    const before = { phone: tenant.phone, email: tenant.email, whatsapp: tenant.whatsapp };
    Object.assign(
      tenant,
      Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)),
    );
    ctx.audit("UPDATE", "Tenant", tenant.id, { ...body }, before);
    return tenant;
  }),
  route("get", "/me/notification-preferences", ["TENANT"], (ctx): NotificationPreferences => {
    const id = ctx.user?.tenantId ?? "";
    return ctx.db.notificationPrefs[id] ?? { email: true, sms: true, whatsapp: true };
  }),
  route(
    "put",
    "/me/notification-preferences",
    ["TENANT"],
    async (ctx): Promise<NotificationPreferences> => {
      const id = ctx.user?.tenantId ?? "";
      const body = await ctx.json(preferencesBody);
      ctx.db.notificationPrefs[id] = body;
      ctx.audit("UPDATE", "Tenant", id, { notificationPreferences: body });
      return body;
    },
  ),

  // Tenants
  route("get", "/tenants", SA_MG_AC_TN, (ctx) => {
    const status = ctx.query.get("status");
    const items = ctx.db.tenants.filter(
      (t) =>
        (ctx.user?.role !== "TENANT" || t.id === ctx.user.tenantId) &&
        (!status || t.status === status),
    );
    return respondList(ctx, items, {
      search: (t) => [t.fullName, t.idNumber, t.email, t.phone, t.currentUnitNo],
      defaultSort: "fullName",
    });
  }),
  route("get", "/tenants/:id", SA_MG_AC_TN, (ctx) => {
    const tenant = mustFind(ctx.db.tenants, ctx.params.id, "Tenant");
    if (ctx.user?.role === "TENANT" && tenant.id !== ctx.user.tenantId) throw forbidden();
    return tenant;
  }),
  route("post", "/tenants", SA_MG, async (ctx) => {
    const body = await ctx.json(tenantBody);
    if (ctx.db.tenants.some((t) => t.idNumber.toLowerCase() === body.idNumber.toLowerCase())) {
      throw conflict("A tenant with this ID number already exists");
    }
    const tenant: Tenant = {
      id: nextId(ctx.db, "ten"),
      ...body,
      status: "PROSPECT",
      currentUnitNo: null,
      createdAt: ctx.now,
    };
    ctx.db.tenants.push(tenant);
    ctx.audit("CREATE", "Tenant", tenant.id, { fullName: tenant.fullName });
    return created(tenant);
  }),
  route("patch", "/tenants/:id", SA_MG, async (ctx) => {
    const tenant = mustFind(ctx.db.tenants, ctx.params.id, "Tenant");
    const body = await ctx.json(
      tenantBody.partial().extend({ status: z.enum(TENANT_STATUSES).optional() }),
    );
    const before = { fullName: tenant.fullName, status: tenant.status };
    Object.assign(
      tenant,
      Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)),
    );
    ctx.audit("UPDATE", "Tenant", tenant.id, { ...body }, before);
    return tenant;
  }),

  // Leases
  route("get", "/leases", SA_MG_AC_TN, (ctx) => {
    const own = scopedLeaseIds(ctx);
    const q = ctx.query;
    const within = q.get("expiringWithinDays");
    const items = ctx.db.leases.filter(
      (l) =>
        (!own || own.has(l.id)) &&
        (!q.get("status") || l.status === q.get("status")) &&
        (!q.get("tenantId") || l.tenantId === q.get("tenantId")) &&
        (!q.get("unitId") || l.unitId === q.get("unitId")) &&
        (!within ||
          (l.status === "ACTIVE" && l.daysToExpiry >= 0 && l.daysToExpiry <= Number(within))),
    );
    return respondList(ctx, items, {
      search: (l) => [l.unitNo, l.tenantName],
      defaultSort: "endDate",
    });
  }),
  route("get", "/leases/:id", SA_MG_AC_TN, (ctx) => {
    assertLeaseAccess(ctx, ctx.params.id);
    return mustFind(ctx.db.leases, ctx.params.id, "Lease");
  }),
  route("post", "/leases", SA_MG, async (ctx) => {
    const body = await ctx.json(leaseBody);
    const unit = mustFind(ctx.db.units, body.unitId, "Unit");
    const tenant = mustFind(ctx.db.tenants, body.tenantId, "Tenant");
    if (body.endDate <= body.startDate) {
      throw invalid("The end date must be after the start date", {
        endDate: ["Choose a later date"],
      });
    }
    if (activeLeaseForUnit(ctx.db, unit.id))
      throw conflict(`Unit ${unit.unitNo} already has a live lease`);
    if (unit.status === "MAINTENANCE") throw conflict(`Unit ${unit.unitNo} is under maintenance`);
    const lease: Lease = {
      id: nextId(ctx.db, "lse"),
      unitId: unit.id,
      unitNo: unit.unitNo,
      tenantId: tenant.id,
      tenantName: tenant.fullName,
      startDate: body.startDate,
      endDate: body.endDate,
      monthlyRentCents: body.monthlyRentCents,
      initialRentCents: body.monthlyRentCents,
      depositCents: body.depositCents,
      dueDay: body.dueDay,
      status: "ACTIVE",
      nextRevisionDate: addMonths(body.startDate, 12),
      rentIncreaseBps: body.rentIncreaseBps ?? null,
      moveOutDate: null,
      daysToExpiry: 0,
      hasAgreement: false,
      createdAt: ctx.now,
    };
    ctx.db.leases.push(lease);
    unit.status = "OCCUPIED";
    tenant.status = "ACTIVE";
    ctx.audit("CREATE", "Lease", lease.id, { unitNo: lease.unitNo, tenant: lease.tenantName });
    return created(lease);
  }),
  route("patch", "/leases/:id", SA_MG, async (ctx) => {
    const lease = mustFind(ctx.db.leases, ctx.params.id, "Lease");
    const body = await ctx.json(
      z.object({
        endDate: isoDate.optional(),
        dueDay: z.number().int().min(1).max(28).optional(),
        depositCents: cents.optional(),
        rentIncreaseBps: bps.nullable().optional(),
      }),
    );
    if (body.endDate && body.endDate <= lease.startDate) {
      throw invalid("The end date must be after the start date", {
        endDate: ["Choose a later date"],
      });
    }
    const before = {
      endDate: lease.endDate,
      dueDay: lease.dueDay,
      depositCents: lease.depositCents,
    };
    Object.assign(
      lease,
      Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)),
    );
    ctx.audit("UPDATE", "Lease", lease.id, { ...body }, before);
    return lease;
  }),
  route("post", "/leases/:id/renew", SA_MG, async (ctx) => {
    const lease = mustFind(ctx.db.leases, ctx.params.id, "Lease");
    const body = await ctx.json(z.object({ endDate: isoDate, monthlyRentCents: cents.optional() }));
    const before = { endDate: lease.endDate, monthlyRentCents: lease.monthlyRentCents };
    renewLease(lease, body.endDate, body.monthlyRentCents);
    ctx.audit("UPDATE", "Lease", lease.id, { renewedTo: body.endDate }, before);
    return lease;
  }),
  route("post", "/leases/:id/terminate", SA_MG, async (ctx) => {
    const lease = mustFind(ctx.db.leases, ctx.params.id, "Lease");
    const body = await ctx.json(
      z.object({ moveOutDate: isoDate, reason: z.string().min(2, "Give a reason") }),
    );
    startMoveOut(ctx.db, lease, body.moveOutDate);
    ctx.audit("UPDATE", "Lease", lease.id, {
      status: "MOVE_OUT",
      moveOutDate: body.moveOutDate,
      reason: body.reason,
    });
    return lease;
  }),
  route("get", "/leases/:id/balance", SA_MG_AC_TN, (ctx) => {
    assertLeaseAccess(ctx, ctx.params.id);
    mustFind(ctx.db.leases, ctx.params.id, "Lease");
    return leaseBalance(ctx.db, ctx.params.id);
  }),
  route("get", "/leases/:id/outstanding-charges", SA_MG_AC_TN, (ctx): OutstandingCharge[] => {
    assertLeaseAccess(ctx, ctx.params.id);
    mustFind(ctx.db.leases, ctx.params.id, "Lease");
    return orderedCharges(outstandingCharges(ctx.db, ctx.params.id)).map((c) => ({
      kind: c.kind,
      targetType: c.targetType,
      invoiceId: c.targetType === "INVOICE" ? c.id : null,
      penaltyId: c.targetType === "PENALTY" ? c.id : null,
      label: c.label,
      date: c.date,
      outstandingCents: c.outstandingCents,
    }));
  }),
  route("get", "/leases/:id/ledger", SA_MG_AC_TN, (ctx) => {
    assertLeaseAccess(ctx, ctx.params.id);
    mustFind(ctx.db.leases, ctx.params.id, "Lease");
    const from = ctx.query.get("from");
    const to = ctx.query.get("to");
    const items = ctx.db.ledger.filter(
      (e) => e.leaseId === ctx.params.id && inRange(e.createdAt, from, to),
    );
    return respondList(ctx, items, { search: (e) => [e.description], defaultSort: "-createdAt" });
  }),

  // Agreements
  route("get", "/leases/:id/agreements", SA_MG_AC_TN, (ctx) => {
    assertLeaseAccess(ctx, ctx.params.id);
    mustFind(ctx.db.leases, ctx.params.id, "Lease");
    return ctx.db.agreements
      .filter((a) => a.leaseId === ctx.params.id)
      .sort((a, b) => b.version - a.version);
  }),
  route("post", "/leases/:id/agreements", SA_MG, async (ctx) => {
    const lease = mustFind(ctx.db.leases, ctx.params.id, "Lease");
    const form = await ctx.form();
    const file = readFormFile(form);
    if (!file) throw invalid("Attach the signed agreement", { file: ["A file is required"] });
    if (file.size > 10 * 1024 * 1024)
      throw invalid("The file is larger than 10 MB", { file: ["Maximum size is 10 MB"] });
    const version =
      ctx.db.agreements
        .filter((a) => a.leaseId === lease.id)
        .reduce((m, a) => Math.max(m, a.version), 0) + 1;
    const notes = form.get("notes");
    const agreement: AgreementDocument = {
      id: nextId(ctx.db, "agr"),
      leaseId: lease.id,
      version,
      file: storeUpload(ctx.db, file),
      notes: typeof notes === "string" && notes ? notes : null,
      uploadedById: ctx.user?.id ?? "",
      uploadedByName: ctx.user?.name ?? "",
      uploadedAt: ctx.now,
    };
    ctx.db.agreements.push(agreement);
    ctx.audit("CREATE", "AgreementDocument", agreement.id, { leaseId: lease.id, version });
    return created(agreement);
  }),
  route("get", "/leases/:id/agreements/:agreementId/download", SA_MG_AC_TN, (ctx) => {
    assertLeaseAccess(ctx, ctx.params.id);
    const agreement = mustFind(ctx.db.agreements, ctx.params.agreementId, "Agreement");
    if (agreement.leaseId !== ctx.params.id) throw forbidden();
    const blob = getBlob(agreement.file.id);
    if (blob) return fileResponse(blob, agreement.file.name, agreement.file.contentType);
    const lease = mustFind(ctx.db.leases, agreement.leaseId, "Lease");
    return pdfResponse(
      `Lease agreement v${agreement.version}`,
      [
        `Unit ${lease.unitNo}`,
        `Tenant ${lease.tenantName}`,
        `Term ${lease.startDate} to ${lease.endDate}`,
        `Monthly rent ${formatMoney(lease.monthlyRentCents)}`,
        `Deposit ${formatMoney(lease.depositCents)}`,
        "Placeholder document generated by the mock API.",
      ],
      agreement.file.name,
    );
  }),

  // Rent revisions
  route("get", "/leases/:id/rent-revisions", SA_MG_AC_TN, (ctx) => {
    assertLeaseAccess(ctx, ctx.params.id);
    mustFind(ctx.db.leases, ctx.params.id, "Lease");
    return ctx.db.revisions
      .filter((r) => r.leaseId === ctx.params.id)
      .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
  }),
  route("post", "/leases/:id/rent-revisions", SA_MG, async (ctx) => {
    const lease = mustFind(ctx.db.leases, ctx.params.id, "Lease");
    const body = await ctx.json(z.object({ effectiveDate: isoDate, rateBps: bps }));
    const revision = createRevision(ctx.db, lease, body.effectiveDate, body.rateBps);
    ctx.audit("CREATE", "RentRevision", revision.id, { leaseId: lease.id, rateBps: body.rateBps });
    return created(revision);
  }),
  route("get", "/rent-revisions", SA_MG_AC_TN, (ctx) => {
    const own = scopedLeaseIds(ctx);
    const q = ctx.query;
    const items = ctx.db.revisions.filter(
      (r) =>
        (!own || own.has(r.leaseId)) &&
        (!q.get("leaseId") || r.leaseId === q.get("leaseId")) &&
        inRange(r.effectiveDate, q.get("from"), q.get("to")),
    );
    return respondList(ctx, items, {
      search: (r) => [r.unitNo, r.tenantName],
      defaultSort: "-effectiveDate",
    });
  }),
  route("get", "/rent-revisions/:id/notice/pdf", SA_MG_AC_TN, (ctx) => {
    const revision = mustFind(ctx.db.revisions, ctx.params.id, "Rent revision");
    assertLeaseAccess(ctx, revision.leaseId);
    return pdfResponse(
      "Rent revision notice",
      [
        `Tenant ${revision.tenantName}`,
        `Unit ${revision.unitNo}`,
        `Effective ${revision.effectiveDate}`,
        `Current rent ${formatMoney(revision.oldRentCents)}`,
        `New rent ${formatMoney(revision.newRentCents)}`,
        `Increase ${(revision.rateBps / 100).toFixed(2)} percent`,
      ],
      `rent-revision-${revision.unitNo}.pdf`,
    );
  }),
];
