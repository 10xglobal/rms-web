import { ApiError, errorFromResponse, networkError } from "./errors";
import { buildQueryString } from "./query";
import { clearToken, getStoredToken, replaceToken } from "./token";
import type { RefreshResponse } from "./types";

/** True when MSW answers requests in the browser. Defaults to true until the backend exists. */
export const USE_MOCKS = process.env.NEXT_PUBLIC_USE_MOCKS !== "false";

/** Origin of the backend. Empty in mock mode so requests stay same origin for MSW. */
export const API_ORIGIN = USE_MOCKS
  ? ""
  : (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/$/, "");

export const API_PREFIX = "/api/v1";

interface RequestOptions {
  query?: object;
  body?: unknown;
  /** Skip the Authorization header and the refresh-and-retry logic (login, refresh). */
  anonymous?: boolean;
  signal?: AbortSignal;
}

type UnauthorizedHandler = () => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;

/** The auth provider registers here so an expired session signs the user out everywhere. */
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

let refreshing: Promise<boolean> | null = null;

/** One refresh at a time. Concurrent 401s share the same attempt. */
function refreshAccessToken(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const response = await fetch(`${API_ORIGIN}${API_PREFIX}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json", Authorization: `Bearer ${getStoredToken() ?? ""}` },
      });
      if (!response.ok) return false;
      const data = (await response.json()) as RefreshResponse;
      replaceToken(data.accessToken);
      return true;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

function buildHeaders(options: RequestOptions, isForm: boolean): Headers {
  const headers = new Headers({ Accept: "application/json" });
  if (options.body !== undefined && !isForm) headers.set("Content-Type", "application/json");
  const token = options.anonymous ? null : getStoredToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return headers;
}

/** Sends the request, refreshing the token once on a 401. Returns the raw Response when ok. */
async function send(
  method: string,
  path: string,
  options: RequestOptions,
  retried = false,
): Promise<Response> {
  const isForm = typeof FormData !== "undefined" && options.body instanceof FormData;
  const url = `${API_ORIGIN}${API_PREFIX}${path}${buildQueryString(options.query)}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      credentials: "include",
      headers: buildHeaders(options, isForm),
      body:
        options.body === undefined
          ? undefined
          : isForm
            ? (options.body as FormData)
            : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw networkError();
  }

  if (response.status === 401 && !options.anonymous) {
    if (!retried && (await refreshAccessToken())) return send(method, path, options, true);
    clearToken();
    unauthorizedHandler?.();
  }
  if (!response.ok) throw await errorFromResponse(response);
  return response;
}

async function request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
  const response = await send(method, path, options);
  if (response.status === 204) return undefined as T;
  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError(response.status, "The server sent an unreadable response.", "BAD_RESPONSE");
  }
}

export interface DownloadedFile {
  blob: Blob;
  filename: string;
}

async function download(path: string, query?: object): Promise<DownloadedFile> {
  const response = await send("GET", path, { query });
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  return { blob: await response.blob(), filename: match?.[1] ?? "download" };
}

/** Typed REST helpers. Paths are relative to /api/v1. */
export const client = {
  get: <T>(path: string, query?: object, signal?: AbortSignal) =>
    request<T>("GET", path, { query, signal }),
  post: <T>(path: string, body?: unknown, options?: { anonymous?: boolean }) =>
    request<T>("POST", path, { body, anonymous: options?.anonymous }),
  put: <T>(path: string, body?: unknown) => request<T>("PUT", path, { body }),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, { body }),
  delete: <T = void>(path: string) => request<T>("DELETE", path),
  /** Multipart upload. Pass a FormData with the file under the field name `file`. */
  upload: <T>(path: string, form: FormData) => request<T>("POST", path, { body: form }),
  download,
};

/** Saves a downloaded file through the browser. */
export function saveFile({ blob, filename }: DownloadedFile): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
