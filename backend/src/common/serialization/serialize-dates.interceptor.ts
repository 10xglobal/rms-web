import { CallHandler, ExecutionContext, Injectable, NestInterceptor, StreamableFile } from '@nestjs/common';
import { map, type Observable } from 'rxjs';
import { isoDateTime } from '../time/dates';

/**
 * Safety net: any Date that reaches a response is serialised with the Colombo offset instead of
 * UTC "Z". Mappers still convert calendar dates (@db.Date) to "YYYY-MM-DD" themselves, because a
 * Date cannot tell whether it is a calendar date or a moment.
 */
export function serializeDates(value: unknown): unknown {
  if (value instanceof Date) return isoDateTime(value);
  if (Array.isArray(value)) return value.map(serializeDates);
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value)) out[key] = serializeDates(inner);
    return out;
  }
  return value;
}

@Injectable()
export class SerializeDatesInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next
      .handle()
      .pipe(map((data: unknown) => (data instanceof StreamableFile || Buffer.isBuffer(data) ? data : serializeDates(data))));
  }
}
