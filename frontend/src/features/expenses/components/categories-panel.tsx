"use client";

import { useMemo, useState } from "react";
import { Pencil, Plus, Repeat, Tags, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { EmptyState } from "@/components/common/empty-state";
import { MoneyText } from "@/components/common/money-text";
import { SectionCard } from "@/components/common/section-card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { errorMessage, type Expense, type ExpenseCategory } from "@/lib/api";
import {
  useDeleteExpenseCategory,
  useExpenseCategories,
  useUpdateExpenseCategory,
} from "../hooks/use-expenses";
import { usageByCategory } from "../lib/summary";
import { CategoryFormDialog } from "./category-form-dialog";

/** Manage the expense categories. Read only for roles that cannot write. */
export function CategoriesPanel({
  expenses,
  canEdit,
  creating,
  onCreatingChange,
}: {
  expenses: Expense[];
  canEdit: boolean;
  creating: boolean;
  onCreatingChange: (open: boolean) => void;
}) {
  const { data: categories, isLoading } = useExpenseCategories();
  const update = useUpdateExpenseCategory();
  const remove = useDeleteExpenseCategory();
  const [editing, setEditing] = useState<ExpenseCategory | null>(null);
  const [deleting, setDeleting] = useState<ExpenseCategory | null>(null);

  const usage = useMemo(() => usageByCategory(categories ?? [], expenses), [categories, expenses]);

  async function toggleDefault(category: ExpenseCategory, next: boolean) {
    try {
      await update.mutateAsync({ id: category.id, body: { recurringDefault: next } });
    } catch (error) {
      toast.error("Category not changed", errorMessage(error));
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    try {
      await remove.mutateAsync(deleting.id);
      toast.success("Category deleted", `${deleting.name} was removed.`);
    } catch (error) {
      toast.error("Category not changed", errorMessage(error));
    }
  }

  return (
    <SectionCard
      title="Categories"
      action={
        canEdit && (
          <Button
            size="sm"
            className="hidden lg:inline-flex"
            onClick={() => onCreatingChange(true)}
          >
            <Plus /> New category
          </Button>
        )
      }
    >
      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-14 w-full rounded-xl" />
          ))}
        </div>
      ) : !categories || categories.length === 0 ? (
        <EmptyState
          icon={Tags}
          tone="pink"
          title="No categories yet"
          description="Categories group expenses in the monthly totals and reports."
        />
      ) : (
        <ul className="divide-y">
          {categories.map((category) => {
            const used = usage.get(category.id) ?? { count: 0, totalCents: 0 };
            return (
              <li key={category.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
                    {category.name}
                    {category.recurringDefault && (
                      <Badge tone="blue">
                        <Repeat className="size-3" /> Monthly
                      </Badge>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {used.count === 0 ? (
                      "No expenses yet"
                    ) : (
                      <>
                        {used.count} {used.count === 1 ? "expense" : "expenses"},{" "}
                        <MoneyText cents={used.totalCents} />
                      </>
                    )}
                  </p>
                </div>
                {canEdit && (
                  <>
                    <Switch
                      aria-label={`Repeat ${category.name} monthly by default`}
                      checked={category.recurringDefault}
                      disabled={update.isPending}
                      onCheckedChange={(next) => void toggleDefault(category, next)}
                    />
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Rename ${category.name}`}
                      onClick={() => setEditing(category)}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="-mr-2 text-muted-foreground"
                      aria-label={`Delete ${category.name}`}
                      disabled={used.count > 0}
                      title={used.count > 0 ? "In use, so it cannot be deleted" : undefined}
                      onClick={() => setDeleting(category)}
                    >
                      <Trash2 />
                    </Button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {canEdit && categories && categories.length > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          The switch sets whether a new expense in the category repeats every month. Categories that
          have expenses cannot be deleted.
        </p>
      )}
      <CategoryFormDialog
        open={creating || editing !== null}
        category={editing ?? undefined}
        onClose={() => {
          setEditing(null);
          onCreatingChange(false);
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(next) => !next && setDeleting(null)}
        title={`Delete ${deleting?.name ?? "category"}?`}
        description="Nothing uses this category, so no expense is affected."
        confirmLabel="Delete"
        destructive
        onConfirm={confirmDelete}
      />
    </SectionCard>
  );
}
