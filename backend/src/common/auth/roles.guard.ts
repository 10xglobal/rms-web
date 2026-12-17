import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '@prisma/client';
import { Errors } from '../errors/api-error';
import { IS_PUBLIC_KEY, ROLES_KEY, type RequestWithUser } from './decorators';

/**
 * Runs after authentication. Public routes pass, everything else needs a user, and routes with
 * @Roles need one of the listed roles (403 otherwise).
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    const user = context.switchToHttp().getRequest<RequestWithUser>().user;
    if (!user) throw Errors.unauthenticated();

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, targets);
    if (roles && roles.length > 0 && !roles.includes(user.role)) throw Errors.forbidden();
    return true;
  }
}
