import { z } from "zod";
import type { AuditLog, BillingSettings, ReminderSchedule, User } from "@/lib/api/types";
import { AUDIT_ACTIONS, USER_STATUSES } from "@/lib/api/types";
import { addAudit, nextId } from "../../domain/db";
import { DomainError, conflict, invalid, mustFind } from "../../domain/engine";
import { dashboardSummary } from "../../domain/analytics";
import { SA, SA_MG, SA_MG_AC, STAFF } from "../access";
import { getBlob } from "../blobs";
import {
  TOKEN_PREFIX,
  bps,
  fileResponse,
  inRange,
  pdfResponse,
  respondList,
  roleSchema,
  route,
  userFromRequest,
} from "../http";

const TOKEN_TTL_SECONDS = 900;

const loginBody = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
  rememberMe: z.boolean().optional(),
});

const createUserBody = z.object({
  name: z.string().min(2, "Name is too short"),
  email: z.string().email("Enter a valid email address"),
  phone: z.string().nullable().optional(),
  role: roleSchema,
  tenantId: z.string().nullable().optional(),
});

const updateUserBody = z.object({
  name: z.string().min(2).optional(),
  phone: z.string().nullable().optional(),
  role: roleSchema.optional(),
  status: z.enum(USER_STATUSES).optional(),
});

const passwordTokenBody = z.object({
  token: z.string().min(1),
  password: z.string().min(8, "Use at least 8 characters"),
});

/** Demo links for the mock: `demo-reset` and `demo-invite` work, anything else is a dead link. */
export const MOCK_RESET_TOKEN = "demo-reset";
export const MOCK_INVITE_TOKEN = "demo-invite";

function checkPasswordToken(token: string, kind: "reset" | "invite"): void {
  const valid = kind === "reset" ? MOCK_RESET_TOKEN : MOCK_INVITE_TOKEN;
  if (token !== valid) {
    throw new DomainError(
      410,
      "TOKEN_INVALID",
      kind === "reset"
        ? "This reset link has expired or was already used. Request a new one."
        : "This invite link has expired or was already used. Ask an administrator to invite you again.",
    );
  }
}

const billingBody = z.object({
  billingDay: z.number().int().min(1).max(28),
  penaltyRateBps: bps,
  penaltyGraceDays: z.number().int().min(0).max(90),
  penaltyCapPct: z.number().min(0).max(1000).nullable(),
  rentIncreaseBps: bps,
});

const reminderBody = z.object({
  daysBeforeDue: z.number().int().min(0).max(30),
  onDueDate: z.boolean(),
  overdueEveryDays: z.number().int().min(0).max(30),
  expiry90: z.boolean(),
  expiry60: z.boolean(),
  expiry30: z.boolean(),
});

