import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { isAuthRateLimited } from '../common/auth/decorators';
import type { Env } from '../config/env';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { PasswordService } from './password.service';
import { TokensService } from './tokens.service';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.get('JWT_ACCESS_SECRET', { infer: true }),
        signOptions: { algorithm: 'HS256' },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
    // Per IP limits: a strict one on the public auth endpoints marked @AuthRateLimit() (login,
    // forgot, reset, set password) and a generous one on everything else. 429 TOO_MANY_ATTEMPTS.
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        // The API limit counts every route together, the auth limit counts each route on its own.
        generateKey: (ctx, tracker, name) =>
          name === 'api'
            ? `api:${tracker}`
            : `${name}:${ctx.getClass().name}.${ctx.getHandler().name}:${tracker}`,
        throttlers: [
          {
            name: 'auth',
            ttl: 60_000,
            limit: config.get('AUTH_RATE_LIMIT_PER_MINUTE', { infer: true }),
            skipIf: (ctx) => !isAuthRateLimited(ctx),
          },
          {
            name: 'api',
            ttl: 60_000,
            limit: config.get('API_RATE_LIMIT_PER_MINUTE', { infer: true }),
            skipIf: (ctx) => isAuthRateLimited(ctx),
          },
        ],
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, TokensService, PasswordService, JwtAuthGuard],
  exports: [AuthService, TokensService, PasswordService, JwtAuthGuard],
})
export class AuthModule {}
