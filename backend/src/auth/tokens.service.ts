import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { AuthTokenKind, Role, User } from '@prisma/client';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

export interface AccessClaims {
  sub: string;
  role: Role;
  tenantId: string | null;
}

export interface IssuedRefresh {
  token: string;
  expiresAt: Date;
  remember: boolean;
}

/** Result of a refresh attempt. `reused` means a rotated token came back: the family is revoked. */
export type RefreshOutcome =
  | { ok: true; userId: string; next: IssuedRefresh }
  | { ok: false; reused: boolean };

const AUTH_TOKEN_TTL_MS: Record<AuthTokenKind, number> = {
  RESET: 60 * 60 * 1000,
  INVITE: 7 * 24 * 60 * 60 * 1000,
};

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Access tokens (JWT, 15 minutes), refresh tokens (opaque, hashed at rest, rotated on every use
 * with reuse detection per family) and single use reset and invite tokens (handover 2.4).
 */
@Injectable()
export class TokensService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  get accessTtlSeconds(): number {
    return this.config.get('JWT_ACCESS_TTL_SECONDS', { infer: true });
  }

  signAccess(user: Pick<User, 'id' | 'role' | 'tenantId'>): string {
    const claims: AccessClaims = { sub: user.id, role: user.role, tenantId: user.tenantId };
    // Real time, not the business clock: token expiry must not follow a frozen dev clock.
    return this.jwt.sign(claims, { expiresIn: this.accessTtlSeconds });
  }

  verifyAccess(token: string): AccessClaims | null {
    try {
      return this.jwt.verify<AccessClaims>(token);
    } catch {
      return null;
    }
  }

  private refreshLifetimeMs(remember: boolean): number {
    const days = remember
      ? this.config.get('REFRESH_TTL_REMEMBER_DAYS', { infer: true })
      : this.config.get('REFRESH_TTL_DAYS', { infer: true });
    return days * 24 * 60 * 60 * 1000;
  }

  async issueRefresh(userId: string, remember: boolean, familyId: string = randomUUID()): Promise<IssuedRefresh> {
    const token = randomToken();
    const expiresAt = new Date(Date.now() + this.refreshLifetimeMs(remember));
    await this.prisma.refreshToken.create({
      data: { userId, familyId, tokenHash: hashToken(token), remember, expiresAt },
    });
    return { token, expiresAt, remember };
  }

  /** Rotates a refresh token. A revoked token presented again revokes its whole family. */
  async rotateRefresh(token: string): Promise<RefreshOutcome> {
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!row) return { ok: false, reused: false };
    if (row.revokedAt) {
      await this.revokeFamily(row.familyId);
      return { ok: false, reused: true };
    }
    if (row.expiresAt <= new Date()) return { ok: false, reused: false };

    // Only one concurrent refresh may win: revoke with a guard on revokedAt.
    const claimed = await this.prisma.refreshToken.updateMany({
      where: { id: row.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (claimed.count === 0) {
      await this.revokeFamily(row.familyId);
      return { ok: false, reused: true };
    }
    const next = await this.issueRefresh(row.userId, row.remember, row.familyId);
    return { ok: true, userId: row.userId, next };
  }

  /** Revokes the family of the given refresh token (logout). Unknown tokens are ignored. */
  async revokeByToken(token: string): Promise<void> {
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(token) } });
    if (row) await this.revokeFamily(row.familyId);
  }

  async revokeFamily(familyId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Creates a reset (1 hour) or invite (7 days) token. Earlier unused ones of that kind stop working. */
  async createAuthToken(userId: string, kind: AuthTokenKind): Promise<string> {
    const token = randomToken();
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.authToken.updateMany({
        where: { userId, kind, usedAt: null },
        data: { usedAt: now },
      }),
      this.prisma.authToken.create({
        data: { userId, kind, tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + AUTH_TOKEN_TTL_MS[kind]) },
      }),
    ]);
    return token;
  }

  /** Marks a valid token used and returns its user id, or null when unknown, expired or used. */
  async consumeAuthToken(token: string, kind: AuthTokenKind): Promise<string | null> {
    const row = await this.prisma.authToken.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!row || row.kind !== kind || row.usedAt || row.expiresAt <= new Date()) return null;
    const claimed = await this.prisma.authToken.updateMany({
      where: { id: row.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    return claimed.count === 1 ? row.userId : null;
  }
}
