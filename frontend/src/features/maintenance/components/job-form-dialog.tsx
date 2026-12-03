"use client";

import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { FileUpload } from "@/components/common/file-upload";
import { FormField } from "@/components/common/form-field";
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
import {
  MAINTENANCE_PRIORITIES,
  errorMessage,
  maintenanceApi,
  type MaintenanceJob,
} from "@/lib/api";
import { applyFieldErrors } from "@/lib/forms";
import { useUnits } from "@/features/units/hooks/use-units";
import { useCreateMaintenanceJob, useMaintenanceStaff } from "../hooks/use-maintenance";
import { PRIORITY_LABELS } from "../lib/jobs";
import {
  jobFormDefaults,
  jobFormSchema,
  toCreateJobRequest,
  type JobFormValues,
} from "../schemas/job";

export interface JobFormDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated?: (job: MaintenanceJob) => void;
}

/** Report a new job. A bottom sheet on phones, a centred dialog from md. Photos can use the camera. */
export function JobFormDialog({ open, onClose, onCreated }: JobFormDialogProps) {
  const units = useUnits();
  const staff = useMaintenanceStaff(open);
  const createJob = useCreateMaintenanceJob();
  const [photos, setPhotos] = useState<File[]>([]);

  const {
    register,
    handleSubmit,
    reset,
    control,
    setValue,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<JobFormValues>({
    resolver: zodResolver(jobFormSchema),
    defaultValues: jobFormDefaults,
  });

  // A cancelled form never leaks into the next one.
  useEffect(() => {
    if (!open) return;
    reset(jobFormDefaults);
    setPhotos([]);
  }, [open, reset]);

  const unitId = watch("unitId");
  const unit = units.data?.items.find((u) => u.id === unitId);
  const billable = !!unit?.currentLeaseId;

  async function onSubmit(values: JobFormValues) {
    try {
      const job = await createJob.mutateAsync(
        toCreateJobRequest({
          ...values,
          chargeableToTenant: billable && values.chargeableToTenant,
        }),
      );
      let failed = 0;
      for (const file of photos) {
        const form = new FormData();
        form.append("file", file);
        try {
          await maintenanceApi.addPhoto(job.id, form);
        } catch {
          failed += 1;
        }
      }
      toast.success("Job created", `Job ${job.number} was added.`);
      if (failed > 0)
        toast.error(
          "Photos not uploaded",
          `${failed} photo${failed > 1 ? "s" : ""} could not be uploaded.`,
        );
      onClose();
      onCreated?.(job);
    } catch (error) {
      if (!applyFieldErrors(error, setError)) toast.error("Job not saved", errorMessage(error));
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !isSubmitting && onClose()}>
      <DialogContent className="md:max-w-xl">
        <DialogHeader>
          <DialogTitle>New maintenance job</DialogTitle>
          <DialogDescription>
            Report a problem and, if you like, assign it right away.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <FormField label="Unit" htmlFor="job-unit" error={errors.unitId?.message} required>
            <NativeSelect id="job-unit" aria-invalid={!!errors.unitId} {...register("unitId")}>
              <option value="">Choose a unit</option>
              {units.data?.items.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.unitNo}
                  {u.currentTenantName ? ` (${u.currentTenantName})` : ""}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <FormField label="Title" htmlFor="job-title" error={errors.title?.message} required>
            <Input
              id="job-title"
              placeholder="Leaking kitchen tap"
              autoComplete="off"
              aria-invalid={!!errors.title}
              {...register("title")}
            />
          </FormField>
          <FormField
            label="Description"
            htmlFor="job-description"
            error={errors.description?.message}
            required
          >
            <Textarea
              id="job-description"
              rows={3}
              placeholder="What is wrong and where"
              aria-invalid={!!errors.description}
              {...register("description")}
            />
          </FormField>
          <div className="grid gap-4 md:grid-cols-2">
            <FormField label="Priority" htmlFor="job-priority" error={errors.priority?.message}>
              <NativeSelect id="job-priority" {...register("priority")}>
                {MAINTENANCE_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABELS[p]}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <FormField label="Assign to" htmlFor="job-assignee" hint="Optional">
              <NativeSelect id="job-assignee" {...register("assignedToId")}>
                <option value="">Not assigned yet</option>
                {staff.data?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
          </div>
          <div className="flex items-center justify-between gap-4 rounded-xl border p-3">
            <div className="min-w-0">
              <p id="job-chargeable-label" className="text-sm font-medium">
                Chargeable to tenant
              </p>
              <p className="text-xs text-muted-foreground">
                {unitId && !billable
                  ? "This unit has no active tenant, so it cannot be billed."
                  : "The tenant is invoiced for the labour and material."}
              </p>
            </div>
            <Controller
              control={control}
              name="chargeableToTenant"
              render={({ field }) => (
                <Switch
                  aria-labelledby="job-chargeable-label"
                  checked={billable && field.value}
                  disabled={!billable}
                  onCheckedChange={(checked) => setValue("chargeableToTenant", checked)}
                />
              )}
            />
          </div>
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Photos</p>
            <FileUpload
              files={photos}
              onChange={setPhotos}
              accept="image/*"
              capture="environment"
              maxSizeMb={10}
            />
          </div>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="animate-spin" />}
              Create job
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
