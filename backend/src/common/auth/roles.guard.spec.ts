import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiError } from '../errors/api-error';
import type { AuthUser } from './auth-user';
import { IS_PUBLIC_KEY, ROLES_KEY } from './decorators';
import { RolesGuard } from './roles.guard';

function contextFor(user: AuthUser | undefined, meta: Record<string, unknown>): ExecutionContext {
  const handler = () => undefined;
  Reflect.defineMetadata(IS_PUBLIC_KEY, meta[IS_PUBLIC_KEY], handler);
  Reflect.defineMetadata(ROLES_KEY, meta[ROLES_KEY], handler);
  return {
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

const tenant: AuthUser = { id: 'u1', name: 'T', email: 't@x.lk', role: 'TENANT', tenantId: 't1' };

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());

  it('lets public routes through without a user', () => {
    expect(guard.canActivate(contextFor(undefined, { [IS_PUBLIC_KEY]: true }))).toBe(true);
  });

  it('returns 401 without a user', () => {
    expect(() => guard.canActivate(contextFor(undefined, {}))).toThrow(ApiError);
    try {
      guard.canActivate(contextFor(undefined, {}));
    } catch (error) {
      expect((error as ApiError).getStatus()).toBe(401);
    }
  });

  it('returns 403 for a role not listed', () => {
    try {
      guard.canActivate(contextFor(tenant, { [ROLES_KEY]: ['SUPER_ADMIN', 'ACCOUNTANT'] }));
      throw new Error('expected 403');
    } catch (error) {
      expect((error as ApiError).getStatus()).toBe(403);
    }
  });

  it('allows any signed in user when no roles are listed', () => {
    expect(guard.canActivate(contextFor(tenant, {}))).toBe(true);
  });
});
