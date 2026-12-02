import type { ApiErrorBody } from "./types";

/**
 * Every failure from the API layer is an ApiError, whatever its cause: an HTTP error
 * body, a dropped connection or an unreadable response.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** Field level messages keyed by field path, ready for React Hook Form `setError`. */
  readonly fieldErrors: Record<string, string[]>;

  constructor(
    status: number,
    message: string,
    code = "UNKNOWN",
    fieldErrors: Record<string, string[]> = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }

  get isForbidden(): boolean {
    return this.status === 403;
  }

  get isNotFound(): boolean {
    return this.status === 404;
  }

  get isValidation(): boolean {
    return this.status === 400 || this.status === 422;
  }

  get isNetwork(): boolean {
    return this.status === 0;
  }
}

const STATUS_MESSAGES: Record<number, string> = {
  400: "The request was not valid.",
  401: "Your session has expired. Please sign in again.",
  403: "You do not have permission to do that.",
  404: "We could not find what you were looking for.",
  409: "That conflicts with existing data.",
  422: "Some fields need attention.",
  429: "Too many requests. Please wait a moment.",
  500: "Something went wrong on the server.",
};

/** Builds an ApiError from a failed response. Never throws. */
export async function errorFromResponse(response: Response): Promise<ApiError> {
  let body: Partial<ApiErrorBody> | undefined;
  try {
    body = (await response.json()) as Partial<ApiErrorBody>;
  } catch {
    body = undefined;
  }
  const message =
    body?.message ?? STATUS_MESSAGES[response.status] ?? response.statusText ?? "Request failed.";
  return new ApiError(
    response.status,
    message,
    body?.code ?? `HTTP_${response.status}`,
    body?.errors,
  );
}

export function networkError(): ApiError {
  return new ApiError(0, "Could not reach the server. Check your connection.", "NETWORK_ERROR");
}

/** Safe message for toasts and form banners from anything thrown. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}
