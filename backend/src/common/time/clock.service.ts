import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { colomboDateOf, type IsoDate, isoDateTime, type IsoDateTime, parseIsoDateTime } from './dates';

/**
 * The only source of "now" for business logic. "Today" is always the Colombo calendar date.
 * Jobs, the seed and tests freeze it to replay any day (handover sections 2.2 and 5).
 */
@Injectable()
export class ClockService {
  private frozen: Date | null = null;

  constructor(config?: ConfigService<Env, true>) {
    const fixed = config?.get('CLOCK_NOW', { infer: true }) ?? null;
    if (fixed) this.freeze(fixed);
  }

  now(): Date {
    return this.frozen ? new Date(this.frozen.getTime()) : new Date();
  }

  /** Today's Colombo calendar date. */
  today(): IsoDate {
    return colomboDateOf(this.now());
  }

  nowIso(): IsoDateTime {
    return isoDateTime(this.now());
  }

  /** Pins the clock to a moment, given as a Date or an ISO timestamp with offset. */
  freeze(at: Date | string): void {
    const value = typeof at === 'string' ? parseIsoDateTime(at) : at;
    if (!value) throw new Error(`Invalid clock value: ${String(at)}`);
    this.frozen = value;
  }

  unfreeze(): void {
    this.frozen = null;
  }

  isFrozen(): boolean {
    return this.frozen !== null;
  }
}
