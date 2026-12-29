import { Controller, Get, Inject, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import type Redis from 'ioredis';
import { Public } from '../common/auth/decorators';
import { ClockService } from '../common/time/clock.service';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { REDIS } from '../redis/redis.module';

type Status = 'up' | 'down' | 'off';

@ApiTags('health')
@SkipThrottle({ api: true })
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly clock: ClockService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Uptime monitors call this every minute. 503 when the database is unreachable. */
  @Public()
  @Get()
  async check(@Res({ passthrough: true }) res: Response) {
    const database = await this.probe(() => this.prisma.$queryRaw`SELECT 1`);
    // Redis only carries the job schedule, so it is off on Vercel (Vercel Cron runs the jobs).
    const redis: Status = !this.config.get('REDIS_ENABLED', { infer: true }) ? 'off' : await this.probe(async () => {
      if (this.redis.status === 'wait' || this.redis.status === 'end') await this.redis.connect();
      return this.redis.ping();
    });
    const ok = database === 'up';
    if (!ok) res.status(503);
    return { status: ok ? 'ok' : 'error', database, redis, time: this.clock.nowIso(), today: this.clock.today() };
  }

  private async probe(fn: () => Promise<unknown>): Promise<Status> {
    try {
      await fn();
      return 'up';
    } catch {
      return 'down';
    }
  }
}
