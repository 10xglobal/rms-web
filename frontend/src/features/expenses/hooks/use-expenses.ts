import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import {
  ALL_ROWS,
  expenseCategoriesApi,
  expensesApi,
  type CreateExpenseCategoryRequest,
  type CreateExpenseRequest,
  type ExpenseFilters,
  type Id,
  type UpdateExpenseCategoryRequest,
  type UpdateExpenseRequest,
} from "@/lib/api";
import { useInvalidate } from "@/lib/query/invalidate";

export function useExpenses(filters: ExpenseFilters = ALL_ROWS) {
  return useQuery({
    queryKey: ["expenses", "list", filters],
    queryFn: () => expensesApi.list(filters),
    placeholderData: keepPreviousData,
  });
}

export function useExpenseCategories() {
  return useQuery({
    queryKey: ["expense-categories"],
    queryFn: () => expenseCategoriesApi.list(),
    staleTime: 300_000,
  });
}

export function useCreateExpenseCategory() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: CreateExpenseCategoryRequest) => expenseCategoriesApi.create(body),
    onSuccess: () => invalidate("expense-categories"),
  });
}

export function useUpdateExpenseCategory() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: UpdateExpenseCategoryRequest }) =>
      expenseCategoriesApi.update(id, body),
    // A rename changes the category name carried by every expense.
    onSuccess: () => invalidate("expense-categories", "expenses", "reports"),
  });
}

export function useDeleteExpenseCategory() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: Id) => expenseCategoriesApi.remove(id),
    onSuccess: () => invalidate("expense-categories"),
  });
}

export function useCreateExpense() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: CreateExpenseRequest) => expensesApi.create(body),
    onSuccess: () => invalidate("expenses", "reports", "dashboard"),
  });
}

export function useUpdateExpense() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, body }: { id: Id; body: UpdateExpenseRequest }) =>
      expensesApi.update(id, body),
    onSuccess: () => invalidate("expenses", "reports"),
  });
}

export function useDeleteExpense() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: Id) => expensesApi.remove(id),
    onSuccess: () => invalidate("expenses", "reports"),
  });
}

export function useUploadExpenseReceipt() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, form }: { id: Id; form: FormData }) => expensesApi.uploadReceipt(id, form),
    onSuccess: () => invalidate("expenses"),
  });
}
