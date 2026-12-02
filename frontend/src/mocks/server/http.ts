import { http, HttpResponse, delay, type HttpHandler } from "msw";
import { z, type ZodType } from "zod";
import type { Id, IsoDate, IsoDateTime, ListQuery, Paginated, Role, User } from "@/lib/api/types";
import { ROLES } from "@/lib/api/types";
import { refresh } from "../domain/analytics";
import { addAudit, type Db } from "../domain/db";
import { DomainError, accruePenalties, invalid } from "../domain/engine";
import { getDb } from "../seed";
import { nowColombo, todayColombo } from "../util/dates";
import { buildPdf } from "./pdf";

export const API_BASE = "*/api/v1";
export const TOKEN_PREFIX = "mock.";

type Method = "get" | "post" | "put" | "patch" | "delete";

/** PUBLIC needs no token, ANY needs a signed in user, otherwise the listed roles only. */
export type Access = "PUBLIC" | "ANY" | readonly Role[];

export interface RouteInfo {
  method: Method;
  path: string;
  access: Access;
}

/** Every registered endpoint, used by the contract test to keep docs/api-contract.md honest. */
export const ROUTES: RouteInfo[] = [];

export interface Ctx {
  db: Db;
  user: User | null;
  params: Record<string, string>;
  query: URLSearchParams;
  request: Request;
  today: IsoDate;
  now: IsoDateTime;
  json<T>(schema: ZodType<T>): Promise<T>;
  form(): Promise<FormData>;
  /** Writes an audit record for the signed in user. */
  audit(
    action: Parameters<typeof addAudit>[1]["action"],
    entity: string,
    entityId: Id | null,
    after?: Record<string, unknown> | null,
    before?: Record<string, unknown> | null,
  ): void;
}

type Handler = (ctx: Ctx) => unknown | Promise<unknown>;

export const created = (body: unknown) => HttpResponse.json(body as object, { status: 201 });
export const noContent = () => new HttpResponse(null, { status: 204 });

export function pdfResponse(title: string, lines: string[], filename: string): Response {
  return new HttpResponse(buildPdf(title, lines) as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}

export function fileResponse(blob: Blob, filename: string, contentType: string): Response {
  return new HttpResponse(blob, {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `inline; filename="${filename}"`,
    },
  });
}

export function errorResponse(
  status: number,
  code: string,
  message: string,
  errors?: Record<string, string[]>,
) {
  return HttpResponse.json({ statusCode: status, code, message, errors }, { status });
}

export function userFromRequest(request: Request, db: Db): User | null {
  const header = request.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token.startsWith(TOKEN_PREFIX)) return null;
  const user = db.users.find((u) => u.id === token.slice(TOKEN_PREFIX.length));
  return user && user.status === "ACTIVE" ? user : null;
}

function describeIssues(error: z.ZodError): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "body";
    (errors[key] ??= []).push(issue.message);
  }
  return errors;
}

/**
 * Registers one endpoint. Enforces authentication and roles, refreshes derived data,
 * validates bodies with zod and turns domain errors into the documented error shape.
 */
export function route(method: Method, path: string, access: Access, handler: Handler): HttpHandler {
  ROUTES.push({ method, path, access });
  return http[method](`${API_BASE}${path}`, async ({ request, params }) => {
    await delay(120);
    const db = getDb();
    const today = todayColombo();
    try {
      const user = userFromRequest(request, db);
      if (access !== "PUBLIC") {
        if (!user)
          return errorResponse(
            401,
            "UNAUTHENTICATED",
            "Your session has expired. Please sign in again.",
          );
        if (access !== "ANY" && !access.includes(user.role)) {
          return errorResponse(403, "FORBIDDEN", "You do not have permission to do that.");
        }
      }
      // Stands in for the nightly worker: idempotent, so it only adds today's penalties once.
      accruePenalties(db, today);
      refresh(db, today);
      const ctx: Ctx = {
        db,
        user,
        params: params as Record<string, string>,
        query: new URL(request.url).searchParams,
        request,
        today,
        now: nowColombo(),
        async json<T>(schema: ZodType<T>) {
          let raw: unknown;
          try {
            raw = await request.json();
          } catch {
            throw invalid("The request body must be valid JSON");
          }
          const result = schema.safeParse(raw);
          if (!result.success)
            throw invalid("Some fields need attention", describeIssues(result.error));
          return result.data;
        },
        form: () => request.formData(),
        audit(action, entity, entityId, after, before) {
          addAudit(db, {
            user: user ? { id: user.id, name: user.name } : null,
            action,
            entity,
            entityId,
            after,
            before,
            at: nowColombo(),
          });
        },
      };
      const result = await handler(ctx);
      if (result instanceof Response) return result;
      if (result === undefined) return noContent();
      return HttpResponse.json(result as object);
    } catch (error) {
      if (error instanceof DomainError)
        return errorResponse(error.status, error.code, error.message, error.errors);
      console.error("[mock api]", error);
      return errorResponse(500, "INTERNAL_ERROR", "The mock server hit an unexpected error.");
    }
  });
}

