import { z } from "zod";
import type { CreateExpenseRequest, Expense } from "@/lib/api/types";
import { formatCentsPlain, parseMoneyToCents } from "@/lib/utils";

export const expenseFormSchema = z.object({
  categoryId: z.string().min(1, "Choose a category"),
  amount: z
    .string()
    .trim()
    .min(1, "Enter the amount")
    .refine((v) => {
      const cents = parseMoneyToCents(v);
      return cents !== null && cents > 0;
    }, "Enter an amount above zero"),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the date")
    .refine((v) => !Number.isNaN(Date.parse(v)), "Choose a valid date"),
  vendor: z.string().trim().min(1, "Enter who was paid").max(80, "Use 80 characters or fewer"),
  description: z.string().trim().min(1, "Describe what the money was for"),
  recurring: z.boolean(),
});

export type ExpenseFormValues = z.infer<typeof expenseFormSchema>;

/** Empty form for a new expense. `today` is the Colombo date as "2026-12-03". */
export function expenseFormDefaults(today: string, expense?: Expense): ExpenseFormValues {
  if (!expense) {
    return {
      categoryId: "",
      amount: "",
      date: today,
      vendor: "",
      description: "",
      recurring: false,
    };
  }
  return {
    categoryId: expense.categoryId,
    amount: formatCentsPlain(expense.amountCents),
    date: expense.date,
    vendor: expense.vendor,
    description: expense.description,
    recurring: expense.recurring,
  };
}

export function toExpenseRequest(values: ExpenseFormValues): CreateExpenseRequest {
  return {
    categoryId: values.categoryId,
    amountCents: parseMoneyToCents(values.amount) ?? 0,
    date: values.date,
    vendor: values.vendor.trim(),
    description: values.description.trim(),
    recurring: values.recurring,
  };
}

export const categoryFormSchema = z.object({
  name: z.string().trim().min(2, "Use at least 2 characters").max(40, "Use 40 characters or fewer"),
  recurringDefault: z.boolean(),
});

export type CategoryFormValues = z.infer<typeof categoryFormSchema>;
