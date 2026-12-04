import { z } from "zod";
import type {
  Expense,
  ExpenseCategory,
  InspectionComparison,
  InspectionComparisonLine,
  InspectionDetail,
  InventoryItem,
  MaintenanceJobDetail,
  SettlementDetail,
  ComparisonChange,
} from "@/lib/api/types";
import {
  COST_LINE_TYPES,
  INSPECTION_TYPES,
  INVENTORY_CATEGORIES,
  ITEM_CONDITIONS,
  MAINTENANCE_PRIORITIES,
  MAINTENANCE_STATUSES,
  SIGNER_TYPES,
} from "@/lib/api/types";
import { formatMoney } from "@/lib/utils/money";
import { nextId } from "../../domain/db";
import {
  addCostLine,
  approveSettlement,
  calculateSettlement,
  completeInspection,
  completeJob,
  completeSettlement,
  conflict,
  createInspection,
  createMaintenanceJob,
  generateMaintenanceInvoice,
  invalid,
  mustFind,
  notFound,
  removeCostLine,
  signInspection,
  signSettlement,
  updateInspectionLine,
} from "../../domain/engine";
import { conditionRank, damageDeduction } from "../../domain/rules";
import { SA_AC, SA_MG, SA_MG_AC, SA_MG_AC_TN, SA_MG_MT, SA_MG_TN, STAFF } from "../access";
import { readFormFile, storeUpload } from "../blobs";
import {
  type Ctx,
  assertLeaseAccess,
  cents,
  created,
  forbidden,
  inRange,
  isoDate,
  noContent,
  pdfResponse,
  respondList,
  route,
  scopedLeaseIds,
} from "../http";

const MAINTENANCE_ROLES = [...STAFF, "TENANT"] as const;

const createJobBody = z.object({
  unitId: z.string().min(1),
  title: z.string().min(3, "Give the job a short title"),
  description: z.string().min(3, "Describe the problem"),
  priority: z.enum(MAINTENANCE_PRIORITIES),
  chargeableToTenant: z.boolean().optional(),
  assignedToId: z.string().nullable().optional(),
});

const updateJobBody = z.object({
  title: z.string().min(3).optional(),
  description: z.string().min(3).optional(),
  priority: z.enum(MAINTENANCE_PRIORITIES).optional(),
  status: z.enum(MAINTENANCE_STATUSES).optional(),
  chargeableToTenant: z.boolean().optional(),
  assignedToId: z.string().nullable().optional(),
});

const costLineBody = z.object({
  type: z.enum(COST_LINE_TYPES),
  description: z.string().min(2),
  quantity: z.number().positive(),
  unitCostCents: cents,
});

const expenseBody = z.object({
  categoryId: z.string().min(1),
  amountCents: cents.refine((v) => v > 0, "Amount must be above zero"),
  date: isoDate,
  vendor: z.string().min(1),
  description: z.string().min(1),
  recurring: z.boolean(),
});

const inventoryBody = z.object({
  unitId: z.string().min(1),
  category: z.enum(INVENTORY_CATEGORIES),
  name: z.string().min(1),
  quantity: z.number().int().min(1),
  condition: z.enum(ITEM_CONDITIONS),
  remarks: z.string().nullable(),
  replacementCostCents: cents,
});

const signatureBody = z.object({
  signerType: z.enum(SIGNER_TYPES),
  signerName: z.string().min(2, "Enter the signer's name"),
  imageDataUrl: z.string().startsWith("data:image/", "Draw a signature first"),
});

/** True when the caller may see the job: staff see all, maintenance their own, tenants their own unit. */
function canSeeJob(
  ctx: Ctx,
  job: { leaseId: string | null; requestedById: string | null; assignedToId: string | null },
): boolean {
  const role = ctx.user?.role;
  if (role === "MAINTENANCE") return job.assignedToId === ctx.user?.id;
  if (role === "TENANT") {
    const own = scopedLeaseIds(ctx);
    return (
      (job.leaseId !== null && own?.has(job.leaseId) === true) || job.requestedById === ctx.user?.id
    );
  }
  return true;
}

