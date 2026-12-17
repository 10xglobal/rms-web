import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { Expense, ExpenseCategory, FileRef, Paginated } from '../contract/types';
import { AuditService } from '../common/audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { Errors } from '../common/errors/api-error';
import { fromCents, toCents } from '../common/money/money';
import { orderByFor, pageWindow, toPaginated } from '../common/pagination/pagination';
import { dbDate, isoDate } from '../common/time/dates';
import { FilesService, type UploadedFileLike } from '../files/files.service';
import type { Db } from '../prisma/prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateExpenseCategoryDto,
  CreateExpenseDto,
  ExpenseFiltersDto,
  UpdateExpenseCategoryDto,
  UpdateExpenseDto,
} from './expenses.dto';

const EXPENSE_INCLUDE = { category: { select: { name: true } }, receiptFile: true } satisfies Prisma.ExpenseInclude;
type ExpenseRow = Prisma.ExpenseGetPayload<{ include: typeof EXPENSE_INCLUDE }>;

const SORT = {
  date: (d: Prisma.SortOrder) => [{ date: d }, { createdAt: d }],
  amountCents: (d: Prisma.SortOrder) => ({ amount: d }),
  vendor: (d: Prisma.SortOrder) => ({ vendor: d }),
  description: (d: Prisma.SortOrder) => ({ description: d }),
  categoryName: (d: Prisma.SortOrder) => ({ category: { name: d } }),
  recurring: (d: Prisma.SortOrder) => ({ recurring: d }),
};

const RECEIPT_RULES = {
  accept: ['pdf', 'image'] as ('pdf' | 'image')[],
  missingMessage: 'Attach the receipt',
  wrongTypeMessage: 'Upload a PDF or a photo of the receipt',
  wrongTypeField: 'Choose a PDF, JPG or PNG file',
};

