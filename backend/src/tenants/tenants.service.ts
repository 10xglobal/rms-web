import { Injectable } from '@nestjs/common';
import { IdType, Prisma } from '@prisma/client';
import type { NotificationPreferences, Paginated, Tenant } from '../contract/types';
import { AuditService } from '../common/audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { Errors } from '../common/errors/api-error';
import { orderByFor, pageWindow, toPaginated } from '../common/pagination/pagination';
import { isoDateTime } from '../common/time/dates';
import { NIC_PATTERN, PASSPORT_PATTERN } from '../common/validation/validators';
import { LIVE_LEASE_STATUSES } from '../leases/lease-status';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateTenantDto,
  NotificationPreferencesDto,
  TenantFiltersDto,
  UpdateMyContactDto,
  UpdateTenantDto,
} from './tenants.dto';

export const TENANT_INCLUDE = {
  leases: {
    where: { status: { in: LIVE_LEASE_STATUSES } },
    take: 1,
    orderBy: { startDate: 'desc' },
    select: { unit: { select: { unitNo: true } } },
  },
} satisfies Prisma.TenantInclude;
type TenantRow = Prisma.TenantGetPayload<{ include: typeof TENANT_INCLUDE }>;

export function toTenant(row: TenantRow): Tenant {
  return {
    id: row.id,
    fullName: row.fullName,
    idType: row.idType,
    idNumber: row.idNumber,
    phone: row.phone,
    email: row.email,
    whatsapp: row.whatsapp,
    address: row.address,
    emergencyContact: { name: row.emergencyName, phone: row.emergencyPhone, relationship: row.emergencyRelationship },
    status: row.status,
    currentUnitNo: row.leases[0]?.unit.unitNo ?? null,
    createdAt: isoDateTime(row.createdAt),
  };
}

const TENANT_SORT = {
  fullName: (d: Prisma.SortOrder) => ({ fullName: d }),
  status: (d: Prisma.SortOrder) => ({ status: d }),
  createdAt: (d: Prisma.SortOrder) => ({ createdAt: d }),
  email: (d: Prisma.SortOrder) => ({ email: d }),
  idNumber: (d: Prisma.SortOrder) => ({ idNumber: d }),
};

function assertIdFormat(idType: IdType, idNumber: string): void {
  if (idType === 'NIC' && !NIC_PATTERN.test(idNumber)) {
    throw Errors.field('idNumber', 'Enter 9 digits and V or X, or a 12 digit NIC');
  }
  if (idType === 'PASSPORT' && !PASSPORT_PATTERN.test(idNumber)) {
    throw Errors.field('idNumber', 'Enter 6 to 9 letters and digits');
  }
}

