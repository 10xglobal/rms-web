import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { ApiError, type ApiErrorBody, DEFAULT_MESSAGES, type ErrorCode, type FieldErrors } from './api-error';

const STATUS_CODES: Record<number, ErrorCode> = {
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  410: 'TOKEN_INVALID',
  422: 'VALIDATION_FAILED',
  429: 'TOO_MANY_ATTEMPTS',
};

interface BodyParserError {
  type: string;
  status?: number;
}

function isBodyParserError(value: unknown): value is BodyParserError {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { type?: unknown }).type === 'string' &&
    (value as { type: string }).type.startsWith('entity.')
  );
}

function messageOf(response: string | object, fallback: string): string {
  if (typeof response === 'string') return response;
  const message = (response as { message?: unknown }).message;
  if (typeof message === 'string') return message;
  if (Array.isArray(message) && typeof message[0] === 'string') return message[0];
  return fallback;
}

/** Turns any thrown value into the contract error body (handover section 2.7). */
export function toErrorBody(exception: unknown, logger?: Logger): ApiErrorBody {
  if (exception instanceof ApiError) return exception.toBody();

  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const response = exception.getResponse();
    // Nest's own 400s (pipes) and 413 become validation failures, like every other bad input.
    if (status === 400 || status === 413) {
      const errors = (response as { errors?: FieldErrors }).errors;
      // Multer reports an oversized upload as 413 "File too large" (limit set in files/upload.ts).
      if (status === 413 && /file too large/i.test(messageOf(response, ''))) {
        return {
          statusCode: 422,
          code: 'VALIDATION_FAILED',
          message: 'The file is larger than 10 MB',
          errors: { file: ['Maximum size is 10 MB'] },
        };
      }
      // Nest rethrows body parser failures as a plain 400 carrying the JSON.parse message.
      if (status === 400 && !errors && /\bJSON\b/.test(messageOf(response, ''))) {
        return { statusCode: 422, code: 'VALIDATION_FAILED', message: 'The request body must be valid JSON' };
      }
      return {
        statusCode: 422,
        code: 'VALIDATION_FAILED',
        message: status === 413 ? 'The request is too large.' : messageOf(response, DEFAULT_MESSAGES.VALIDATION_FAILED),
        ...(errors ? { errors } : {}),
      };
    }
    const code = STATUS_CODES[status];
    if (code) {
      const message =
        status === 404 ? 'Not found' : status === 429 ? DEFAULT_MESSAGES.TOO_MANY_ATTEMPTS : messageOf(response, DEFAULT_MESSAGES[code]);
      return { statusCode: status, code, message };
    }
    if (status < 500) {
      return { statusCode: status, code: 'VALIDATION_FAILED', message: messageOf(response, DEFAULT_MESSAGES.VALIDATION_FAILED) };
    }
  }

  if (isBodyParserError(exception)) {
    const tooLarge = exception.type === 'entity.too.large';
    return {
      statusCode: 422,
      code: 'VALIDATION_FAILED',
      message: tooLarge ? 'The request is too large.' : 'The request body must be valid JSON',
    };
  }

  if (exception instanceof Prisma.PrismaClientKnownRequestError) {
    if (exception.code === 'P2002') {
      return { statusCode: 409, code: 'CONFLICT', message: 'A record with these details already exists.' };
    }
    if (exception.code === 'P2025') {
      return { statusCode: 404, code: 'NOT_FOUND', message: 'Not found' };
    }
    if (exception.code === 'P2003') {
      return { statusCode: 422, code: 'VALIDATION_FAILED', message: 'A referenced record does not exist.' };
    }
    if (exception.code === 'P2010' && (exception.meta as { code?: string } | undefined)?.code === '23505') {
      return { statusCode: 409, code: 'CONFLICT', message: 'A record with these details already exists.' };
    }
  }

  logger?.error(exception instanceof Error ? exception.stack ?? exception.message : String(exception));
  return { statusCode: 500, code: 'INTERNAL_ERROR', message: DEFAULT_MESSAGES.INTERNAL_ERROR };
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const body = toErrorBody(exception, this.logger);
    if (response.headersSent) return;
    response.status(body.statusCode).json(body);
  }
}
