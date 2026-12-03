"use client";

import { useRef, useState } from "react";
import { Camera, ImagePlus, Loader2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { errorMessage, type FileRef } from "@/lib/api";
import { cn } from "@/lib/utils";

const MAX_MB = 10;

export interface PhotoStripProps {
  photos: readonly FileRef[];
  /** Shows the camera and gallery buttons. Choosing a file calls `onAdd` straight away. */
  canAdd?: boolean;
  /** Uploads one image. The strip shows a spinner until it settles and reports errors itself. */
  onAdd?: (file: File) => Promise<unknown>;
  /** Shown when there are no photos and the viewer cannot add any. */
  emptyText?: string;
  className?: string;
}

/**
 * Compact row of photo thumbnails with "Take photo" (opens the camera on phones) and "Upload"
 * buttons. Used for inventory items and inspection lines, where a photo is part of the record.
 */
export function PhotoStrip({
  photos,
  canAdd = false,
  onAdd,
  emptyText = "No photos",
  className,
}: PhotoStripProps) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(0);
  const [open, setOpen] = useState<FileRef | null>(null);

  async function upload(files: FileList | null) {
    if (!files || !onAdd) return;
    for (const file of Array.from(files)) {
      if (!file.type.startsWith("image/")) {
        toast.error("Not an image", `${file.name} is not an image file.`);
        continue;
      }
      if (file.size > MAX_MB * 1024 * 1024) {
        toast.error("Photo too large", `${file.name} is larger than ${MAX_MB} MB.`);
        continue;
      }
      setPending((n) => n + 1);
      try {
        await onAdd(file);
      } catch (error) {
        toast.error("Photo not added", errorMessage(error));
      } finally {
        setPending((n) => n - 1);
      }
    }
  }

  const input = (ref: React.RefObject<HTMLInputElement | null>, camera: boolean) => (
    <input
      ref={ref}
      type="file"
      hidden
      accept="image/*"
      capture={camera ? "environment" : undefined}
      multiple={!camera}
      data-testid={camera ? "photo-camera" : "photo-gallery"}
      onChange={(e) => {
        void upload(e.target.files);
        e.target.value = "";
      }}
    />
  );

  return (
    <div className={cn("space-y-2", className)}>
      {(photos.length > 0 || pending > 0) && (
        <ul className="flex flex-wrap gap-2">
          {photos.map((photo) => (
            <li key={photo.id}>
              <button
                type="button"
                onClick={() => setOpen(photo)}
                aria-label={`Open ${photo.name}`}
                className="block size-16 overflow-hidden rounded-xl border bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- signed API url, not optimisable */}
                <img src={photo.url} alt={photo.name} className="size-full object-cover" />
              </button>
            </li>
          ))}
          {pending > 0 && (
            <li
              aria-label="Uploading"
              className="flex size-16 items-center justify-center rounded-xl border border-dashed bg-muted"
            >
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </li>
          )}
        </ul>
      )}
      {photos.length === 0 && pending === 0 && !canAdd && (
        <p className="text-xs text-muted-foreground">{emptyText}</p>
      )}
      {canAdd && (
        <div className="flex flex-wrap gap-2">
          {input(cameraRef, true)}
          {input(galleryRef, false)}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending > 0}
            onClick={() => cameraRef.current?.click()}
          >
            <Camera /> Take photo
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label="Upload from gallery"
            disabled={pending > 0}
            onClick={() => galleryRef.current?.click()}
          >
            <ImagePlus /> Upload
          </Button>
        </div>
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
    </div>
  );
}
