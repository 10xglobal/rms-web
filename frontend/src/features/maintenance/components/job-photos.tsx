"use client";

import { useRef, useState } from "react";
import { Camera, ImagePlus, Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { EmptyState } from "@/components/common/empty-state";
import { SectionCard } from "@/components/common/section-card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { errorMessage, type FileRef, type MaintenanceJobDetail } from "@/lib/api";
import { useAddJobPhoto } from "../hooks/use-maintenance";

const MAX_MB = 10;

/** Photos of the problem and the finished work. Choosing a file uploads it straight away. */
export function JobPhotos({ job, canAdd }: { job: MaintenanceJobDetail; canAdd: boolean }) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const addPhoto = useAddJobPhoto();
  const [pending, setPending] = useState(0);
  const [open, setOpen] = useState<FileRef | null>(null);

  async function upload(files: FileList | null) {
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      if (!file.type.startsWith("image/")) {
        toast.error("Not an image", `${file.name} is not an image file.`);
        continue;
      }
      if (file.size > MAX_MB * 1024 * 1024) {
        toast.error("Photo too large", `${file.name} is larger than ${MAX_MB} MB.`);
        continue;
      }
      const form = new FormData();
      form.append("file", file);
      setPending((n) => n + 1);
      try {
        await addPhoto.mutateAsync({ id: job.id, form });
        toast.success("Photo added", "The photo is attached to the job.");
      } catch (error) {
        toast.error("Photo not added", errorMessage(error));
      } finally {
        setPending((n) => n - 1);
      }
    }
  }

  const input = (ref: React.RefObject<HTMLInputElement | null>, capture: boolean) => (
    <input
      ref={ref}
      type="file"
      hidden
      accept="image/*"
      capture={capture ? "environment" : undefined}
      multiple={!capture}
      data-testid={capture ? "photo-camera" : "photo-gallery"}
      onChange={(e) => {
        void upload(e.target.files);
        e.target.value = "";
      }}
    />
  );

  return (
    <SectionCard
      title={`Photos${job.photos.length ? ` (${job.photos.length})` : ""}`}
      action={
        canAdd && (
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={pending > 0}
              onClick={() => cameraRef.current?.click()}
            >
              {pending > 0 ? <Loader2 className="animate-spin" /> : <Camera />} Take photo
            </Button>
            <Button
              size="sm"
              variant="outline"
              aria-label="Upload from gallery"
              disabled={pending > 0}
              className="min-w-11"
              onClick={() => galleryRef.current?.click()}
            >
              <ImagePlus /> <span className="hidden sm:inline">Upload</span>
            </Button>
          </div>
        )
      }
    >
      {canAdd && input(cameraRef, true)}
      {canAdd && input(galleryRef, false)}
      {job.photos.length === 0 ? (
        <EmptyState
          icon={Camera}
          tone="purple"
          title="No photos yet"
          description={
            canAdd
              ? "Take a photo of the problem, and another when the work is done."
              : "Photos of the problem and the finished work appear here."
          }
          className="py-6"
        />
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4">
          {job.photos.map((photo) => (
            <li key={photo.id}>
              <button
                type="button"
                onClick={() => setOpen(photo)}
                aria-label={`Open ${photo.name}`}
                className="block aspect-square w-full overflow-hidden rounded-xl border bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- signed API url, not optimisable */}
                <img src={photo.url} alt={photo.name} className="size-full object-cover" />
              </button>
            </li>
          ))}
          {pending > 0 && (
            <li
              aria-label="Uploading"
              className="flex aspect-square items-center justify-center rounded-xl border border-dashed bg-muted"
            >
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </li>
          )}
        </ul>
      )}
      <Dialog open={open !== null} onOpenChange={(next) => !next && setOpen(null)}>
        <DialogContent className="md:max-w-3xl">
          <DialogTitle className="truncate pr-8 text-base">{open?.name}</DialogTitle>
          <DialogDescription className="sr-only">Full size photo</DialogDescription>
          {open && (
            // eslint-disable-next-line @next/next/no-img-element -- signed API url, not optimisable
            <img
              src={open.url}
              alt={open.name}
              className="max-h-[70dvh] w-full rounded-xl object-contain"
            />
          )}
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}