function jobDetail(ctx: Ctx, id: string): MaintenanceJobDetail {
  const job = mustFind(ctx.db.jobs, id, "Maintenance job");
  if (!canSeeJob(ctx, job)) throw forbidden();
  return {
    ...job,
    costLines: ctx.db.costLines.filter((c) => c.jobId === job.id),
    photos: ctx.db.jobPhotos.filter((p) => p.jobId === job.id).map((p) => p.file),
  };
}

function inspectionDetail(ctx: Ctx, id: string): InspectionDetail {
  const inspection = mustFind(ctx.db.inspections, id, "Inspection");
  assertLeaseAccess(ctx, inspection.leaseId);
  return {
    ...inspection,
    lines: ctx.db.inspectionLines.filter((l) => l.inspectionId === id),
    signatures: ctx.db.signatures.filter(
      (s) => s.subjectType === "INSPECTION" && s.subjectId === id,
    ),
  };
}

function settlementDetail(ctx: Ctx, id: string): SettlementDetail {
  const settlement = mustFind(ctx.db.settlements, id, "Settlement");
  assertLeaseAccess(ctx, settlement.leaseId);
  return {
    ...settlement,
    signatures: ctx.db.signatures.filter(
      (s) => s.subjectType === "SETTLEMENT" && s.subjectId === id,
    ),
  };
}

function changeOf(
  inQty: number,
  inCond: (typeof ITEM_CONDITIONS)[number],
  outQty: number,
  outCond: (typeof ITEM_CONDITIONS)[number],
): ComparisonChange {
  if (outCond === "MISSING" || outQty < inQty) return "MISSING";
  if (outCond === "DAMAGED") return "DAMAGED";
  const delta = conditionRank(outCond) - conditionRank(inCond);
  return delta > 0 ? "WORSE" : delta < 0 ? "BETTER" : "UNCHANGED";
}

function compare(ctx: Ctx, id: string): InspectionComparison {
  const moveOut = mustFind(ctx.db.inspections, id, "Inspection");
  if (moveOut.type !== "MOVE_OUT")
    throw invalid("Comparison is only available for move-out inspections");
  const moveIn =
    [...ctx.db.inspections]
      .reverse()
      .find((i) => i.leaseId === moveOut.leaseId && i.type === "MOVE_IN") ?? null;
  const inLines = moveIn ? ctx.db.inspectionLines.filter((l) => l.inspectionId === moveIn.id) : [];
  const lines: InspectionComparisonLine[] = ctx.db.inspectionLines
    .filter((l) => l.inspectionId === moveOut.id)
    .map((out) => {
      const before = inLines.find((l) => l.itemId === out.itemId);
      const item = ctx.db.inventory.find((i) => i.id === out.itemId);
      const replacement = item?.replacementCostCents ?? 0;
      const inQty = before?.quantityFound ?? out.quantityExpected;
      const inCond = before?.condition ?? item?.condition ?? "GOOD";
      return {
        itemId: out.itemId,
        itemName: out.itemName,
        category: out.category,
        moveInQuantity: inQty,
        moveInCondition: inCond,
        moveOutQuantity: out.quantityFound,
        moveOutCondition: out.condition,
        change: changeOf(inQty, inCond, out.quantityFound, out.condition),
        replacementCostCents: replacement,
        suggestedDeductionCents: damageDeduction({
          quantityExpected: out.quantityExpected,
          quantityFound: out.quantityFound,
          condition: out.condition,
          replacementCostCents: replacement,
        }),
        appliedDeductionCents: out.deductionCents,
      };
    });
  return {
    leaseId: moveOut.leaseId,
    moveInInspectionId: moveIn?.id ?? null,
    moveOutInspectionId: moveOut.id,
    lines,
    totalSuggestedCents: lines.reduce((s, l) => s + l.suggestedDeductionCents, 0),
    totalAppliedCents: lines.reduce((s, l) => s + l.appliedDeductionCents, 0),
  };
}

