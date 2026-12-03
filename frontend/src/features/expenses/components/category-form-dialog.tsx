"use client";

import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { FormField } from "@/components/common/form-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ApiError, errorMessage, type ExpenseCategory } from "@/lib/api";
import { applyFieldErrors } from "@/lib/forms";
import { useCreateExpenseCategory, useUpdateExpenseCategory } from "../hooks/use-expenses";
import { categoryFormSchema, type CategoryFormValues } from "../schemas/expense";

/** Add or rename an expense category. A bottom sheet on phones. */
export function CategoryFormDialog({
  open,
  onClose,
  category,
}: {
  open: boolean;
  onClose: () => void;
  category?: ExpenseCategory;
}) {
  const create = useCreateExpenseCategory();
  const update = useUpdateExpenseCategory();
  const {
    register,
    handleSubmit,
    reset,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CategoryFormValues>({
    resolver: zodResolver(categoryFormSchema),
    defaultValues: {
      name: category?.name ?? "",
      recurringDefault: category?.recurringDefault ?? false,
    },
  });

  useEffect(() => {
    if (open) {
      reset({ name: category?.name ?? "", recurringDefault: category?.recurringDefault ?? false });
    }
  }, [open, category, reset]);

  async function onSubmit(values: CategoryFormValues) {
    try {
      if (category) await update.mutateAsync({ id: category.id, body: values });
      else await create.mutateAsync(values);
      toast.success(
        category ? "Category updated" : "Category added",
        "The category list is up to date.",
      );
      onClose();
    } catch (error) {
      // A duplicate name comes back as 409 with a plain message, show it under the field.
      if (error instanceof ApiError && error.status === 409) {
        setError("name", { type: "server", message: error.message });
      } else if (!applyFieldErrors(error, setError)) {
        toast.error("Category not saved", errorMessage(error));
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !isSubmitting && onClose()}>
      <DialogContent className="md:max-w-md">
        <DialogHeader>
          <DialogTitle>{category ? "Edit category" : "New category"}</DialogTitle>
          <DialogDescription>
            {category
              ? "Renaming also updates the expenses already filed under it."
              : "Group expenses so the monthly totals stay readable."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <FormField label="Name" htmlFor="category-name" error={errors.name?.message} required>
            <Input
              id="category-name"
              placeholder="Gardening"
              autoComplete="off"
              aria-invalid={!!errors.name}
              {...register("name")}
            />
          </FormField>
          <div className="flex items-center justify-between gap-4 rounded-xl border p-3">
            <div className="min-w-0">
              <p id="category-recurring-label" className="text-sm font-medium">
                Repeat monthly by default
              </p>
              <p className="text-xs text-muted-foreground">
                New expenses in this category start with Repeat every month turned on.
              </p>
            </div>
            <Controller
              control={control}
              name="recurringDefault"
              render={({ field }) => (
                <Switch
                  aria-labelledby="category-recurring-label"
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
              )}
            />
          </div>
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="animate-spin" />}
              {category ? "Save" : "Add category"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