export const adminHandlers = [
  // Auth
  route("post", "/auth/login", "PUBLIC", async (ctx) => {
    const body = await ctx.json(loginBody);
    const user = ctx.db.users.find((u) => u.email.toLowerCase() === body.email.toLowerCase());
    if (!user || body.password.length < 4) {
      throw new DomainError(401, "INVALID_CREDENTIALS", "Incorrect email or password.");
    }
    if (user.status !== "ACTIVE") {
      throw new DomainError(
        403,
        "ACCOUNT_DISABLED",
        "This account has been disabled. Contact an administrator.",
      );
    }
    user.lastLoginAt = ctx.now;
    addAudit(ctx.db, {
      user: { id: user.id, name: user.name },
      action: "LOGIN",
      entity: "User",
      entityId: user.id,
      at: ctx.now,
    });
    return { user, accessToken: `${TOKEN_PREFIX}${user.id}`, expiresIn: TOKEN_TTL_SECONDS };
  }),
  route("post", "/auth/refresh", "PUBLIC", (ctx) => {
    // The real backend reads an HTTP-only cookie. The mock accepts the previous bearer token instead.
    const user = userFromRequest(ctx.request, ctx.db);
    if (!user)
      throw new DomainError(
        401,
        "UNAUTHENTICATED",
        "Your session has expired. Please sign in again.",
      );
    return { accessToken: `${TOKEN_PREFIX}${user.id}`, expiresIn: TOKEN_TTL_SECONDS };
  }),
  route("post", "/auth/logout", "ANY", (ctx) => {
    ctx.audit("LOGOUT", "User", ctx.user?.id ?? null);
  }),
  route("get", "/auth/me", "ANY", (ctx) => ctx.user),
  route("post", "/auth/forgot-password", "PUBLIC", async (ctx) => {
    await ctx.json(z.object({ email: z.string().email() }));
    // Always succeeds so the endpoint cannot be used to discover which emails exist.
  }),
  route("post", "/auth/reset-password", "PUBLIC", async (ctx) => {
    const body = await ctx.json(passwordTokenBody);
    checkPasswordToken(body.token, "reset");
  }),
  route("post", "/auth/set-password", "PUBLIC", async (ctx) => {
    const body = await ctx.json(passwordTokenBody);
    checkPasswordToken(body.token, "invite");
  }),
  route("post", "/auth/change-password", "ANY", async (ctx) => {
    const body = await ctx.json(
      z.object({
        currentPassword: z.string().min(1),
        newPassword: z.string().min(8, "Use at least 8 characters"),
      }),
    );
    if (body.currentPassword.length < 4)
      throw invalid("Current password is incorrect", { currentPassword: ["Incorrect password"] });
    ctx.audit("UPDATE", "User", ctx.user?.id ?? null, { passwordChanged: true });
  }),

  // Users
  route("get", "/users", SA, (ctx) => {
    const role = ctx.query.get("role");
    const status = ctx.query.get("status");
    const items = ctx.db.users.filter(
      (u) => (!role || u.role === role) && (!status || u.status === status),
    );
    return respondList(ctx, items, {
      search: (u) => [u.name, u.email, u.phone],
      defaultSort: "name",
    });
  }),
  route("get", "/users/:id", SA, (ctx) => mustFind(ctx.db.users, ctx.params.id, "User")),
  route("post", "/users", SA, async (ctx) => {
    const body = await ctx.json(createUserBody);
    if (ctx.db.users.some((u) => u.email.toLowerCase() === body.email.toLowerCase())) {
      throw conflict("A user with this email already exists");
    }
    if (body.role === "TENANT") {
      if (!body.tenantId)
        throw invalid("Pick the tenant this login belongs to", {
          tenantId: ["Required for tenant logins"],
        });
      mustFind(ctx.db.tenants, body.tenantId, "Tenant");
    }
    const user: User = {
      id: nextId(ctx.db, "usr"),
      name: body.name,
      email: body.email,
      phone: body.phone ?? null,
      role: body.role,
      status: "ACTIVE",
      tenantId: body.role === "TENANT" ? (body.tenantId ?? null) : null,
      lastLoginAt: null,
      createdAt: ctx.now,
    };
    ctx.db.users.push(user);
    ctx.audit("CREATE", "User", user.id, { email: user.email, role: user.role });
    return user;
  }),
  route("patch", "/users/:id", SA, async (ctx) => {
    const user = mustFind(ctx.db.users, ctx.params.id, "User");
    const body = await ctx.json(updateUserBody);
    if (
      user.id === ctx.user?.id &&
      (body.status === "DISABLED" || (body.role && body.role !== user.role))
    ) {
      throw conflict("You cannot disable or change the role of your own account");
    }
    const before = { name: user.name, role: user.role, status: user.status };
    Object.assign(
      user,
      Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)),
    );
    ctx.audit("UPDATE", "User", user.id, { ...body }, before);
    return user;
  }),

  // Roles
  route("get", "/roles", SA, (ctx) => ctx.db.roles),
  route("put", "/roles/:id/permissions", SA, async (ctx) => {
    const role = mustFind(ctx.db.roles, ctx.params.id, "Role");
    const body = await ctx.json(z.object({ permissions: z.array(z.string()) }));
    const before = { permissions: role.permissions };
    role.permissions = [...new Set(body.permissions)];
    ctx.audit("UPDATE", "Role", role.id, { permissions: role.permissions }, before);
    return role;
  }),

  // Audit log
  route("get", "/audit-logs", SA, (ctx) => {
    const userId = ctx.query.get("userId");
    const action = ctx.query.get("action");
    const entity = ctx.query.get("entity");
    const from = ctx.query.get("from");
    const to = ctx.query.get("to");
    if (action && !(AUDIT_ACTIONS as readonly string[]).includes(action))
      throw invalid("Unknown audit action");
    const items = ctx.db.auditLogs.filter(
      (a: AuditLog) =>
        (!userId || a.userId === userId) &&
        (!action || a.action === action) &&
        (!entity || a.entity === entity) &&
        inRange(a.createdAt, from, to),
    );
    return respondList(ctx, items, {
      search: (a) => [a.userName, a.entity, a.entityId],
      defaultSort: "-createdAt",
    });
  }),

  // Settings
  route("get", "/settings/billing", SA_MG_AC, (ctx) => ctx.db.settings),
  route("put", "/settings/billing", SA, async (ctx) => {
    const body: BillingSettings = await ctx.json(billingBody);
    const before = { ...ctx.db.settings };
    ctx.db.settings = body;
    ctx.audit("UPDATE", "BillingSettings", null, { ...body }, { ...before });
    return ctx.db.settings;
  }),

  route("get", "/settings/reminders", SA_MG_AC, (ctx) => ctx.db.reminders),
  route("put", "/settings/reminders", SA_MG, async (ctx) => {
    const body: ReminderSchedule = await ctx.json(reminderBody);
    const before = { ...ctx.db.reminders };
    ctx.db.reminders = body;
    ctx.audit("UPDATE", "ReminderSchedule", null, { ...body }, { ...before });
    return ctx.db.reminders;
  }),

  // Dashboard
  route("get", "/dashboard/summary", STAFF, (ctx) =>
    dashboardSummary(ctx.db, ctx.today, { from: ctx.query.get("from"), to: ctx.query.get("to") }),
  ),

  // Stored files (agreements, receipts, photos, signatures). PUBLIC because the real
  // backend serves these from signed, time limited URLs that an <img> tag can load.
  route("get", "/files/:id", "PUBLIC", async (ctx) => {
    const file = mustFind(ctx.db.files, ctx.params.id, "File");
    const blob = getBlob(file.id);
    if (blob) return fileResponse(blob, file.name, file.contentType);
    if (file.url.startsWith("data:")) return fetch(file.url);
    return pdfResponse(file.name, ["Placeholder document generated by the mock API."], file.name);
  }),
];
