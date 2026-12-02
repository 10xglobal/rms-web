const TOKEN_KEY = "rms.token";

let memoryToken: string | null = null;

/**
 * The access token lives in memory first, and in browser storage so a reload keeps
 * the session. "Remember me" uses localStorage, otherwise sessionStorage. The long
 * lived refresh token is an HTTP-only cookie managed by the backend, never by this code.
 */
export function getStoredToken(): string | null {
  if (memoryToken) return memoryToken;
  if (typeof window === "undefined") return null;
  try {
    memoryToken =
      window.localStorage.getItem(TOKEN_KEY) ?? window.sessionStorage.getItem(TOKEN_KEY);
  } catch {
    memoryToken = null;
  }
  return memoryToken;
}

export function storeToken(token: string, persist: boolean): void {
  memoryToken = token;
  try {
    window.localStorage.removeItem(TOKEN_KEY);
    window.sessionStorage.removeItem(TOKEN_KEY);
    (persist ? window.localStorage : window.sessionStorage).setItem(TOKEN_KEY, token);
  } catch {
    // Storage can be blocked in private mode. The token stays in memory for this tab.
  }
}

/** Replaces the token after a refresh, keeping the storage the session already uses. */
export function replaceToken(token: string): void {
  const persist = (() => {
    try {
      return window.localStorage.getItem(TOKEN_KEY) !== null;
    } catch {
      return false;
    }
  })();
  storeToken(token, persist);
}

export function clearToken(): void {
  memoryToken = null;
  try {
    window.localStorage.removeItem(TOKEN_KEY);
    window.sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // Nothing to clear.
  }
}
