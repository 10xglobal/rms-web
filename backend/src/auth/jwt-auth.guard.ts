import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY, type RequestWithUser } from '../common/auth/decorators';
import { setContextUser } from '../common/context/request-context';
import { Errors } from '../common/errors/api-error';
import { PrismaService } from '../prisma/prisma.service';
import { toAuthUser } from '../users/user.mapper';
import { TokensService } from './tokens.service';

/**
 * Runs before RolesGuard. Verifies the bearer token and loads the user, rejecting disabled
 * accounts on every request. Public routes skip it entirely, so an expired bearer sent to
 * /auth/refresh never causes a 401 there.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokensService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()])) {
      return true;
    }
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const claims = token ? this.tokens.verifyAccess(token) : null;
    if (!claims) throw Errors.unauthenticated();

    const user = await this.prisma.user.findUnique({ where: { id: claims.sub } });
    if (!user || user.status !== 'ACTIVE') throw Errors.unauthenticated();

    request.user = toAuthUser(user);
    setContextUser(request.user);
    return true;
  }
}
