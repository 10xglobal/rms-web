"use client";

import { useRef, useState } from "react";
import { Camera } from "lucide-react";
import { FileUpload } from "@/components/common/file-upload";
import { Button } from "@/components/ui/button";

const MAX_MB = 10;

/**
 * Picks one agreement file: a PDF or image from the device, or a photo taken with the phone
 * camera (a separate input with capture, so choosing a PDF is never forced into the camera).
 */
export function AgreementPicker({
  file,
  onChange,
}: {
  file: File | null;
  onChange: (file: File | null) => void;
}) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      <FileUpload
        files={file ? [file] : []}
        onChange={(files) => onChange(files[0] ?? null)}
        accept="application/pdf,image/*"
        multiple={false}
        maxSizeMb={MAX_MB}
      />
      <Button
        type="button"
        variant="outline"
        className="w-full lg:hidden"
        onClick={() => cameraRef.current?.click()}
      >
        <Camera /> Take a photo of the agreement
      </Button>
      <input
        ref={cameraRef}
        type="file"
        hidden
        accept="image/*"
        capture="environment"
        aria-label="Take a photo of the agreement"
        onChange={(e) => {
          const photo = e.target.files?.[0];
          e.target.value = "";
          if (!photo) return;
          if (photo.size > MAX_MB * 1024 * 1024) {
            setCameraError(`The photo is larger than ${MAX_MB} MB`);
            return;
          }
          setCameraError(null);
          onChange(photo);
        }}
      />
      {cameraError && <p className="text-xs text-danger-strong">{cameraError}</p>}
    </div>
  );
}
