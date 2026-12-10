import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { FileRef, InventoryItem, Paginated } from '../contract/types';
import { AuditService } from '../common/audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { Errors } from '../common/errors/api-error';
import { fromCents, toCents } from '../common/money/money';
import { orderByFor, pageWindow, toPaginated } from '../common/pagination/pagination';
import { FilesService, type UploadedFileLike } from '../files/files.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateInventoryItemDto, InventoryFiltersDto, UpdateInventoryItemDto } from './inventory.dto';

const ITEM_INCLUDE = {
  unit: { select: { unitNo: true } },
  photos: { include: { file: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
} satisfies Prisma.InventoryItemInclude;
type ItemRow = Prisma.InventoryItemGetPayload<{ include: typeof ITEM_INCLUDE }>;

const SORT = {
  name: (d: Prisma.SortOrder) => ({ name: d }),
  unitNo: (d: Prisma.SortOrder) => ({ unit: { unitNo: d } }),
  category: (d: Prisma.SortOrder) => ({ category: d }),
  condition: (d: Prisma.SortOrder) => ({ condition: d }),
  quantity: (d: Prisma.SortOrder) => ({ quantity: d }),
  replacementCostCents: (d: Prisma.SortOrder) => ({ replacementCost: d }),
};

export const PHOTO_RULES = {
  accept: ['image' as const],
  missingMessage: 'Attach a photo',
  wrongTypeMessage: 'Only images are accepted',
  wrongTypeField: 'Choose an image',
};

/** Unit inventory (handover 3.9): what each unit is let with, and its replacement cost. */
@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly files: FilesService,
  ) {}

  async list(query: InventoryFiltersDto): Promise<Paginated<InventoryItem>> {
    const and: Prisma.InventoryItemWhereInput[] = [];
    if (query.unitId) and.push({ unitId: query.unitId });
    if (query.category) and.push({ category: query.category });
    if (query.condition) and.push({ condition: query.condition });
    if (query.search) {
      const contains = { contains: query.search, mode: 'insensitive' as const };
      and.push({ OR: [{ name: contains }, { unit: { unitNo: contains } }] });
    }
    const where: Prisma.InventoryItemWhereInput = { AND: and };
    const window = pageWindow(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.inventoryItem.findMany({
        where,
        include: ITEM_INCLUDE,
        orderBy: orderByFor<Prisma.InventoryItemOrderByWithRelationInput>(query.sort, SORT, 'name'),
        skip: window.skip,
        take: window.take,
      }),
      this.prisma.inventoryItem.count({ where }),
    ]);
    return toPaginated(
      rows.map((r) => this.toItem(r)),
      total,
      window,
    );
  }

  async create(body: CreateInventoryItemDto): Promise<InventoryItem> {
    return this.prisma.$transaction(async (tx) => {
      const unit = await tx.unit.findUnique({ where: { id: body.unitId }, select: { id: true, unitNo: true } });
      if (!unit) throw Errors.notFound('Unit');
      const row = await tx.inventoryItem.create({
        data: {
          unitId: unit.id,
          category: body.category,
          name: body.name,
          quantity: body.quantity,
          condition: body.condition,
          remarks: body.remarks ?? null,
          replacementCost: fromCents(body.replacementCostCents),
        },
        include: ITEM_INCLUDE,
      });
      await this.audit.record(tx, { action: 'CREATE', entity: 'InventoryItem', entityId: row.id, after: { name: row.name, unitNo: unit.unitNo } });
      return this.toItem(row);
    });
  }

  /** Price edits never change open or signed inspections: their lines keep a snapshot. */
  async update(id: string, body: UpdateInventoryItemDto): Promise<InventoryItem> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.inventoryItem.findUnique({ where: { id } });
      if (!current) throw Errors.notFound('Inventory item');
      const row = await tx.inventoryItem.update({
        where: { id },
        data: {
          category: body.category,
          name: body.name,
          quantity: body.quantity,
          condition: body.condition,
          remarks: body.remarks,
          replacementCost: body.replacementCostCents === undefined ? undefined : fromCents(body.replacementCostCents),
        },
        include: ITEM_INCLUDE,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'InventoryItem',
        entityId: id,
        before: { condition: current.condition, quantity: current.quantity, replacementCostCents: toCents(current.replacementCost) },
        after: { ...body },
      });
      return this.toItem(row);
    });
  }

  async remove(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.inventoryItem.findUnique({ where: { id }, select: { name: true } });
      if (!current) throw Errors.notFound('Inventory item');
      await tx.inventoryItem.delete({ where: { id } });
      await this.audit.record(tx, { action: 'DELETE', entity: 'InventoryItem', entityId: id, before: { name: current.name } });
    });
  }

  async addPhoto(id: string, file: UploadedFileLike | undefined, user: AuthUser): Promise<FileRef> {
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.inventoryItem.findUnique({ where: { id }, select: { id: true } });
      if (!item) throw Errors.notFound('Inventory item');
      const stored = await this.files.store(tx, file, PHOTO_RULES, user.id);
      await tx.inventoryItemPhoto.create({ data: { itemId: id, fileId: stored.id } });
      await this.audit.record(tx, { action: 'UPDATE', entity: 'InventoryItem', entityId: id, after: { photo: stored.name } });
      return this.files.toRef(stored);
    });
  }

  private toItem(row: ItemRow): InventoryItem {
    return {
      id: row.id,
      unitId: row.unitId,
      unitNo: row.unit.unitNo,
      category: row.category,
      name: row.name,
      quantity: row.quantity,
      condition: row.condition,
      remarks: row.remarks,
      replacementCostCents: toCents(row.replacementCost),
      photos: row.photos.map((p) => this.files.toRef(p.file)),
    };
  }
}
