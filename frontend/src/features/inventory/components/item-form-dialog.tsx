"use client";

import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { FileUpload } from "@/components/common/file-upload";
import { FormField } from "@/components/common/form-field";
import { MoneyInput } from "@/components/common/money-input";
import { PhotoStrip } from "@/components/common/photo-strip";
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
import { INVENTORY_CATEGORIES, errorMessage, inventoryApi, type InventoryItem } from "@/lib/api";
import { applyFieldErrors } from "@/lib/forms";
import {
  useAddInventoryItemPhoto,
  useCreateInventoryItem,
  useUpdateInventoryItem,
} from "../hooks/use-inventory";
import { CATEGORY_LABELS } from "../lib/inventory";
import {
  itemFormDefaults,
  itemFormSchema,
  itemToFormValues,
  toItemRequest,
  type ItemFormValues,
} from "../schemas/item";
import { ConditionPicker } from "./condition-picker";

export interface ItemFormDialogProps {
  open: boolean;
  onClose: () => void;
  unitId: string;
  unitNo: string;
  /** The item being edited, or null to add one. */
  item: InventoryItem | null;
  /** Maintenance staff may update the condition, remarks and photos but not the item itself. */
  restricted?: boolean;
  onDelete?: (item: InventoryItem) => void;
}

/** Add or edit an inventory item. A bottom sheet on phones, a centred dialog from md. */
export function ItemFormDialog({
  open,
  onClose,
  unitId,
  unitNo,
  item,
  restricted = false,
  onDelete,
}: ItemFormDialogProps) {
  const createItem = useCreateInventoryItem();
  const updateItem = useUpdateInventoryItem();
  const addPhoto = useAddInventoryItemPhoto();
  const [newPhotos, setNewPhotos] = useState<File[]>([]);
  const editing = item !== null;

  const {
    register,
    handleSubmit,
    reset,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ItemFormValues>({
    resolver: zodResolver(itemFormSchema),
    defaultValues: itemFormDefaults,
  });

  useEffect(() => {
    if (!open) return;
    reset(item ? itemToFormValues(item) : itemFormDefaults);
    setNewPhotos([]);
  }, [open, item, reset]);

  async function onSubmit(values: ItemFormValues) {
    try {
      const request = toItemRequest(unitId, values);
      if (item) {
        const { unitId: _unit, ...patch } = request;
        void _unit;
        await updateItem.mutateAsync({
          id: item.id,
          body: restricted ? { condition: patch.condition, remarks: patch.remarks } : patch,
        });
        toast.success("Item updated", "The inventory item is saved.");
      } else {
        const created = await createItem.mutateAsync(request);
        let failed = 0;
        for (const file of newPhotos) {
          const form = new FormData();
          form.append("file", file);
          try {
            await inventoryApi.addPhoto(created.id, form);
          } catch {
            failed += 1;
          }
        }
        toast.success("Item added", `${created.name} added to unit ${unitNo}.`);
        if (failed > 0)
          toast.error(
            "Photos not uploaded",
            `${failed} photo${failed > 1 ? "s" : ""} could not be uploaded.`,
          );
      }
      onClose();
    } catch (error) {
      if (!applyFieldErrors(error, setError)) toast.error("Item not saved", errorMessage(error));
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !isSubmitting && onClose()}>
      <DialogContent className="md:max-w-xl">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit item" : "Add item"}</DialogTitle>
          <DialogDescription>
            {editing ? `${item.name}, unit ${unitNo}` : `New item for unit ${unitNo}`}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          {!restricted && (
            <>
              <FormField label="Name" htmlFor="item-name" error={errors.name?.message} required>
                <Input
                  id="item-name"
                  placeholder="Sofa set (3+1+1)"
                  autoComplete="off"
                  aria-invalid={!!errors.name}
                  {...register("name")}
                />
              </FormField>
              <div className="grid gap-4 md:grid-cols-2">
                <FormField
                  label="Category"
                  htmlFor="item-category"
                  error={errors.category?.message}
                >
                  <NativeSelect id="item-category" {...register("category")}>
                    {INVENTORY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </NativeSelect>
                </FormField>
                <FormField
                  label="Quantity"
                  htmlFor="item-quantity"
                  error={errors.quantity?.message}
                >
                  <Input
                    id="item-quantity"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    aria-invalid={!!errors.quantity}
                    {...register("quantity")}
                  />
                </FormField>
              </div>
            </>
          )}
          <div className="space-y-1.5">
            <p id="item-condition-label" className="text-sm font-medium">
              Condition
            </p>
            <Controller
              control={control}
              name="condition"
              render={({ field }) => (
                <ConditionPicker value={field.value} onChange={field.onChange} label="Condition" />
              )}
            />
          </div>
          {!restricted && (
            <FormField
              label="Replacement cost"
              htmlFor="item-cost"
              error={errors.replacementCost?.message}
              hint="For one unit. Used to suggest deductions at move-out."
              required
            >
              <MoneyInput
                id="item-cost"
                placeholder="0.00"
                aria-invalid={!!errors.replacementCost}
                {...register("replacementCost")}
              />
            </FormField>
          )}
          <FormField label="Remarks" htmlFor="item-remarks" error={errors.remarks?.message}>
            <Textarea
              id="item-remarks"
              rows={2}
              placeholder="Marks, serial number, anything worth noting"
              {...register("remarks")}
            />
          </FormField>
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Photos</p>
            {editing ? (
              <PhotoStrip
                photos={item.photos}
                canAdd
                onAdd={async (file) => {
                  const form = new FormData();
                  form.append("file", file);
                  await addPhoto.mutateAsync({ id: item.id, form });
                  toast.success("Photo added", "The photo is attached to this item.");
                }}
              />
            ) : (
              <FileUpload
                files={newPhotos}
                onChange={setNewPhotos}
                accept="image/*"
                capture="environment"
                maxSizeMb={10}
              />
            )}
          </div>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            {editing && !restricted && onDelete && (
              <Button
                type="button"
                variant="outline"
                className="text-danger-strong sm:mr-auto"
                onClick={() => onDelete(item)}
                disabled={isSubmitting}
              >
                <Trash2 /> Delete
              </Button>
            )}
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="animate-spin" />}
              {editing ? "Save changes" : "Add item"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
