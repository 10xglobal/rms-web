import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, UploadedFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Expense, ExpenseCategory, FileRef, Paginated } from '../contract/types';
import type { AuthUser } from '../common/auth/auth-user';
import { CurrentUser, Roles } from '../common/auth/decorators';
import { FileUpload } from '../files/upload';
import { uuidParam } from '../properties/properties.controller';
import { CreateExpenseCategoryDto, CreateExpenseDto, ExpenseFiltersDto, UpdateExpenseCategoryDto, UpdateExpenseDto } from './expenses.dto';
import { ExpensesService } from './expenses.service';

const READERS = ['SUPER_ADMIN', 'MANAGER', 'ACCOUNTANT'] as const;
const WRITERS = ['SUPER_ADMIN', 'ACCOUNTANT'] as const;

@ApiTags('expenses')
@ApiBearerAuth()
@Controller('expense-categories')
export class ExpenseCategoriesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Roles(...READERS)
  @Get()
  list(): Promise<ExpenseCategory[]> {
    return this.expenses.categories();
  }

  @Roles(...WRITERS)
  @Post()
  create(@Body() body: CreateExpenseCategoryDto): Promise<ExpenseCategory> {
    return this.expenses.createCategory(body);
  }

  @Roles(...WRITERS)
  @Patch(':id')
  update(@Param('id', uuidParam('Category')) id: string, @Body() body: UpdateExpenseCategoryDto): Promise<ExpenseCategory> {
    return this.expenses.updateCategory(id, body);
  }

  @Roles(...WRITERS)
  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', uuidParam('Category')) id: string): Promise<void> {
    await this.expenses.deleteCategory(id);
  }
}

@ApiTags('expenses')
@ApiBearerAuth()
@Controller('expenses')
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Roles(...READERS)
  @Get()
  list(@Query() query: ExpenseFiltersDto): Promise<Paginated<Expense>> {
    return this.expenses.list(query);
  }

  @Roles(...WRITERS)
  @Post()
  create(@Body() body: CreateExpenseDto, @CurrentUser() user: AuthUser): Promise<Expense> {
    return this.expenses.create(body, user);
  }

  @Roles(...READERS)
  @Get(':id')
  get(@Param('id', uuidParam('Expense')) id: string): Promise<Expense> {
    return this.expenses.get(id);
  }

  @Roles(...WRITERS)
  @Patch(':id')
  update(@Param('id', uuidParam('Expense')) id: string, @Body() body: UpdateExpenseDto): Promise<Expense> {
    return this.expenses.update(id, body);
  }

  @Roles(...WRITERS)
  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', uuidParam('Expense')) id: string): Promise<void> {
    await this.expenses.remove(id);
  }

  @Roles(...WRITERS)
  @Post(':id/receipt')
  @FileUpload()
  attachReceipt(
    @Param('id', uuidParam('Expense')) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ): Promise<FileRef> {
    return this.expenses.attachReceipt(id, file, user);
  }
}
