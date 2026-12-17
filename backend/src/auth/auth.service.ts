import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { User as UserRow } from '@prisma/client';
import type { LoginResponse, RefreshResponse, User } from '../contract/types';
import type { Env } from '../config/env';
import { AuditService } from '../common/audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { ApiError, Errors } from '../common/errors/api-error';
import { MailService } from '../notifications/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { toAuthUser, toUser } from '../users/user.mapper';
import { PasswordService } from './password.service';
import { type IssuedRefresh, TokensService } from './tokens.service';

/** D17: lock the account for 15 minutes after 5 wrong passwords in a row. */
export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MS = 15 * 60 * 1000;

const RESET_INVALID =
  'This reset link has expired or was already used. Request a new one.';
const INVITE_INVALID =
  'This invite link has expired or was already used. Ask an administrator to invite you again.';

export interface LoginResult {
  body: LoginResponse;
  refresh: IssuedRefresh;
}

export interface RefreshResult {
  body: RefreshResponse;
  refresh: IssuedRefresh;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokensService,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async login(email: string, password: string, rememberMe: boolean): Promise<LoginResult> {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    const now = new Date();

    if (user?.lockedUntil && user.lockedUntil > now) throw Errors.tooManyAttempts();

    const valid = await this.passwords.verify(user?.passwordHash ?? null, password);
    if (!user || !valid) {
      if (user) await this.recordFailure(user, now);
      throw Errors.invalidCredentials();
    }
    if (user.status !== 'ACTIVE') throw Errors.accountDisabled();

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: now, failedLoginAttempts: 0, lockedUntil: null },
      });
      await this.audit.record(tx, { action: 'LOGIN', entity: 'User', entityId: user.id, actor: toAuthUser(row) });
      return row;
    });

    const refresh = await this.tokens.issueRefresh(user.id, rememberMe);
    return {
      body: { user: toUser(updated), accessToken: this.tokens.signAccess(updated), expiresIn: this.tokens.accessTtlSeconds },
      refresh,
    };
  }

  private async recordFailure(user: UserRow, now: Date): Promise<void> {
    const attempts = user.failedLoginAttempts + 1;
    const lock = attempts >= MAX_FAILED_LOGINS;
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: lock ? 0 : attempts,
        lockedUntil: lock ? new Date(now.getTime() + LOCKOUT_MS) : user.lockedUntil,
      },
    });
  }

  /** Reads only the refresh cookie. The expired bearer the client also sends is ignored. */
  async refresh(cookieToken: string | undefined): Promise<RefreshResult> {
    if (!cookieToken) throw Errors.unauthenticated();
    const outcome = await this.tokens.rotateRefresh(cookieToken);
    if (!outcome.ok) throw Errors.unauthenticated();
    const user = await this.prisma.user.findUnique({ where: { id: outcome.userId } });
    if (!user || user.status !== 'ACTIVE') {
      await this.tokens.revokeAllForUser(outcome.userId);
      throw Errors.unauthenticated();
    }
    return {
      body: { accessToken: this.tokens.signAccess(user), expiresIn: this.tokens.accessTtlSeconds },
      refresh: outcome.next,
    };
  }

  async logout(user: AuthUser, cookieToken: string | undefined): Promise<void> {
    if (cookieToken) await this.tokens.revokeByToken(cookieToken);
    await this.audit.record(this.prisma, { action: 'LOGOUT', entity: 'User', entityId: user.id });
  }

  async me(user: AuthUser): Promise<User> {
    const row = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!row) throw Errors.unauthenticated();
    return toUser(row);
  }

  /** Always succeeds, whether or not the email exists. */
  async forgotPassword(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user || user.status !== 'ACTIVE') return;
    const token = await this.tokens.createAuthToken(user.id, 'RESET');
    await this.mail.send(
      user.email,
      'Reset your RMS password',
      `Hello ${user.name},\n\nUse this link within 1 hour to choose a new password:\n` +
        `${this.frontendUrl('/reset-password', token)}\n\nIf you did not ask for this, you can ignore this email.`,
    );
  }

  async resetPassword(token: string, password: string): Promise<void> {
    const userId = await this.tokens.consumeAuthToken(token, 'RESET');
    if (!userId) throw new ApiError(410, 'TOKEN_INVALID', RESET_INVALID);
    await this.setPasswordFor(userId, password, 'reset');
    // Every existing session ends after a reset.
    await this.tokens.revokeAllForUser(userId);
  }

  async setPassword(token: string, password: string): Promise<void> {
    const userId = await this.tokens.consumeAuthToken(token, 'INVITE');
    if (!userId) throw new ApiError(410, 'TOKEN_INVALID', INVITE_INVALID);
    await this.setPasswordFor(userId, password, 'invite');
  }

  async changePassword(user: AuthUser, currentPassword: string, newPassword: string): Promise<void> {
    const row = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!row) throw Errors.unauthenticated();
    if (!(await this.passwords.verify(row.passwordHash, currentPassword))) {
      throw Errors.invalid('Current password is incorrect', { currentPassword: ['Incorrect password'] });
    }
    await this.setPasswordFor(user.id, newPassword, 'change');
  }

  /** Emails an invite link so a new user can choose a password (D7). */
  async sendInvite(user: Pick<UserRow, 'id' | 'name' | 'email'>): Promise<void> {
    const token = await this.tokens.createAuthToken(user.id, 'INVITE');
    await this.mail.send(
      user.email,
      'You have been invited to RMS',
      `Hello ${user.name},\n\nAn account has been created for you. Use this link within 7 days to set your password:\n` +
        `${this.frontendUrl('/set-password', token)}`,
    );
  }

  private async setPasswordFor(userId: string, password: string, reason: 'reset' | 'invite' | 'change'): Promise<void> {
    const passwordHash = await this.passwords.hash(password);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash, failedLoginAttempts: 0, lockedUntil: null },
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'User',
        entityId: userId,
        after: { passwordChanged: true, reason },
      });
    });
  }

  private frontendUrl(path: string, token: string): string {
    const origin = this.config.get('FRONTEND_ORIGIN', { infer: true })[0] ?? 'http://localhost:3000';
    return `${origin}${path}?token=${encodeURIComponent(token)}`;
  }
}
