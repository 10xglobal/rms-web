import type { CookieOptions, Request, Response } from 'express';
import type { IssuedRefresh } from './tokens.service';

export const REFRESH_COOKIE = 'rms_refresh';
/** Only the auth endpoints receive the cookie. */
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

/**
 * `lax` when the app and the API share a site (localhost, or app.example.lk and api.example.lk).
 * `none` lets a frontend on another site (two *.vercel.app projects) send it, which needs HTTPS.
 */
export interface CookiePolicy {
  secure: boolean;
  sameSite: 'lax' | 'none';
}

function baseOptions({ secure, sameSite }: CookiePolicy): CookieOptions {
  return { httpOnly: true, secure: secure || sameSite === 'none', sameSite, path: REFRESH_COOKIE_PATH };
}

/** Remember me keeps the cookie across browser restarts, otherwise it is a session cookie. */
export function setRefreshCookie(res: Response, refresh: IssuedRefresh, policy: CookiePolicy): void {
  res.cookie(REFRESH_COOKIE, refresh.token, {
    ...baseOptions(policy),
    ...(refresh.remember ? { expires: refresh.expiresAt } : {}),
  });
}

export function clearRefreshCookie(res: Response, policy: CookiePolicy): void {
  res.clearCookie(REFRESH_COOKIE, baseOptions(policy));
}

export function readRefreshCookie(req: Request): string | undefined {
  const value = (req.cookies as Record<string, unknown> | undefined)?.[REFRESH_COOKIE];
  return typeof value === 'string' && value !== '' ? value : undefined;
}
