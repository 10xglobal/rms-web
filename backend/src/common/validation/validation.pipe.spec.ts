import { Type } from 'class-transformer';
import { IsEmail, IsInt, IsString, Min, ValidateNested } from 'class-validator';
import { ApiError } from '../errors/api-error';
import { createValidationPipe } from './validation.pipe';

class ContactDto {
  @IsString({ message: 'Enter a phone number' })
  phone!: string;
}

class AllocationDto {
  @IsInt({ message: 'Whole cents only' })
  @Min(1, { message: 'Enter an amount above zero' })
  amountCents!: number;
}

class BodyDto {
  @IsEmail({}, { message: 'Enter a valid email address' })
  email!: string;

  @ValidateNested()
  @Type(() => ContactDto)
  emergencyContact!: ContactDto;

  @ValidateNested({ each: true })
  @Type(() => AllocationDto)
  allocations!: AllocationDto[];
}

describe('validation pipe', () => {
  const pipe = createValidationPipe();

  it('reports dotted field paths as 422', async () => {
    const promise = pipe.transform(
      { email: 'nope', emergencyContact: { phone: 5 }, allocations: [{ amountCents: 1.5 }] },
      { type: 'body', metatype: BodyDto },
    );
    await expect(promise).rejects.toBeInstanceOf(ApiError);
    const error = (await promise.catch((e: unknown) => e)) as ApiError;
    expect(error.toBody()).toEqual({
      statusCode: 422,
      code: 'VALIDATION_FAILED',
      message: 'Enter a valid email address',
      errors: {
        email: ['Enter a valid email address'],
        'emergencyContact.phone': ['Enter a phone number'],
        'allocations.0.amountCents': ['Whole cents only'],
      },
    });
  });

  it('strips unknown fields', async () => {
    const result = (await pipe.transform(
      { email: 'a@b.lk', emergencyContact: { phone: '0771234567' }, allocations: [], extra: 1 },
      { type: 'body', metatype: BodyDto },
    )) as Record<string, unknown>;
    expect(result.extra).toBeUndefined();
  });
});