// ---------------------------------------------------------------------------
// Query helpers
// ---------------------------------------------------------------------------

export const roleSchema = z.enum(ROLES);

/** Reads list paging, search and sort from the query string. */
export function listQuery(
  ctx: Ctx,
): Required<Pick<ListQuery, "page" | "pageSize">> & { search: string; sort: string } {
  const page = Math.max(1, Number(ctx.query.get("page")) || 1);
  const pageSize = Math.min(500, Math.max(1, Number(ctx.query.get("pageSize")) || 20));
  return {
    page,
    pageSize,
    search: (ctx.query.get("search") ?? "").trim().toLowerCase(),
    sort: ctx.query.get("sort") ?? "",
  };
}

export function matchesSearch(
  search: string,
  values: (string | number | null | undefined)[],
): boolean {
  return (
    !search ||
    values.some((v) =>
      String(v ?? "")
        .toLowerCase()
        .includes(search),
    )
  );
}

/** Sorts by a field name, "-field" for descending, falling back to `defaultSort`. */
export function sortItems<T extends object>(items: T[], sort: string, defaultSort: string): T[] {
  const spec = sort || defaultSort;
  if (!spec) return items;
  const desc = spec.startsWith("-");
  const key = (desc ? spec.slice(1) : spec) as keyof T;
  return [...items].sort((a, b) => {
    const x = a[key] as unknown;
    const y = b[key] as unknown;
    const result =
      typeof x === "number" && typeof y === "number"
        ? x - y
        : String(x ?? "").localeCompare(String(y ?? ""));
    return desc ? -result : result;
  });
}

/** Search, sort and paginate in one step. */
export function respondList<T extends object>(
  ctx: Ctx,
  items: T[],
  options: {
    search?: (item: T) => (string | number | null | undefined)[];
    defaultSort?: string;
  } = {},
): Paginated<T> {
  const { page, pageSize, search, sort } = listQuery(ctx);
  const filtered = options.search
    ? items.filter((item) => matchesSearch(search, options.search?.(item) ?? []))
    : items;
  const sorted = sortItems(filtered, sort, options.defaultSort ?? "");
  const start = (page - 1) * pageSize;
  return {
    items: sorted.slice(start, start + pageSize),
    total: sorted.length,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(sorted.length / pageSize)),
  };
}

export function inRange(date: string, from: string | null, to: string | null): boolean {
  return (!from || date.slice(0, 10) >= from) && (!to || date.slice(0, 10) <= to);
}

/** Ids of leases a TENANT user owns. Staff are not scoped. */
export function scopedLeaseIds(ctx: Ctx): Set<Id> | null {
  if (ctx.user?.role !== "TENANT") return null;
  return new Set(ctx.db.leases.filter((l) => l.tenantId === ctx.user?.tenantId).map((l) => l.id));
}

export function forbidden(): DomainError {
  return new DomainError(403, "FORBIDDEN", "You do not have permission to do that.");
}

/** Throws 403 when a tenant tries to touch a lease that is not theirs. */
export function assertLeaseAccess(ctx: Ctx, leaseId: Id): void {
  const own = scopedLeaseIds(ctx);
  if (own && !own.has(leaseId)) throw forbidden();
}

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD");
export const cents = z.number().int("Whole cents only").nonnegative("Must not be negative");
export const bps = z.number().int().min(0).max(10_000);
export const idString = z.string().min(1);
