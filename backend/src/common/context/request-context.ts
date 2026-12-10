import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type { AuthUser } from '../auth/auth-user';

/** Per request data that services need without threading it through every call (audit rows). */
export interface RequestContext {
  ip: string;
  userAgent: string | null;
  user: AuthUser | null;
}

const storage = new AsyncLocalStorage<RequestContext>();

/** Values used when there is no HTTP request (scheduled jobs, seed, CLI). */
export const SYSTEM_CONTEXT: Readonly<RequestContext> = Object.freeze({
  ip: 'system',
  userAgent: null,
  user: null,
});

export function currentContext(): RequestContext {
  return storage.getStore() ?? SYSTEM_CONTEXT;
}

/** Records the signed in user on the current request. No effect outside a request. */
export function setContextUser(user: AuthUser | null): void {
  const store = storage.getStore();
  if (store) store.user = user;
}

/** Runs `fn` with a given context, for jobs and tests. */
export function runWithContext<T>(context: RequestContext, fn: () => T): T {
  return storage.run(context, fn);
}

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction): void {
    // req.ip honours the "trust proxy" setting, so it is the real client behind a proxy.
    const context: RequestContext = {
      ip: req.ip ?? req.socket.remoteAddress ?? 'unknown',
      userAgent: req.headers['user-agent'] ?? null,
      user: null,
    };
    storage.run(context, () => next());
  }
}
