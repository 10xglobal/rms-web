import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role } from '@prisma/client';
import type { Request } from 'express';
import { Errors } from '../errors/api-error';
import type { AuthUser } from './auth-user';

export const IS_PUBLIC_KEY = 'rms:isPublic';
export const ROLES_KEY = 'rms:roles';
export const AUTH_RATE_LIMIT_KEY = 'rms:authRateLimit';

/** No token needed (login, refresh, password reset, signed file URLs, health). */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * Roles allowed on the endpoint (handover section 3). Without this decorator any signed in user
 * may call it ("ANY"). Other roles get 403 FORBIDDEN before the handler runs.
 */
export const Roles = (...roles: Role[]): MethodDecorator & ClassDecorator => SetMetadata(ROLES_KEY, roles);

/** Puts the route under the strict per IP auth limit instead of the general API limit. */
export const AuthRateLimit = (): MethodDecorator => SetMetadata(AUTH_RATE_LIMIT_KEY, true);

export function isAuthRateLimited(ctx: ExecutionContext): boolean {
  return Reflect.getMetadata(AUTH_RATE_LIMIT_KEY, ctx.getHandler()) === true;
}

export type RequestWithUser = Request & { user?: AuthUser };

/** The signed in caller. Throws 401 when used on a route without one. */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  const request = ctx.switchToHttp().getRequest<RequestWithUser>();
  if (!request.user) throw Errors.unauthenticated();
  return request.user;
});