@Injectable()
export class TenantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: TenantFiltersDto, user: AuthUser): Promise<Paginated<Tenant>> {
    const search = query.search;
    const where: Prisma.TenantWhereInput = {
      ...(user.role === 'TENANT' ? { id: user.tenantId ?? '' } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { idNumber: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search, mode: 'insensitive' } },
              { leases: { some: { status: { in: LIVE_LEASE_STATUSES }, unit: { unitNo: { contains: search, mode: 'insensitive' } } } } },
            ],
          }
        : {}),
    };
    const window = pageWindow(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.tenant.findMany({
        where,
        include: TENANT_INCLUDE,
        orderBy: orderByFor<Prisma.TenantOrderByWithRelationInput>(query.sort, TENANT_SORT, 'fullName'),
        skip: window.skip,
        take: window.take,
      }),
      this.prisma.tenant.count({ where }),
    ]);
    return toPaginated(rows.map(toTenant), total, window);
  }

  async get(id: string, user: AuthUser): Promise<Tenant> {
    const row = await this.prisma.tenant.findUnique({ where: { id }, include: TENANT_INCLUDE });
    if (!row) throw Errors.notFound('Tenant');
    if (user.role === 'TENANT' && row.id !== user.tenantId) throw Errors.forbidden();
    return toTenant(row);
  }

  async create(body: CreateTenantDto): Promise<Tenant> {
    assertIdFormat(body.idType, body.idNumber);
    return this.prisma.$transaction(async (tx) => {
      await this.assertIdNumberFree(tx, body.idNumber);
      const row = await tx.tenant.create({
        data: {
          fullName: body.fullName,
          idType: body.idType,
          idNumber: body.idNumber,
          phone: body.phone,
          email: body.email,
          whatsapp: body.whatsapp ?? null,
          address: body.address ?? null,
          emergencyName: body.emergencyContact.name,
          emergencyPhone: body.emergencyContact.phone,
          emergencyRelationship: body.emergencyContact.relationship,
          status: 'PROSPECT',
        },
        include: TENANT_INCLUDE,
      });
      await this.audit.record(tx, { action: 'CREATE', entity: 'Tenant', entityId: row.id, after: { fullName: row.fullName } });
      return toTenant(row);
    });
  }

  async update(id: string, body: UpdateTenantDto): Promise<Tenant> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.tenant.findUnique({ where: { id }, include: TENANT_INCLUDE });
      if (!before) throw Errors.notFound('Tenant');
      const idType = body.idType ?? before.idType;
      const idNumber = body.idNumber ?? before.idNumber;
      if (body.idType !== undefined || body.idNumber !== undefined) assertIdFormat(idType, idNumber);
      if (body.idNumber !== undefined && idNumber.toLowerCase() !== before.idNumber.toLowerCase()) {
        await this.assertIdNumberFree(tx, idNumber, id);
      }
      const { emergencyContact, ...rest } = body;
      const row = await tx.tenant.update({
        where: { id },
        data: {
          ...rest,
          ...(emergencyContact
            ? {
                emergencyName: emergencyContact.name,
                emergencyPhone: emergencyContact.phone,
                emergencyRelationship: emergencyContact.relationship,
              }
            : {}),
        },
        include: TENANT_INCLUDE,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'Tenant',
        entityId: id,
        before: { fullName: before.fullName, status: before.status },
        after: body,
      });
      return toTenant(row);
    });
  }

  // The signed in tenant ----------------------------------------------------

  async me(user: AuthUser): Promise<Tenant> {
    const row = await this.prisma.tenant.findUnique({ where: { id: user.tenantId ?? '' }, include: TENANT_INCLUDE });
    if (!row) throw Errors.notFound('Tenant');
    return toTenant(row);
  }

  async updateMe(user: AuthUser, body: UpdateMyContactDto): Promise<Tenant> {
    const id = user.tenantId ?? '';
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.tenant.findUnique({ where: { id } });
      if (!before) throw Errors.notFound('Tenant');
      const row = await tx.tenant.update({
        where: { id },
        data: {
          ...(body.phone !== undefined ? { phone: body.phone } : {}),
          ...(body.email !== undefined ? { email: body.email } : {}),
          ...(body.whatsapp !== undefined ? { whatsapp: body.whatsapp } : {}),
        },
        include: TENANT_INCLUDE,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'Tenant',
        entityId: id,
        before: { phone: before.phone, email: before.email, whatsapp: before.whatsapp },
        after: body,
      });
      return toTenant(row);
    });
  }

  async preferences(user: AuthUser): Promise<NotificationPreferences> {
    const row = await this.prisma.notificationPreference.findUnique({ where: { tenantId: user.tenantId ?? '' } });
    return row ? { email: row.email, sms: row.sms, whatsapp: row.whatsapp } : { email: true, sms: true, whatsapp: true };
  }

  async updatePreferences(user: AuthUser, body: NotificationPreferencesDto): Promise<NotificationPreferences> {
    const tenantId = user.tenantId ?? '';
    const prefs = { email: body.email, sms: body.sms, whatsapp: body.whatsapp };
    return this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
      if (!tenant) throw Errors.notFound('Tenant');
      await tx.notificationPreference.upsert({ where: { tenantId }, update: prefs, create: { tenantId, ...prefs } });
      await this.audit.record(tx, { action: 'UPDATE', entity: 'Tenant', entityId: tenantId, after: { notificationPreferences: prefs } });
      return prefs;
    });
  }

  private async assertIdNumberFree(tx: Prisma.TransactionClient, idNumber: string, exceptId?: string): Promise<void> {
    const clash = await tx.tenant.findFirst({
      where: { idNumber: { equals: idNumber, mode: 'insensitive' }, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
      select: { id: true },
    });
    if (clash) throw Errors.conflict('A tenant with this ID number already exists');
  }
}
