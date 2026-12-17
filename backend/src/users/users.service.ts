import { Injectable } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import type { AuditLog, Paginated, RoleRecord, User } from '../contract/types';
import { AuditService } from '../common/audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { Errors } from '../common/errors/api-error';
import { orderByFor, pageWindow, toPaginated } from '../common/pagination/pagination';
import { addDays, isoDateTime, startOfColomboDay } from '../common/time/dates';
import { AuthService } from '../auth/auth.service';
import { TokensService } from '../auth/tokens.service';
import { PrismaService } from '../prisma/prisma.service';
import { toUser } from './user.mapper';
import type { AuditLogFiltersDto, CreateUserDto, UpdateUserDto, UserFiltersDto } from './users.dto';

const USER_SORT = {
  name: (d: Prisma.SortOrder) => ({ name: d }),
  email: (d: Prisma.SortOrder) => ({ email: d }),
  role: (d: Prisma.SortOrder) => ({ role: d }),
  status: (d: Prisma.SortOrder) => ({ status: d }),
  createdAt: (d: Prisma.SortOrder) => ({ createdAt: d }),
  lastLoginAt: (d: Prisma.SortOrder) => ({ lastLoginAt: { sort: d, nulls: 'last' as const } }),
};

const AUDIT_SORT = {
  createdAt: (d: Prisma.SortOrder) => ({ createdAt: d }),
  action: (d: Prisma.SortOrder) => ({ action: d }),
  entity: (d: Prisma.SortOrder) => ({ entity: d }),
  userName: (d: Prisma.SortOrder) => ({ userName: d }),
};

const ROLE_ORDER = Object.values(Role);

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
    private readonly tokens: TokensService,
  ) {}

  async list(query: UserFiltersDto): Promise<Paginated<User>> {
    const search = query.search;
    const where: Prisma.UserWhereInput = {
      ...(query.role ? { role: query.role } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const window = pageWindow(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy: orderByFor<Prisma.UserOrderByWithRelationInput>(query.sort, USER_SORT, 'name'),
        skip: window.skip,
        take: window.take,
      }),
      this.prisma.user.count({ where }),
    ]);
    return toPaginated(rows.map(toUser), total, window);
  }

  async get(id: string): Promise<User> {
    const row = await this.prisma.user.findUnique({ where: { id } });
    if (!row) throw Errors.notFound('User');
    return toUser(row);
  }

  async create(body: CreateUserDto): Promise<User> {
    if (await this.prisma.user.findUnique({ where: { email: body.email } })) {
      throw Errors.conflict('A user with this email already exists');
    }
    let tenantId: string | null = null;
    if (body.role === 'TENANT') {
      if (!body.tenantId) {
        throw Errors.invalid('Pick the tenant this login belongs to', { tenantId: ['Required for tenant logins'] });
      }
      const tenant = await this.prisma.tenant.findUnique({ where: { id: body.tenantId }, include: { user: true } });
      if (!tenant) throw Errors.notFound('Tenant');
      if (tenant.user) throw Errors.conflict('This tenant already has a login');
      tenantId = tenant.id;
    }

    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: { name: body.name, email: body.email, phone: body.phone ?? null, role: body.role, tenantId, status: 'ACTIVE' },
      });
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'User',
        entityId: created.id,
        after: { email: created.email, role: created.role },
      });
      return created;
    });
    // No password yet: the invite email links to /set-password (D7).
    await this.auth.sendInvite(row);
    return toUser(row);
  }

  async update(actor: AuthUser, id: string, body: UpdateUserDto): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw Errors.notFound('User');
    if (user.id === actor.id && (body.status === 'DISABLED' || (body.role && body.role !== user.role))) {
      throw Errors.conflict('You cannot disable or change the role of your own account');
    }
    if (body.role === 'TENANT' && user.role !== 'TENANT' && !user.tenantId) {
      throw Errors.invalid('Tenant logins are created from the tenant profile', {
        role: ['A staff account cannot become a tenant login'],
      });
    }
    const roleChangesAwayFromTenant = body.role !== undefined && body.role !== 'TENANT' && user.role === 'TENANT';

    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: {
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.phone !== undefined ? { phone: body.phone } : {}),
          ...(body.role !== undefined ? { role: body.role } : {}),
          ...(body.status !== undefined ? { status: body.status } : {}),
          ...(roleChangesAwayFromTenant ? { tenantId: null } : {}),
        },
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'User',
        entityId: id,
        before: { name: user.name, phone: user.phone, role: user.role, status: user.status },
        after: { name: updated.name, phone: updated.phone, role: updated.role, status: updated.status },
      });
      return updated;
    });
    // A disabled account or a new role ends every session (the access token dies within 15 minutes too).
    if (body.status === 'DISABLED' || (body.role && body.role !== user.role)) {
      await this.tokens.revokeAllForUser(id);
    }
    return toUser(row);
  }

  async roles(): Promise<RoleRecord[]> {
    const rows = await this.prisma.roleRecord.findMany();
    return rows
      .sort((a, b) => ROLE_ORDER.indexOf(a.code) - ROLE_ORDER.indexOf(b.code))
      .map(({ id, code, name, description, permissions }) => ({ id, code, name, description, permissions }));
  }

  async updateRolePermissions(id: string, permissions: string[]): Promise<RoleRecord> {
    const role = await this.prisma.roleRecord.findUnique({ where: { id } });
    if (!role) throw Errors.notFound('Role');
    const unique = [...new Set(permissions.map((p) => p.trim()).filter(Boolean))];
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.roleRecord.update({ where: { id }, data: { permissions: unique } });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'Role',
        entityId: id,
        before: { permissions: role.permissions },
        after: { permissions: unique },
      });
      return row;
    });
    const { code, name, description } = updated;
    return { id, code, name, description, permissions: updated.permissions };
  }

  async auditLogs(query: AuditLogFiltersDto): Promise<Paginated<AuditLog>> {
    const search = query.search;
    const where: Prisma.AuditLogWhereInput = {
      ...(query.userId ? { userId: query.userId } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.entity ? { entity: { equals: query.entity, mode: 'insensitive' } } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: startOfColomboDay(query.from) } : {}),
              ...(query.to ? { lt: startOfColomboDay(addDays(query.to, 1)) } : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { userName: { contains: search, mode: 'insensitive' } },
              { entity: { contains: search, mode: 'insensitive' } },
              { entityId: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const window = pageWindow(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: orderByFor<Prisma.AuditLogOrderByWithRelationInput>(query.sort, AUDIT_SORT, '-createdAt'),
        skip: window.skip,
        take: window.take,
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return toPaginated(
      rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        userName: row.userName,
        action: row.action,
        entity: row.entity,
        entityId: row.entityId,
        before: (row.before as Record<string, unknown> | null) ?? null,
        after: (row.after as Record<string, unknown> | null) ?? null,
        ip: row.ip,
        createdAt: isoDateTime(row.createdAt),
      })),
      total,
      window,
    );
  }
}
