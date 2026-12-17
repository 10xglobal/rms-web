import { Transform } from 'class-transformer';
import { registerDecorator, ValidationOptions } from 'class-validator';
import { isCents } from '../money/money';
import { isIsoDate, isMonth, parseIsoDateTime } from '../time/dates';

/** Old NIC: 9 digits and V or X. New NIC: 12 digits (mirrors the frontend schema). */
export const NIC_PATTERN = /^(\d{9}[VvXx]|\d{12})$/;
/** Passports are 6 to 9 letters and digits. */
export const PASSPORT_PATTERN = /^[A-Za-z0-9]{6,9}$/;
export const PHONE_MESSAGE = 'Enter a valid number, for example +94 77 123 4567';

/** Removes the spaces, dashes and brackets people type into phone numbers. */
export function normalizePhone(value: string): string {
  return value.replace(/[\s\-()]/g, '');
}

/** Local number (0 and 9 digits) or international (+ and 9 to 15 digits). */
export function isValidPhone(value: string): boolean {
  return /^(0\d{9}|\+\d{9,15})$/.test(normalizePhone(value));
}

function simple(name: string, test: (value: unknown) => boolean, defaultMessage: string) {
  return (options?: ValidationOptions): PropertyDecorator =>
    (target: object, propertyName: string | symbol) => {
      registerDecorator({
        name,
        target: target.constructor,
        propertyName: propertyName as string,
        options: { message: defaultMessage, ...options },
        validator: { validate: (value: unknown) => test(value) },
      });
    };
}

/** "YYYY-MM-DD", a real calendar date. */
export const IsIsoDate = simple('isIsoDate', isIsoDate, 'Use the format YYYY-MM-DD');
/** "YYYY-MM". */
export const IsMonth = simple('isMonth', isMonth, 'Use the format YYYY-MM');
/** ISO 8601 timestamp with an offset. */
export const IsIsoDateTime = simple(
  'isIsoDateTime',
  (value) => parseIsoDateTime(value) !== null,
  'Use an ISO 8601 date and time with an offset',
);
/** A whole number of cents (any sign). Combine with Min for positive amounts. */
export const IsCents = simple('isCents', isCents, 'Whole cents only');
export const IsPhone = simple(
  'isPhone',
  (value) => typeof value === 'string' && isValidPhone(value),
  PHONE_MESSAGE,
);

/** Trims strings, leaves other values alone. */
export const Trim = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

/** Query string booleans: the literal strings "true" and "false". Anything else is left as is. */
export const BooleanQuery = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  });

/** Query string integers. Empty strings become undefined. */
export const IntQuery = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) => {
    if (value === undefined || value === null || value === '') return undefined;
    const parsed = Number(value);
    return Number.isNaN(parsed) ? value : parsed;
  });
