"use client";

import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FileText, Loader2, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { FileUpload } from "@/components/common/file-upload";
import { FormField } from "@/components/common/form-field";
import { MoneyInput } from "@/components/common/money-input";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { errorMessage, type Expense } from "@/lib/api";
import { applyFieldErrors } from "@/lib/forms";
import { toIsoDate } from "@/lib/utils/date";
import {
  useCreateExpense,
  useDeleteExpense,
  useExpenseCategories,
  useUpdateExpense,
  useUploadExpenseReceipt,
} from "../hooks/use-expenses";
import {
  expenseFormDefaults,
  expenseFormSchema,
  toExpenseRequest,
  type ExpenseFormValues,
} from "../schemas/expense";

export interface ExpenseFormDialogProps {
  open: boolean;
  onClose: () => void;
  /** Pass an expense to edit it, leave empty to add one. */
  expense?: Expense;
}

/**
 * Add or edit an expense with its receipt and recurring setup. A bottom sheet on phones, a
 * centred dialog from md. The receipt can come straight from the camera.
 */
export function ExpenseFormDialog({ open, onClose, expense }: ExpenseFormDialogProps) {
  const categories = useExpenseCategories();
  const createExpense = useCreateExpense();
  const updateExpense = useUpdateExpense();
  const uploadReceipt = useUploadExpenseReceipt();
  const deleteExpense = useDeleteExpense();
  const [receipt, setReceipt] = useState<File[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    control,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ExpenseFormValues>({
    resolver: zodResolver(expenseFormSchema),
    defaultValues: expenseFormDefaults(toIsoDate(new Date()), expense),
  });

  useEffect(() => {
    if (!open) return;
    reset(expenseFormDefaults(toIsoDate(new Date()), expense));
    setReceipt([]);
  }, [open, expense, reset]);

  async function onSubmit(values: ExpenseFormValues) {
    const body = toExpenseRequest(values);
    try {
      const saved = expense
        ? await updateExpense.mutateAsync({ id: expense.id, body })
        : await createExpense.mutateAsync(body);
      if (receipt[0]) {
        const form = new FormData();
        form.append("file", receipt[0]);
        try {
          await uploadReceipt.mutateAsync({ id: saved.id, form });
        } catch (error) {
          toast.error(
            "Receipt not uploaded",
            `The expense was saved but the receipt failed: ${errorMessage(error)}`,
          );
        }
      }
      toast.success(expense ? "Expense updated" : "Expense added", "The change is saved.");
      onClose();
    } catch (error) {
      const shown = applyFieldErrors(error, setError, { amountCents: "amount" });
      if (!shown) toast.error("Expense not saved", errorMessage(error));
    }
  }

  async function confirmRemove() {
    if (!expense) return;
    try {
      await deleteExpense.mutateAsync(expense.id);
      toast.success("Expense deleted", "The expense was removed.");
      onClose();
    } catch (error) {
      toast.error("Expense not saved", errorMessage(error));
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !next && !isSubmitting && onClose()}>
        <DialogContent className="md:max-w-xl">
          <DialogHeader>
            <DialogTitle>{expense ? "Edit expense" : "Add expense"}</DialogTitle>
            <DialogDescription>
              {expense
                ? "Change the details or replace the receipt."
                : "Record money spent on the housing complex."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
            <FormField
              label="Category"
              htmlFor="expense-category"
              error={errors.categoryId?.message}
              required
            >
              <NativeSelect
                id="expense-category"
                aria-invalid={!!errors.categoryId}
                {...register("categoryId", {
                  // Follow the category's default for the repeat switch until the user sets it.
                  onChange: (e) => {
                    const picked = categories.data?.find((c) => c.id === e.target.value);
                    if (picked && !expense) setValue("recurring", picked.recurringDefault);
                  },
                })}
              >
                <option value="">Choose a category</option>
                {categories.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <div className="grid gap-4 md:grid-cols-2">
              <FormField
                label="Amount"
                htmlFor="expense-amount"
                error={errors.amount?.message}
                required
              >
                <MoneyInput
                  id="expense-amount"
                  aria-invalid={!!errors.amount}
                  {...register("amount")}
                />
              </FormField>
              <FormField label="Date" htmlFor="expense-date" error={errors.date?.message} required>
                <Input
                  id="expense-date"
                  type="date"
                  aria-invalid={!!errors.date}
                  {...register("date")}
                />
              </FormField>
            </div>
            <FormField
              label="Paid to"
              htmlFor="expense-vendor"
              error={errors.vendor?.message}
              required
            >
              <Input
                id="expense-vendor"
                placeholder="Vendor or payee"
                autoComplete="off"
                aria-invalid={!!errors.vendor}
                {...register("vendor")}
              />
            </FormField>
            <FormField
              label="Description"
              htmlFor="expense-description"
              error={errors.description?.message}
              required
            >
              <Textarea
                id="expense-description"
                rows={2}
                placeholder="What the money was for"
                aria-invalid={!!errors.description}
                {...register("description")}
              />
            </FormField>
            <div className="flex items-center justify-between gap-4 rounded-xl border p-3">
              <div className="min-w-0">
                <p id="expense-recurring-label" className="text-sm font-medium">
                  Repeat every month
                </p>
                <p className="text-xs text-muted-foreground">
                  Posted again on the 1st with the same amount, until you turn this off on the
                  latest one.
                </p>
              </div>
              <Controller
                control={control}
                name="recurring"
                render={({ field }) => (
                  <Switch
                    aria-labelledby="expense-recurring-label"
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                )}
              />
            </div>
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Receipt</p>
              {expense?.receiptFile && receipt.length === 0 && (
                <a
                  href={expense.receiptFile.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-11 items-center gap-2 rounded-xl border bg-card px-3 text-sm font-medium text-info"
                >
                  <FileText className="size-4 shrink-0" />
                  <span className="truncate">{expense.receiptFile.name}</span>
                </a>
              )}
              <FileUpload
                files={receipt}
                onChange={setReceipt}
                accept="image/*,application/pdf"
                capture="environment"
                multiple={false}
              />
            </div>
            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              {expense && (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-danger-strong hover:bg-danger-soft sm:mr-auto"
                  disabled={isSubmitting}
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 /> Delete
                </Button>
              )}
              <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="animate-spin" />}
                {expense ? "Save changes" : "Add expense"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this expense?"
        description="It disappears from the monthly totals and reports. This cannot be undone."
        confirmLabel="Delete"
        destructive
        onConfirm={confirmRemove}
      />
    </>
  );
}
