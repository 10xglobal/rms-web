import type { User as UserRow } from '@prisma/client';
import type { User } from '../contract/types';
import type { AuthUser } from '../common/auth/auth-user';
import { isoDateTime, isoDateTimeOrNull } from '../common/time/dates';

/** Database row to contract `User`. Never exposes the password hash or lockout fields. */
export function toUser(row: UserRow): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    status: row.status,
    tenantId: row.tenantId,
    lastLoginAt: isoDateTimeOrNull(row.lastLoginAt),
    createdAt: isoDateTime(row.createdAt),
  };
}

export function toAuthUser(row: UserRow): AuthUser {
  return { id: row.id, name: row.name, email: row.email, role: row.role, tenantId: row.tenantId };
}
