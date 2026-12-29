import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Paginated, PaymentInfo, Property, Unit } from '../contract/types';
import { AuditService } from '../common/audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { Errors } from '../common/errors/api-error';
import { fromCents, toCents } from '../common/money/money';
import { type ListQueryDto, orderByFor, pageWindow, toPaginated } from '../common/pagination/pagination';
import { FilesService, type UploadedFileLike } from '../files/files.service';
import { LIVE_LEASE_STATUSES } from '../leases/lease-status';
import { PrismaService } from '../prisma/prisma.service';
import type { CreatePropertyDto, CreateUnitDto, UnitFiltersDto, UpdatePropertyDto, UpdateUnitDto } from './properties.dto';

const PROPERTY_INCLUDE = {
  logoFile: true,
  _count: { select: { units: true } },
} satisfies Prisma.PropertyInclude;
type PropertyRow = Prisma.PropertyGetPayload<{ include: typeof PROPERTY_INCLUDE }>;

/** The live lease (if any) gives a unit its current lease and tenant name. */
export const UNIT_INCLUDE = {
  leases: {
    where: { status: { in: LIVE_LEASE_STATUSES } },
    take: 1,
    orderBy: { startDate: 'desc' },
    select: { id: true, tenant: { select: { fullName: true } } },
  },
} satisfies Prisma.UnitInclude;
type UnitRow = Prisma.UnitGetPayload<{ include: typeof UNIT_INCLUDE }>;

export function toUnit(row: UnitRow): Unit {
  const live = row.leases[0];
  return {
    id: row.id,
    propertyId: row.propertyId,
    unitNo: row.unitNo,
    type: row.type,
    floor: row.floor,
    sizeSqft: row.sizeSqft,
    bedrooms: row.bedrooms,
    status: row.status,
    baseRentCents: toCents(row.baseRent),
    currentLeaseId: live?.id ?? null,
    currentTenantName: live?.tenant.fullName ?? null,
  };
}

const PROPERTY_SORT = {
  name: (d: Prisma.SortOrder) => ({ name: d }),
  city: (d: Prisma.SortOrder) => ({ city: d }),
  totalUnits: (d: Prisma.SortOrder) => ({ units: { _count: d } }),
};

const UNIT_SORT = {
  unitNo: (d: Prisma.SortOrder) => ({ unitNo: d }),
  floor: (d: Prisma.SortOrder) => [{ floor: d }, { unitNo: 'asc' as const }],
  type: (d: Prisma.SortOrder) => ({ type: d }),
  status: (d: Prisma.SortOrder) => ({ status: d }),
  baseRentCents: (d: Prisma.SortOrder) => ({ baseRent: d }),
  sizeSqft: (d: Prisma.SortOrder) => ({ sizeSqft: d }),
  bedrooms: (d: Prisma.SortOrder) => ({ bedrooms: d }),
};

function bankData(bank: CreatePropertyDto['bank']) {
  return {
    bankName: bank?.bankName ?? null,
    bankAccountName: bank?.accountName ?? null,
    bankAccountNumber: bank?.accountNumber ?? null,
    bankBranch: bank?.branch ?? null,
  };
}

