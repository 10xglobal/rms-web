import { HttpException } from '@nestjs/common';

/** Stable machine readable codes (handover section 2.7). */
export type ErrorCode =
  | 'UNAUTHENTICATED'
  | 'INVALID_CREDENTIALS'
  | 'FORBIDDEN'
  | 'ACCOUNT_DISABLED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'TOKEN_INVALID'
  | 'VALIDATION_FAILED'
  | 'TOO_MANY_ATTEMPTS'
  | 'INTERNAL_ERROR';

export type FieldErrors = Record<string, string[]>;

/** The body of every non 2xx response (contract `ApiErrorBody`). */
export interface ApiErrorBody {
  statusCode: number;
  code: ErrorCode;
  message: string;
  errors?: FieldErrors;
}

/** An error that already knows its response body. Throw these from services. */
export class ApiError extends HttpException {
  constructor(
    status: number,
    readonly code: ErrorCode,
    message: string,
    readonly fieldErrors?: FieldErrors,
  ) {
    super({ statusCode: status, code, message, ...(fieldErrors ? { errors: fieldErrors } : {}) }, status);
  }

  toBody(): ApiErrorBody {
    return {
      statusCode: this.getStatus(),
      code: this.code,
      message: this.message,
      ...(this.fieldErrors ? { errors: this.fieldErrors } : {}),
    };
  }
}

export const DEFAULT_MESSAGES: Record<ErrorCode, string> = {
  UNAUTHENTICATED: 'Your session has expired. Please sign in again.',
  INVALID_CREDENTIALS: 'Incorrect email or password.',
  FORBIDDEN: 'You do not have permission to do that.',
  ACCOUNT_DISABLED: 'This account has been disabled. Contact an administrator.',
  NOT_FOUND: 'Not found',
  CONFLICT: 'This action is not allowed in the current state.',
  TOKEN_INVALID: 'This link has expired or has already been used.',
  VALIDATION_FAILED: 'Please check the highlighted fields.',
  TOO_MANY_ATTEMPTS: 'Too many attempts. Please wait a few minutes and try again.',
  INTERNAL_ERROR: 'Something went wrong. Please try again.',
};

export const Errors = {
  unauthenticated: (message = DEFAULT_MESSAGES.UNAUTHENTICATED) =>
    new ApiError(401, 'UNAUTHENTICATED', message),
  invalidCredentials: () =>
    new ApiError(401, 'INVALID_CREDENTIALS', DEFAULT_MESSAGES.INVALID_CREDENTIALS),
  forbidden: (message = DEFAULT_MESSAGES.FORBIDDEN) => new ApiError(403, 'FORBIDDEN', message),
  accountDisabled: () => new ApiError(403, 'ACCOUNT_DISABLED', DEFAULT_MESSAGES.ACCOUNT_DISABLED),
  /** `what` reads like the mock: "Lease not found". */
  notFound: (what?: string) => new ApiError(404, 'NOT_FOUND', what ? `${what} not found` : 'Not found'),
  conflict: (message: string) => new ApiError(409, 'CONFLICT', message),
  tokenInvalid: () => new ApiError(410, 'TOKEN_INVALID', DEFAULT_MESSAGES.TOKEN_INVALID),
  invalid: (message: string, errors?: FieldErrors) =>
    new ApiError(422, 'VALIDATION_FAILED', message, errors),
  /** A single field error, the message doubles as the toast text. */
  field: (field: string, message: string) =>
    new ApiError(422, 'VALIDATION_FAILED', message, { [field]: [message] }),
  tooManyAttempts: () => new ApiError(429, 'TOO_MANY_ATTEMPTS', DEFAULT_MESSAGES.TOO_MANY_ATTEMPTS),
};
