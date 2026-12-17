import type { CookieOptions, Request, Response } from 'express';
import type { IssuedRefresh } from './tokens.service';

export const REFRESH_COOKIE = 'rms_refresh';
/** Only the auth endpoints receive the cookie. */
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

function baseOptions(secure: boolean): CookieOptions {
  return { httpOnly: true, secure, sameSite: 'lax', path: REFRESH_COOKIE_PATH };
}

/** Remember me keeps the cookie across browser restarts, otherwise it is a session cookie. */
export function setRefreshCookie(res: Response, refresh: IssuedRefresh, secure: boolean): void {
  res.cookie(REFRESH_COOKIE, refresh.token, {
    ...baseOptions(secure),
    ...(refresh.remember ? { expires: refresh.expiresAt } : {}),
  });
}

export function clearRefreshCookie(res: Response, secure: boolean): void {
  res.clearCookie(REFRESH_COOKIE, baseOptions(secure));
}

export function readRefreshCookie(req: Request): string | undefined {
  const value = (req.cookies as Record<string, unknown> | undefined)?.[REFRESH_COOKIE];
  return typeof value === 'string' && value !== '' ? value : undefined;
}