@Injectable()
export class PropertiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly files: FilesService,
  ) {}

  toProperty(row: PropertyRow): Property {
    const hasBank = row.bankName && row.bankAccountName && row.bankAccountNumber && row.bankBranch;
    return {
      id: row.id,
      name: row.name,
      address: row.address,
      city: row.city,
      district: row.district,
      contactPhone: row.contactPhone,
      contactEmail: row.contactEmail,
      logo: this.files.toRefOrNull(row.logoFile),
      bank: hasBank
        ? { bankName: row.bankName!, accountName: row.bankAccountName!, accountNumber: row.bankAccountNumber!, branch: row.bankBranch! }
        : null,
      totalUnits: row._count.units,
    };
  }

  async list(query: ListQueryDto): Promise<Paginated<Property>> {
    const where: Prisma.PropertyWhereInput = query.search
      ? { OR: [{ name: { contains: query.search, mode: 'insensitive' } }, { city: { contains: query.search, mode: 'insensitive' } }] }
      : {};
    const window = pageWindow(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.property.findMany({
        where,
        include: PROPERTY_INCLUDE,
        orderBy: orderByFor<Prisma.PropertyOrderByWithRelationInput>(query.sort, PROPERTY_SORT, 'name'),
        skip: window.skip,
        take: window.take,
      }),
      this.prisma.property.count({ where }),
    ]);
    return toPaginated(rows.map((r) => this.toProperty(r)), total, window);
  }

  async get(id: string): Promise<Property> {
    const row = await this.prisma.property.findUnique({ where: { id }, include: PROPERTY_INCLUDE });
    if (!row) throw Errors.notFound('Property');
    return this.toProperty(row);
  }

  async create(body: CreatePropertyDto): Promise<Property> {
    return this.prisma.$transaction(async (tx) => {
      const { bank, ...rest } = body;
      const row = await tx.property.create({ data: { ...rest, ...bankData(bank) }, include: PROPERTY_INCLUDE });
      await this.audit.record(tx, { action: 'CREATE', entity: 'Property', entityId: row.id, after: body });
      return this.toProperty(row);
    });
  }

  async update(id: string, body: UpdatePropertyDto): Promise<Property> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.property.findUnique({ where: { id }, include: PROPERTY_INCLUDE });
      if (!before) throw Errors.notFound('Property');
      const { bank, ...rest } = body;
      const row = await tx.property.update({
        where: { id },
        data: { ...rest, ...(bank !== undefined ? bankData(bank) : {}) },
        include: PROPERTY_INCLUDE,
      });
      await this.audit.record(tx, { action: 'UPDATE', entity: 'Property', entityId: id, before: this.toProperty(before), after: body });
      return this.toProperty(row);
    });
  }

  async setLogo(id: string, file: UploadedFileLike | undefined, user: AuthUser): Promise<Property> {
    const exists = await this.prisma.property.findUnique({ where: { id }, select: { id: true } });
    if (!exists) throw Errors.notFound('Property');
    return this.prisma.$transaction(async (tx) => {
      const stored = await this.files.store(
        tx,
        file,
        { accept: ['image'], missingMessage: 'Attach a logo', wrongTypeMessage: 'Only images are accepted', wrongTypeField: 'Choose a PNG, JPG or SVG image' },
        user.id,
      );
      const row = await tx.property.update({ where: { id }, data: { logoFileId: stored.id }, include: PROPERTY_INCLUDE });
      await this.audit.record(tx, { action: 'UPDATE', entity: 'Property', entityId: id, after: { logo: stored.name } });
      return this.toProperty(row);
    });
  }

  /** The single property's contact and bank details (D8: one property for now). */
  async paymentInfo(): Promise<PaymentInfo> {
    const row = await this.prisma.property.findFirst({ orderBy: { createdAt: 'asc' }, include: PROPERTY_INCLUDE });
    if (!row) throw Errors.notFound('Property');
    const property = this.toProperty(row);
    return { propertyName: property.name, contactPhone: property.contactPhone, contactEmail: property.contactEmail, bank: property.bank };
  }

  // Units ------------------------------------------------------------------

  async listUnits(query: UnitFiltersDto, user: AuthUser): Promise<Paginated<Unit>> {
    const search = query.search;
    const where: Prisma.UnitWhereInput = {
      ...(user.role === 'TENANT' ? { leases: { some: { tenantId: user.tenantId ?? '' } } } : {}),
      ...(query.propertyId ? { propertyId: query.propertyId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.floor !== undefined ? { floor: query.floor } : {}),
      ...(search
        ? {
            OR: [
              { unitNo: { contains: search, mode: 'insensitive' } },
              { leases: { some: { status: { in: LIVE_LEASE_STATUSES }, tenant: { fullName: { contains: search, mode: 'insensitive' } } } } },
            ],
          }
        : {}),
    };
    const window = pageWindow(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.unit.findMany({
        where,
        include: UNIT_INCLUDE,
        orderBy: orderByFor<Prisma.UnitOrderByWithRelationInput>(query.sort, UNIT_SORT, 'unitNo'),
        skip: window.skip,
        take: window.take,
      }),
      this.prisma.unit.count({ where }),
    ]);
    return toPaginated(rows.map(toUnit), total, window);
  }

  async getUnit(id: string, user: AuthUser): Promise<Unit> {
    const row = await this.prisma.unit.findUnique({ where: { id }, include: UNIT_INCLUDE });
    if (!row) throw Errors.notFound('Unit');
    const unit = toUnit(row);
    if (user.role === 'TENANT') {
      const own = unit.currentLeaseId
        ? await this.prisma.lease.count({ where: { id: unit.currentLeaseId, tenantId: user.tenantId ?? '' } })
        : 0;
      if (!own) throw Errors.forbidden();
    }
    return unit;
  }

  async createUnit(body: CreateUnitDto): Promise<Unit> {
    return this.prisma.$transaction(async (tx) => {
      const property = await tx.property.findUnique({ where: { id: body.propertyId }, select: { id: true } });
      if (!property) throw Errors.field('propertyId', 'Choose a property');
      await this.assertUnitNoFree(tx, body.propertyId, body.unitNo);
      const { baseRentCents, sizeSqft, ...rest } = body;
      const row = await tx.unit.create({
        data: { ...rest, sizeSqft: Math.round(sizeSqft), baseRent: fromCents(baseRentCents), status: 'VACANT' },
        include: UNIT_INCLUDE,
      });
      await this.audit.record(tx, { action: 'CREATE', entity: 'Unit', entityId: row.id, after: { unitNo: row.unitNo } });
      return toUnit(row);
    });
  }

  async updateUnit(id: string, body: UpdateUnitDto): Promise<Unit> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.unit.findUnique({ where: { id }, include: UNIT_INCLUDE });
      if (!before) throw Errors.notFound('Unit');
      if (body.status && body.status !== before.status && before.leases.length > 0) {
        throw Errors.conflict('The unit has a live lease. Move the tenant out before changing its status');
      }
      const propertyId = body.propertyId ?? before.propertyId;
      if (body.propertyId && body.propertyId !== before.propertyId) {
        const property = await tx.property.findUnique({ where: { id: body.propertyId }, select: { id: true } });
        if (!property) throw Errors.field('propertyId', 'Choose a property');
      }
      if ((body.unitNo && body.unitNo.toLowerCase() !== before.unitNo.toLowerCase()) || propertyId !== before.propertyId) {
        await this.assertUnitNoFree(tx, propertyId, body.unitNo ?? before.unitNo, id);
      }
      const { baseRentCents, sizeSqft, ...rest } = body;
      const row = await tx.unit.update({
        where: { id },
        data: {
          ...rest,
          ...(sizeSqft !== undefined ? { sizeSqft: Math.round(sizeSqft) } : {}),
          ...(baseRentCents !== undefined ? { baseRent: fromCents(baseRentCents) } : {}),
        },
        include: UNIT_INCLUDE,
      });
      const old = toUnit(before);
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'Unit',
        entityId: id,
        before: { status: old.status, baseRentCents: old.baseRentCents },
        after: body,
      });
      return toUnit(row);
    });
  }

  private async assertUnitNoFree(tx: Prisma.TransactionClient, propertyId: string, unitNo: string, exceptId?: string): Promise<void> {
    const clash = await tx.unit.findFirst({
      where: { propertyId, unitNo: { equals: unitNo, mode: 'insensitive' }, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
      select: { id: true },
    });
    if (clash) throw Errors.conflict(`Unit ${unitNo} already exists`);
  }
}
