"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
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
import {
  useAddJobPhoto,
  useCreateMaintenanceJob,
} from "@/features/maintenance/hooks/use-maintenance";
import { PRIORITY_LABELS } from "@/features/maintenance/lib/jobs";
import {
  MAINTENANCE_PRIORITIES,
  errorMessage,
  type Lease,
  type MaintenancePriority,
} from "@/lib/api";
import { toast } from "@/lib/toast";

export interface RequestFormProps {
  open: boolean;
  lease: Lease | null;
  onClose: () => void;
  onCreated?: (id: string) => void;
}

/** New maintenance request: what is wrong, how urgent, and photos from the camera. */
export function RequestForm({ open, lease, onClose, onCreated }: RequestFormProps) {
  const create = useCreateMaintenanceJob();
  const addPhoto = useAddJobPhoto();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<MaintenancePriority>("MEDIUM");
  const [photos, setPhotos] = useState<File[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  function reset() {
    setTitle("");
    setDescription("");
    setPriority("MEDIUM");
    setPhotos([]);
    setErrors({});
  }

  function close() {
    if (saving) return;
    reset();
    onClose();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (title.trim().length < 3) next.title = "Give the problem a short title";
    if (description.trim().length < 5) next.description = "Describe what is wrong";
    if (!lease) next.title = "You need an active lease to raise a request";
    setErrors(next);
    if (Object.keys(next).length > 0 || !lease) return;
    setSaving(true);
    try {
      const job = await create.mutateAsync({
        unitId: lease.unitId,
        title: title.trim(),
        description: description.trim(),
        priority,
      });
      let failed = 0;
      for (const file of photos) {
        const form = new FormData();
        form.append("file", file);
        try {
          await addPhoto.mutateAsync({ id: job.id, form });
        } catch {
          failed += 1;
        }
      }
      if (failed > 0) {
        toast.warning(
          "Request sent, some photos missing",
          `${failed} photo${failed === 1 ? "" : "s"} could not be uploaded. You can add them on the request.`,
        );
      } else {
        toast.success("Request sent", `${job.number} is with the office.`);
      }
      reset();
      onClose();
      onCreated?.(job.id);
    } catch (error) {
      toast.error("Request not sent", errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="md:max-w-lg">
        <DialogHeader>
          <DialogTitle>New maintenance request</DialogTitle>
          <DialogDescription>
            Tell us what needs fixing{lease ? ` in unit ${lease.unitNo}` : ""}. Photos help.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <FormField label="What is the problem?" htmlFor="req-title" error={errors.title} required>
            <Input
              id="req-title"
              value={title}
              placeholder="For example, kitchen tap is leaking"
              onChange={(e) => setTitle(e.target.value)}
            />
          </FormField>
          <FormField label="Details" htmlFor="req-desc" error={errors.description} required>
            <Textarea
              id="req-desc"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="text-base"
            />
          </FormField>
          <FormField label="How urgent is it?" htmlFor="req-priority">
            <NativeSelect
              id="req-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as MaintenancePriority)}
            >
              {MAINTENANCE_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABELS[p]}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Photos</p>
            <FileUpload
              files={photos}
              onChange={setPhotos}
              accept="image/*"
              capture="environment"
              multiple
            />
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={close} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="animate-spin" />}
              Send request
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
