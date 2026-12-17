import { ValidationError, ValidationPipe } from '@nestjs/common';
import { ApiError, DEFAULT_MESSAGES, type FieldErrors } from '../errors/api-error';

/** Flattens class-validator errors to dotted paths: `allocations.0.amountCents`, `emergencyContact.phone`. */
export function flattenValidationErrors(errors: ValidationError[], parent = ''): FieldErrors {
  const result: FieldErrors = {};
  for (const error of errors) {
    const path = parent ? `${parent}.${error.property}` : error.property;
    if (error.constraints) {
      result[path] = [...(result[path] ?? []), ...Object.values(error.constraints)];
    }
    if (error.children?.length) {
      Object.assign(result, flattenValidationErrors(error.children, path));
    }
  }
  return result;
}

/**
 * Global pipe: transforms query strings and bodies into DTO instances, strips unknown fields and
 * reports failures as 422 VALIDATION_FAILED with field paths.
 */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: false,
    stopAtFirstError: true,
    validationError: { target: false, value: false },
    exceptionFactory: (errors) => {
      const fieldErrors = flattenValidationErrors(errors);
      const first = Object.values(fieldErrors)[0]?.[0];
      return new ApiError(422, 'VALIDATION_FAILED', first ?? DEFAULT_MESSAGES.VALIDATION_FAILED, fieldErrors);
    },
  });
}
