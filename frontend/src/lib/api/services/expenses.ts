import { client } from "../client";
import type {
  CreateExpenseCategoryRequest,
  CreateExpenseRequest,
  Expense,
  ExpenseCategory,
  ExpenseFilters,
  FileRef,
  Id,
  Paginated,
  UpdateExpenseRequest,
} from "../types";

export const expenseCategoriesApi = {
  list: () => client.get<ExpenseCategory[]>("/expense-categories"),
  create: (body: CreateExpenseCategoryRequest) =>
    client.post<ExpenseCategory>("/expense-categories", body),
};

export const expensesApi = {
  list: (query?: ExpenseFilters) => client.get<Paginated<Expense>>("/expenses", query),
  get: (id: Id) => client.get<Expense>(`/expenses/${id}`),
  create: (body: CreateExpenseRequest) => client.post<Expense>("/expenses", body),
  update: (id: Id, body: UpdateExpenseRequest) => client.patch<Expense>(`/expenses/${id}`, body),
  remove: (id: Id) => client.delete(`/expenses/${id}`),
  /** Form field: `file`. */
  uploadReceipt: (id: Id, form: FormData) =>
    client.upload<FileRef>(`/expenses/${id}/receipt`, form),
};