const DUPLICATE_CATEGORY = 'This category already exists';

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly files: FilesService,
  ) {}

  // Categories ------------------------------------------------------------

  async categories(): Promise<ExpenseCategory[]> {
    const rows = await this.prisma.expenseCategory.findMany({ orderBy: { name: 'asc' } });
    return rows.map(toCategory);
  }

  async createCategory(body: CreateExpenseCategoryDto): Promise<ExpenseCategory> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertNameFree(tx, body.name, null);
      const row = await tx.expenseCategory.create({ data: { name: body.name, recurringDefault: body.recurringDefault } });
      await this.audit.record(tx, { action: 'CREATE', entity: 'ExpenseCategory', entityId: row.id, after: { name: row.name } });
      return toCategory(row);
    });
  }

  /** Expenses only reference the category id, so a rename shows on them at once. */
  async updateCategory(id: string, body: UpdateExpenseCategoryDto): Promise<ExpenseCategory> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.expenseCategory.findUnique({ where: { id } });
      if (!current) throw Errors.notFound('Category');
      if (body.name !== undefined) await this.assertNameFree(tx, body.name, id);
      const row = await tx.expenseCategory.update({
        where: { id },
        data: { name: body.name, recurringDefault: body.recurringDefault },
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'ExpenseCategory',
        entityId: id,
        before: { name: current.name, recurringDefault: current.recurringDefault },
        after: { ...body },
      });
      return toCategory(row);
    });
  }

  async deleteCategory(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.expenseCategory.findUnique({ where: { id } });
      if (!current) throw Errors.notFound('Category');
      if (await tx.expense.count({ where: { categoryId: id } })) {
        throw Errors.conflict('Expenses use this category, so it cannot be deleted');
      }
      await tx.expenseCategory.delete({ where: { id } });
      await this.audit.record(tx, { action: 'DELETE', entity: 'ExpenseCategory', entityId: id, before: { name: current.name } });
    });
  }

  private async assertNameFree(db: Db, name: string, exceptId: string | null): Promise<void> {
    const clash = await db.expenseCategory.findFirst({
      where: { name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    if (clash) throw Errors.conflict(DUPLICATE_CATEGORY);
  }

  // Expenses --------------------------------------------------------------

  async list(query: ExpenseFiltersDto): Promise<Paginated<Expense>> {
    const and: Prisma.ExpenseWhereInput[] = [];
    if (query.categoryId) and.push({ categoryId: query.categoryId });
    if (query.recurring !== undefined) and.push({ recurring: query.recurring });
    if (query.from) and.push({ date: { gte: dbDate(query.from) } });
    if (query.to) and.push({ date: { lte: dbDate(query.to) } });
    if (query.search) {
      const contains = { contains: query.search, mode: 'insensitive' as const };
      and.push({ OR: [{ vendor: contains }, { description: contains }, { category: { name: contains } }] });
    }
    const where: Prisma.ExpenseWhereInput = { AND: and };
    const window = pageWindow(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.expense.findMany({
        where,
        include: EXPENSE_INCLUDE,
        orderBy: orderByFor<Prisma.ExpenseOrderByWithRelationInput>(query.sort, SORT, '-date'),
        skip: window.skip,
        take: window.take,
      }),
      this.prisma.expense.count({ where }),
    ]);
    return toPaginated(
      rows.map((r) => this.toExpense(r)),
      total,
      window,
    );
  }

  async get(id: string): Promise<Expense> {
    return this.toExpense(await this.row(this.prisma, id));
  }

  async create(body: CreateExpenseDto, user: AuthUser): Promise<Expense> {
    return this.prisma.$transaction(async (tx) => {
      const category = await this.category(tx, body.categoryId);
      const row = await tx.expense.create({
        data: {
          categoryId: category.id,
          amount: fromCents(body.amountCents),
          date: dbDate(body.date),
          vendor: body.vendor,
          description: body.description,
          recurring: body.recurring,
          createdById: user.id,
        },
        include: EXPENSE_INCLUDE,
      });
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'Expense',
        entityId: row.id,
        after: { amountCents: body.amountCents, category: category.name, date: body.date },
      });
      return this.toExpense(row);
    });
  }

  async update(id: string, body: UpdateExpenseDto): Promise<Expense> {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.row(tx, id);
      if (body.categoryId !== undefined) await this.category(tx, body.categoryId);
      const row = await tx.expense.update({
        where: { id },
        data: {
          categoryId: body.categoryId,
          amount: body.amountCents === undefined ? undefined : fromCents(body.amountCents),
          date: body.date === undefined ? undefined : dbDate(body.date),
          vendor: body.vendor,
          description: body.description,
          recurring: body.recurring,
        },
        include: EXPENSE_INCLUDE,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'Expense',
        entityId: id,
        before: { amountCents: toCents(current.amount), categoryId: current.categoryId },
        after: { ...body },
      });
      return this.toExpense(row);
    });
  }

  async remove(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await this.row(tx, id);
      await tx.expense.delete({ where: { id } });
      await this.audit.record(tx, { action: 'DELETE', entity: 'Expense', entityId: id, before: { amountCents: toCents(current.amount) } });
    });
  }

  /** Attaches a receipt. A new upload replaces the previous one. */
  async attachReceipt(id: string, file: UploadedFileLike | undefined, user: AuthUser): Promise<FileRef> {
    return this.prisma.$transaction(async (tx) => {
      await this.row(tx, id);
      const stored = await this.files.store(tx, file, RECEIPT_RULES, user.id);
      await tx.expense.update({ where: { id }, data: { receiptFileId: stored.id } });
      await this.audit.record(tx, { action: 'UPDATE', entity: 'Expense', entityId: id, after: { receipt: stored.name } });
      return this.files.toRef(stored);
    });
  }

  private async row(db: Db, id: string): Promise<ExpenseRow> {
    const row = await db.expense.findUnique({ where: { id }, include: EXPENSE_INCLUDE });
    if (!row) throw Errors.notFound('Expense');
    return row;
  }

  private async category(db: Db, id: string): Promise<{ id: string; name: string }> {
    const category = await db.expenseCategory.findUnique({ where: { id }, select: { id: true, name: true } });
    if (!category) throw Errors.notFound('Category');
    return category;
  }

  private toExpense(row: ExpenseRow): Expense {
    return {
      id: row.id,
      categoryId: row.categoryId,
      categoryName: row.category.name,
      amountCents: toCents(row.amount),
      date: isoDate(row.date),
      vendor: row.vendor,
      description: row.description,
      recurring: row.recurring,
      receiptFile: this.files.toRefOrNull(row.receiptFile),
      createdById: row.createdById,
    };
  }
}

function toCategory(row: { id: string; name: string; recurringDefault: boolean }): ExpenseCategory {
  return { id: row.id, name: row.name, recurringDefault: row.recurringDefault };
}
