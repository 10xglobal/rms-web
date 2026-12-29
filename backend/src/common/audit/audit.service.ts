import { Injectable } from '@nestjs/common';
import { AuditAction, Prisma } from '@prisma/client';
import type { Db } from '../../prisma/prisma.service';
import type { AuthUser } from '../auth/auth-user';
import { currentContext } from '../context/request-context';

const SECRET_KEY = /password|token|secret|hash/i;

/** JSON safe copy without secrets. Decimals become strings, Dates ISO strings. */
export function sanitizeForAudit(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  const json = JSON.stringify(value, (key, v: unknown) =>
    key && SECRET_KEY.test(key) ? undefined : typeof v === 'bigint' ? v.toString() : v,
  );
  return json === undefined ? undefined : (JSON.parse(json) as Prisma.InputJsonValue);
}

export interface AuditEntry {
  action: AuditAction;
  entity: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  /** Defaults to the request user. Pass null for job generated changes. */
  actor?: AuthUser | null;
}

/**
 * Append only audit log (handover 2.9). Call it with the transaction client of the change so the
 * row commits or rolls back with it.
 */
@Injectable()
export class AuditService {
  async record(db: Db, entry: AuditEntry): Promise<void> {
    const context = currentContext();
    const actor = entry.actor === undefined ? context.user : entry.actor;
    await db.auditLog.create({
      data: {
        userId: actor?.id ?? null,
        userName: actor?.name ?? null,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        before: sanitizeForAudit(entry.before),
        after: sanitizeForAudit(entry.after),
        ip: context.ip,
        userAgent: context.userAgent,
      },
    });
  }
}
