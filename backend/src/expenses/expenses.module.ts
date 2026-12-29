import { Module } from '@nestjs/common';
import { ExpenseCategoriesController, ExpensesController } from './expenses.controller';
import { ExpensesService } from './expenses.service';

/** Expenses and their categories (handover 3.8). The recurring copies are posted by the jobs module. */
@Module({
  controllers: [ExpenseCategoriesController, ExpensesController],
  providers: [ExpensesService],
})
export class ExpensesModule {}
