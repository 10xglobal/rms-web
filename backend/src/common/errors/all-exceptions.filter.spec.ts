import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Errors } from './api-error';
import { toErrorBody } from './all-exceptions.filter';

describe('toErrorBody', () => {
  it('passes ApiError bodies through', () => {
    expect(toErrorBody(Errors.field('email', 'Enter a valid email address'))).toEqual({
      statusCode: 422,
      code: 'VALIDATION_FAILED',
      message: 'Enter a valid email address',
      errors: { email: ['Enter a valid email address'] },
    });
    expect(toErrorBody(Errors.notFound('Lease'))).toEqual({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Lease not found',
    });
  });

  it('maps Nest exceptions to contract codes', () => {
    expect(toErrorBody(new NotFoundException('Cannot GET /api/v1/nope'))).toEqual({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Not found',
    });
    expect(toErrorBody(new ForbiddenException()).code).toBe('FORBIDDEN');
    expect(toErrorBody(new BadRequestException('Validation failed (uuid is expected)'))).toMatchObject({
      statusCode: 422,
      code: 'VALIDATION_FAILED',
    });
  });

  it('maps malformed JSON to 422', () => {
    expect(toErrorBody(new BadRequestException('Unexpected end of JSON input')).message).toBe(
      'The request body must be valid JSON',
    );
    expect(toErrorBody({ type: 'entity.parse.failed', status: 400 })).toEqual({
      statusCode: 422,
      code: 'VALIDATION_FAILED',
      message: 'The request body must be valid JSON',
    });
  });

  it('maps Prisma unique and missing record errors', () => {
    const unique = new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' });
    const missing = new Prisma.PrismaClientKnownRequestError('gone', { code: 'P2025', clientVersion: 'x' });
    expect(toErrorBody(unique).statusCode).toBe(409);
    expect(toErrorBody(missing).statusCode).toBe(404);
  });

  it('never leaks internals', () => {
    expect(toErrorBody(new Error('secret stack detail'))).toEqual({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong. Please try again.',
    });
  });
});