function signInput(ctx: Ctx, body: z.infer<typeof signatureBody>) {
  if (ctx.user?.role === "TENANT" && body.signerType !== "TENANT") throw forbidden();
  return { ...body, at: ctx.now, ip: "192.168.1.24" };
}

export const operationsHandlers = [
  // Maintenance
  route("get", "/maintenance-jobs", MAINTENANCE_ROLES, (ctx) => {
    const q = ctx.query;
    const chargeable = q.get("chargeableToTenant");
    const items = ctx.db.jobs.filter(
      (j) =>
        canSeeJob(ctx, j) &&
        (!q.get("status") || j.status === q.get("status")) &&
        (!q.get("priority") || j.priority === q.get("priority")) &&
        (!q.get("unitId") || j.unitId === q.get("unitId")) &&
        (!q.get("assignedToId") || j.assignedToId === q.get("assignedToId")) &&
        (chargeable === null || j.chargeableToTenant === (chargeable === "true")),
    );
    return respondList(ctx, items, {
      search: (j) => [j.number, j.title, j.unitNo, j.tenantName],
      defaultSort: "-reportedAt",
    });
  }),
  route("get", "/maintenance-jobs/:id", MAINTENANCE_ROLES, (ctx) => jobDetail(ctx, ctx.params.id)),
  route("post", "/maintenance-jobs", [...SA_MG, "TENANT"], async (ctx) => {
    const body = await ctx.json(createJobBody);
    if (ctx.user?.role === "TENANT") {
      const own = scopedLeaseIds(ctx);
      const unit = mustFind(ctx.db.units, body.unitId, "Unit");
      if (!unit.currentLeaseId || !own?.has(unit.currentLeaseId)) throw forbidden();
      body.chargeableToTenant = false;
      body.assignedToId = null;
    }
    const job = createMaintenanceJob(ctx.db, body, ctx.user?.id ?? null, ctx.now);
    ctx.audit("CREATE", "MaintenanceJob", job.id, { number: job.number, unitNo: job.unitNo });
    return created(job);
  }),
  route("patch", "/maintenance-jobs/:id", SA_MG_MT, async (ctx) => {
    const job = mustFind(ctx.db.jobs, ctx.params.id, "Maintenance job");
    if (!canSeeJob(ctx, job)) throw forbidden();
    const body = await ctx.json(updateJobBody);
    if (body.status === "COMPLETED")
      throw invalid("Use the complete action so costs are locked and billed");
    if (
      ctx.user?.role === "MAINTENANCE" &&
      (body.assignedToId !== undefined || body.chargeableToTenant !== undefined)
    ) {
      throw forbidden();
    }
    if (job.status === "COMPLETED") throw conflict("A completed job cannot be edited");
    if (body.assignedToId !== undefined) {
      const assignee = body.assignedToId
        ? mustFind(ctx.db.users, body.assignedToId, "Assigned user")
        : null;
      job.assignedToId = assignee?.id ?? null;
      job.assignedToName = assignee?.name ?? null;
      if (assignee && job.status === "REQUESTED") job.status = "APPROVED";
    }
    const before = { status: job.status, priority: job.priority };
    for (const [key, value] of Object.entries(body)) {
      if (value !== undefined && key !== "assignedToId") Object.assign(job, { [key]: value });
    }
    ctx.audit("UPDATE", "MaintenanceJob", job.id, { ...body }, before);
    return job;
  }),
  route("post", "/maintenance-jobs/:id/cost-lines", SA_MG_MT, async (ctx) => {
    const job = mustFind(ctx.db.jobs, ctx.params.id, "Maintenance job");
    if (!canSeeJob(ctx, job)) throw forbidden();
    const line = addCostLine(ctx.db, job, await ctx.json(costLineBody));
    ctx.audit("UPDATE", "MaintenanceJob", job.id, {
      addedCostLine: line.description,
      totalCents: line.totalCents,
    });
    return created(line);
  }),
  route("delete", "/maintenance-jobs/:id/cost-lines/:lineId", SA_MG_MT, (ctx) => {
    const job = mustFind(ctx.db.jobs, ctx.params.id, "Maintenance job");
    if (!canSeeJob(ctx, job)) throw forbidden();
    removeCostLine(ctx.db, job, ctx.params.lineId);
    ctx.audit("UPDATE", "MaintenanceJob", job.id, { removedCostLine: ctx.params.lineId });
    return noContent();
  }),
  route("post", "/maintenance-jobs/:id/photos", [...SA_MG_MT, "TENANT"], async (ctx) => {
    const job = mustFind(ctx.db.jobs, ctx.params.id, "Maintenance job");
    if (!canSeeJob(ctx, job)) throw forbidden();
    if (ctx.user?.role === "TENANT" && job.requestedById !== ctx.user.id) throw forbidden();
    if (job.status === "CANCELLED") throw conflict("Cannot add photos to a cancelled job");
    const file = readFormFile(await ctx.form());
    if (!file) throw invalid("Attach a photo", { file: ["A file is required"] });
    if (!file.type.startsWith("image/"))
      throw invalid("Photos must be images", { file: ["Choose an image"] });
    const ref = storeUpload(ctx.db, file);
    ctx.db.jobPhotos.push({ jobId: job.id, file: ref });
    ctx.audit("UPDATE", "MaintenanceJob", job.id, { addedPhoto: ref.name });
    return created(ref);
  }),
  route("post", "/maintenance-jobs/:id/complete", SA_MG_MT, (ctx) => {
    const job = mustFind(ctx.db.jobs, ctx.params.id, "Maintenance job");
    if (!canSeeJob(ctx, job)) throw forbidden();
    const done = completeJob(ctx.db, job, ctx.now, ctx.today, ctx.user?.id ?? "");
    ctx.audit("UPDATE", "MaintenanceJob", job.id, { status: "COMPLETED" });
    return done;
  }),
  route("post", "/maintenance-jobs/:id/invoice", SA_AC, (ctx) => {
    const job = mustFind(ctx.db.jobs, ctx.params.id, "Maintenance job");
    const invoice = generateMaintenanceInvoice(ctx.db, job, ctx.today, ctx.today);
    ctx.audit("CREATE", "Invoice", invoice.id, { maintenanceJobId: job.id });
    return created(invoice);
  }),

  route("get", "/maintenance-staff", SA_MG, (ctx) =>
    ctx.db.users
      .filter((u) => u.role === "MAINTENANCE" && u.status === "ACTIVE")
      .map((u) => ({ id: u.id, name: u.name })),
  ),

  // Expenses
  route("get", "/expense-categories", SA_MG_AC, (ctx) => ctx.db.expenseCategories),
  route("patch", "/expense-categories/:id", SA_AC, async (ctx) => {
    const category = mustFind(ctx.db.expenseCategories, ctx.params.id, "Category");
    const body = await ctx.json(
      z.object({ name: z.string().min(2).optional(), recurringDefault: z.boolean().optional() }),
    );
    if (
      body.name &&
      ctx.db.expenseCategories.some(
        (c) => c.id !== category.id && c.name.toLowerCase() === body.name?.toLowerCase(),
      )
    ) {
      throw conflict("This category already exists");
    }
    const before = { name: category.name, recurringDefault: category.recurringDefault };
    if (body.name !== undefined) category.name = body.name;
    if (body.recurringDefault !== undefined) category.recurringDefault = body.recurringDefault;
    // Expenses carry the category name, keep them in step.
    for (const e of ctx.db.expenses)
      if (e.categoryId === category.id) e.categoryName = category.name;
    ctx.audit("UPDATE", "ExpenseCategory", category.id, { ...body }, before);
    return category;
  }),
  route("delete", "/expense-categories/:id", SA_AC, (ctx) => {
    const index = ctx.db.expenseCategories.findIndex((c) => c.id === ctx.params.id);
    if (index < 0) throw notFound("Category");
    const [category] = ctx.db.expenseCategories.splice(index, 1);
    if (ctx.db.expenses.some((e) => e.categoryId === category.id)) {
      ctx.db.expenseCategories.splice(index, 0, category);
      throw conflict("Expenses use this category, so it cannot be deleted");
    }
    ctx.audit("DELETE", "ExpenseCategory", category.id, null, { name: category.name });
    return noContent();
  }),
  route("post", "/expense-categories", SA_AC, async (ctx) => {
    const body = await ctx.json(
      z.object({ name: z.string().min(2), recurringDefault: z.boolean() }),
    );
    if (ctx.db.expenseCategories.some((c) => c.name.toLowerCase() === body.name.toLowerCase())) {
      throw conflict("This category already exists");
    }
    const category: ExpenseCategory = { id: nextId(ctx.db, "exc"), ...body };
    ctx.db.expenseCategories.push(category);
    ctx.audit("CREATE", "ExpenseCategory", category.id, { name: category.name });
    return created(category);
  }),
  route("get", "/expenses", SA_MG_AC, (ctx) => {
    const q = ctx.query;
    const recurring = q.get("recurring");
    const items = ctx.db.expenses.filter(
      (e) =>
        (!q.get("categoryId") || e.categoryId === q.get("categoryId")) &&
        (recurring === null || e.recurring === (recurring === "true")) &&
        inRange(e.date, q.get("from"), q.get("to")),
    );
    return respondList(ctx, items, {
      search: (e) => [e.vendor, e.description, e.categoryName],
      defaultSort: "-date",
    });
  }),
  route("get", "/expenses/:id", SA_MG_AC, (ctx) =>
    mustFind(ctx.db.expenses, ctx.params.id, "Expense"),
  ),
  route("post", "/expenses", SA_AC, async (ctx) => {
    const body = await ctx.json(expenseBody);
    const category = mustFind(ctx.db.expenseCategories, body.categoryId, "Category");
    const expense: Expense = {
      id: nextId(ctx.db, "exp"),
      ...body,
      categoryName: category.name,
      receiptFile: null,
      createdById: ctx.user?.id ?? "",
    };
    ctx.db.expenses.push(expense);
    ctx.audit("CREATE", "Expense", expense.id, {
      amountCents: expense.amountCents,
      category: category.name,
    });
    return created(expense);
  }),
  route("patch", "/expenses/:id", SA_AC, async (ctx) => {
    const expense = mustFind(ctx.db.expenses, ctx.params.id, "Expense");
    const body = await ctx.json(expenseBody.partial());
    const before = { amountCents: expense.amountCents, categoryId: expense.categoryId };
    Object.assign(
      expense,
      Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)),
    );
    if (body.categoryId)
      expense.categoryName = mustFind(ctx.db.expenseCategories, body.categoryId, "Category").name;
    ctx.audit("UPDATE", "Expense", expense.id, { ...body }, before);
    return expense;
  }),
  route("delete", "/expenses/:id", SA_AC, (ctx) => {
    const index = ctx.db.expenses.findIndex((e) => e.id === ctx.params.id);
    if (index < 0) throw notFound("Expense");
    const [removed] = ctx.db.expenses.splice(index, 1);
    ctx.audit("DELETE", "Expense", removed.id, null, { amountCents: removed.amountCents });
    return noContent();
  }),
  route("post", "/expenses/:id/receipt", SA_AC, async (ctx) => {
    const expense = mustFind(ctx.db.expenses, ctx.params.id, "Expense");
    const file = readFormFile(await ctx.form());
    if (!file) throw invalid("Attach the receipt", { file: ["A file is required"] });
    expense.receiptFile = storeUpload(ctx.db, file);
    ctx.audit("UPDATE", "Expense", expense.id, { receipt: file.name });
    return created(expense.receiptFile);
  }),

  // Inventory
  route("get", "/inventory-items", STAFF, (ctx) => {
    const q = ctx.query;
    const items = ctx.db.inventory.filter(
      (i) =>
        (!q.get("unitId") || i.unitId === q.get("unitId")) &&
        (!q.get("category") || i.category === q.get("category")) &&
        (!q.get("condition") || i.condition === q.get("condition")),
    );
    return respondList(ctx, items, { search: (i) => [i.name, i.unitNo], defaultSort: "name" });
  }),
  route("post", "/inventory-items", SA_MG, async (ctx) => {
    const body = await ctx.json(inventoryBody);
    const unit = mustFind(ctx.db.units, body.unitId, "Unit");
    const item: InventoryItem = {
      id: nextId(ctx.db, "itm"),
      ...body,
      unitNo: unit.unitNo,
      photos: [],
    };
    ctx.db.inventory.push(item);
    ctx.audit("CREATE", "InventoryItem", item.id, { name: item.name, unitNo: unit.unitNo });
    return created(item);
  }),
  route("patch", "/inventory-items/:id", SA_MG_MT, async (ctx) => {
    const item = mustFind(ctx.db.inventory, ctx.params.id, "Inventory item");
    const body = await ctx.json(inventoryBody.omit({ unitId: true }).partial());
    const before = { condition: item.condition, quantity: item.quantity };
    Object.assign(
      item,
      Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)),
    );
    ctx.audit("UPDATE", "InventoryItem", item.id, { ...body }, before);
    return item;
  }),
  route("post", "/inventory-items/:id/photos", SA_MG_MT, async (ctx) => {
    const item = mustFind(ctx.db.inventory, ctx.params.id, "Inventory item");
    const file = readFormFile(await ctx.form());
    if (!file) throw invalid("Attach a photo", { file: ["A file is required"] });
    if (!file.type.startsWith("image/"))
      throw invalid("Only images are accepted", { file: ["Choose an image"] });
    const ref = storeUpload(ctx.db, file);
    item.photos.push(ref);
    ctx.audit("UPDATE", "InventoryItem", item.id, { photo: file.name });
    return created(ref);
  }),
  route("delete", "/inventory-items/:id", SA_MG, (ctx) => {
    const index = ctx.db.inventory.findIndex((i) => i.id === ctx.params.id);
    if (index < 0) throw notFound("Inventory item");
    const [removed] = ctx.db.inventory.splice(index, 1);
    ctx.audit("DELETE", "InventoryItem", removed.id, null, { name: removed.name });
    return noContent();
  }),

  // Inspections
  route("get", "/inspections", [...STAFF, "TENANT"], (ctx) => {
    const own = scopedLeaseIds(ctx);
    const q = ctx.query;
    const items = ctx.db.inspections.filter(
      (i) =>
        (!own || own.has(i.leaseId)) &&
        (!q.get("leaseId") || i.leaseId === q.get("leaseId")) &&
        (!q.get("unitId") || i.unitId === q.get("unitId")) &&
        (!q.get("type") || i.type === q.get("type")) &&
        (!q.get("status") || i.status === q.get("status")),
    );
    return respondList(ctx, items, {
      search: (i) => [i.unitNo, i.tenantName, i.inspectorName],
      defaultSort: "-date",
    });
  }),
  route("get", "/inspections/:id", [...STAFF, "TENANT"], (ctx) =>
    inspectionDetail(ctx, ctx.params.id),
  ),
  route("post", "/inspections", SA_MG, async (ctx) => {
    const body = await ctx.json(
      z.object({
        leaseId: z.string().min(1),
        type: z.enum(INSPECTION_TYPES),
        date: isoDate,
        inspectorId: z.string().optional(),
        notes: z.string().nullable().optional(),
      }),
    );
    const { inspection } = createInspection(
      ctx.db,
      { ...body, inspectorId: body.inspectorId ?? ctx.user?.id ?? "", notes: body.notes ?? null },
      ctx.today,
    );
    ctx.audit("CREATE", "Inspection", inspection.id, {
      type: inspection.type,
      unitNo: inspection.unitNo,
    });
    return created(inspectionDetail(ctx, inspection.id));
  }),
  route("patch", "/inspections/:id/lines/:lineId", SA_MG_MT, async (ctx) => {
    const inspection = mustFind(ctx.db.inspections, ctx.params.id, "Inspection");
    const line = mustFind(ctx.db.inspectionLines, ctx.params.lineId, "Inspection line");
    if (line.inspectionId !== inspection.id) throw forbidden();
    const body = await ctx.json(
      z.object({
        quantityFound: z.number().int().min(0).optional(),
        condition: z.enum(ITEM_CONDITIONS).optional(),
        remarks: z.string().nullable().optional(),
        deductionCents: cents.optional(),
      }),
    );
    if (inspection.status === "SCHEDULED") inspection.status = "IN_PROGRESS";
    return updateInspectionLine(ctx.db, inspection, line, body);
  }),
  route("post", "/inspections/:id/lines/:lineId/photos", SA_MG_MT, async (ctx) => {
    const inspection = mustFind(ctx.db.inspections, ctx.params.id, "Inspection");
    const line = mustFind(ctx.db.inspectionLines, ctx.params.lineId, "Inspection line");
    if (line.inspectionId !== inspection.id) throw forbidden();
    if (inspection.status === "SIGNED") throw conflict("A signed inspection cannot be changed");
    const file = readFormFile(await ctx.form());
    if (!file) throw invalid("Attach a photo", { file: ["A file is required"] });
    const ref = storeUpload(ctx.db, file);
    line.photos.push(ref);
    return created(ref);
  }),
  route("post", "/inspections/:id/complete", SA_MG_MT, (ctx) => {
    const inspection = mustFind(ctx.db.inspections, ctx.params.id, "Inspection");
    const done = completeInspection(ctx.db, inspection);
    ctx.audit("UPDATE", "Inspection", inspection.id, { status: done.status });
    return done;
  }),
  route("post", "/inspections/:id/signatures", SA_MG_TN, async (ctx) => {
    const inspection = mustFind(ctx.db.inspections, ctx.params.id, "Inspection");
    assertLeaseAccess(ctx, inspection.leaseId);
    const signature = signInspection(
      ctx.db,
      inspection,
      signInput(ctx, await ctx.json(signatureBody)),
    );
    ctx.audit("SIGN", "Inspection", inspection.id, { signerType: signature.signerType });
    return created(signature);
  }),
  route("get", "/inspections/:id/compare", SA_MG_AC_TN, (ctx) => {
    const inspection = mustFind(ctx.db.inspections, ctx.params.id, "Inspection");
    assertLeaseAccess(ctx, inspection.leaseId);
    return compare(ctx, ctx.params.id);
  }),
  route("get", "/inspections/:id/pdf", [...STAFF, "TENANT"], (ctx) => {
    const detail = inspectionDetail(ctx, ctx.params.id);
    return pdfResponse(
      `${detail.type === "MOVE_IN" ? "Move-in" : "Move-out"} inspection`,
      [
        `Unit ${detail.unitNo}   Tenant ${detail.tenantName}`,
        `Date ${detail.date}   Inspector ${detail.inspectorName}`,
        `Status ${detail.status}`,
        ...detail.lines.map(
          (l) => `${l.itemName}: ${l.quantityFound}/${l.quantityExpected} ${l.condition}`,
        ),
        `Deductions ${formatMoney(detail.totalDeductionCents)}`,
      ],
      `inspection-${detail.unitNo}-${detail.type.toLowerCase()}.pdf`,
    );
  }),

  // Deposit settlements
  route("get", "/settlements", SA_MG_AC_TN, (ctx) => {
    const own = scopedLeaseIds(ctx);
    const q = ctx.query;
    const items = ctx.db.settlements.filter(
      (s) =>
        (!own || own.has(s.leaseId)) &&
        (!q.get("status") || s.status === q.get("status")) &&
        (!q.get("leaseId") || s.leaseId === q.get("leaseId")),
    );
    return respondList(ctx, items, {
      search: (s) => [s.unitNo, s.tenantName],
      defaultSort: "-createdAt",
    });
  }),
  route("get", "/settlements/:id", SA_MG_AC_TN, (ctx) => settlementDetail(ctx, ctx.params.id)),
  route("post", "/settlements/:leaseId", SA_MG, (ctx) => {
    const settlement = calculateSettlement(ctx.db, ctx.params.leaseId, ctx.now);
    ctx.audit("SETTLE", "DepositSettlement", settlement.id, {
      refundCents: settlement.refundCents,
    });
    return settlementDetail(ctx, settlement.id);
  }),
  route("post", "/settlements/:id/signatures", SA_MG_TN, async (ctx) => {
    const settlement = mustFind(ctx.db.settlements, ctx.params.id, "Settlement");
    assertLeaseAccess(ctx, settlement.leaseId);
    const signature = signSettlement(
      ctx.db,
      settlement,
      signInput(ctx, await ctx.json(signatureBody)),
    );
    ctx.audit("SIGN", "DepositSettlement", settlement.id, { signerType: signature.signerType });
    return created(signature);
  }),
  route("post", "/settlements/:id/approve", SA_MG, (ctx) => {
    const settlement = mustFind(ctx.db.settlements, ctx.params.id, "Settlement");
    approveSettlement(
      ctx.db,
      settlement,
      { id: ctx.user?.id ?? "", name: ctx.user?.name ?? "" },
      ctx.now,
    );
    ctx.audit("APPROVE", "DepositSettlement", settlement.id, {
      refundCents: settlement.refundCents,
    });
    return settlementDetail(ctx, settlement.id);
  }),
  route("post", "/settlements/:id/complete", SA_MG_AC, (ctx) => {
    const settlement = mustFind(ctx.db.settlements, ctx.params.id, "Settlement");
    completeSettlement(
      ctx.db,
      settlement,
      { id: ctx.user?.id ?? "", name: ctx.user?.name ?? "" },
      ctx.now,
    );
    ctx.audit("SETTLE", "DepositSettlement", settlement.id, {
      status: "COMPLETED",
      refundCents: settlement.refundCents,
    });
    return settlementDetail(ctx, settlement.id);
  }),
  route("get", "/settlements/:id/statement/pdf", SA_MG_AC_TN, (ctx) => {
    const s = settlementDetail(ctx, ctx.params.id);
    return pdfResponse(
      "Deposit settlement statement",
      [
        `Unit ${s.unitNo}   Tenant ${s.tenantName}`,
        `Deposit held ${formatMoney(s.depositCents)}`,
        `Less outstanding rent ${formatMoney(s.outstandingRentCents)}`,
        `Less late penalties ${formatMoney(s.penaltiesCents)}`,
        `Less maintenance charges ${formatMoney(s.maintenanceCents)}`,
        `Less damage charges ${formatMoney(s.damagesCents)}`,
        s.refundCents >= 0
          ? `Refund due to tenant ${formatMoney(s.refundCents)}`
          : `Balance due from tenant ${formatMoney(-s.refundCents)}`,
        `Status ${s.status}`,
      ],
      `settlement-${s.unitNo}.pdf`,
    );
  }),
];
