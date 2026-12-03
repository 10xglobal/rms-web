"use client";

import { useState } from "react";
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
import { NativeSelect } from "@/components/ui/native-select";
import { errorMessage, type MaintenanceJob } from "@/lib/api";
import { useMaintenanceStaff, useUpdateMaintenanceJob } from "../hooks/use-maintenance";

/** Pick who works on the job. Assigning a reported job moves it to Assigned. */
export function AssignDialog({
  job,
  open,
  onClose,
}: {
  job: MaintenanceJob;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      {open && <AssignForm job={job} onClose={onClose} />}
    </Dialog>
  );
}

function AssignForm({ job, onClose }: { job: MaintenanceJob; onClose: () => void }) {
  const staff = useMaintenanceStaff();
  const update = useUpdateMaintenanceJob();
  const [assignee, setAssignee] = useState(job.assignedToId ?? "");
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!assignee) {
      setError("Choose who will do the work");
      return;
    }
    try {
      await update.mutateAsync({ id: job.id, body: { assignedToId: assignee } });
      toast.success("Job assigned", "The assignee can see it now.");
      onClose();
    } catch (e) {
      toast.error("Job not assigned", errorMessage(e));
    }
  }

  return (
    <DialogContent className="md:max-w-md">
      <form onSubmit={submit} noValidate className="grid gap-4">
        <DialogHeader>
          <DialogTitle>{job.assignedToId ? "Reassign job" : "Assign job"}</DialogTitle>
          <DialogDescription>
            {job.number}, {job.title}
          </DialogDescription>
        </DialogHeader>
        <FormField
          label="Maintenance staff"
          htmlFor="assign-staff"
          error={error ?? undefined}
          required
        >
          <NativeSelect
            id="assign-staff"
            value={assignee}
            onChange={(e) => {
              setAssignee(e.target.value);
              setError(null);
            }}
          >
            <option value="">Choose a person</option>
            {staff.data?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={update.isPending}>
            Cancel
          </Button>
          <Button type="submit" disabled={update.isPending}>
            {update.isPending && <Loader2 className="animate-spin" />}
            Assign
          </Button>
        </div>
      </form>
    </DialogContent>
  );
}
