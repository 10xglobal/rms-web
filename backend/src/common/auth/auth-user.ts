import type { Role } from '@prisma/client';

/** The signed in caller, attached to the request by the auth guard. */
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  /** Set for TENANT logins: the tenant profile they act as. */
  tenantId: string | null;
}

export const STAFF_ROLES: readonly Role[] = ['SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'MAINTENANCE'];

export function isTenant(user: AuthUser): boolean {
  return user.role === 'TENANT';
}
