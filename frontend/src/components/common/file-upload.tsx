"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FileText, UploadCloud, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface FileUploadProps {
  files: File[];
  onChange: (files: File[]) => void;
  /** Same format as the input accept attribute, for example "image/*,.pdf". */
  accept?: string;
  multiple?: boolean;
  /** Opens the camera directly on phones. Use with accept="image/*" for inspection and job photos. */
  capture?: "environment" | "user";
  maxSizeMb?: number;
  className?: string;
}

function matchesAccept(file: File, accept?: string): boolean {
  if (!accept) return true;
  return accept
    .split(",")
    .map((rule) => rule.trim().toLowerCase())
    .some((rule) => {
      if (rule.startsWith(".")) return file.name.toLowerCase().endsWith(rule);
      if (rule.endsWith("/*")) return file.type.startsWith(rule.slice(0, -1));
      return file.type === rule;
    });
}

function formatSize(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Drag and drop file picker with image previews. Controlled by the parent. */
export function FileUpload({
  files,
  onChange,
  accept,
  multiple = true,
  capture,
  maxSizeMb = 10,
  className,
}: FileUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previews = useMemo(
    () => files.map((file) => (file.type.startsWith("image/") ? URL.createObjectURL(file) : null)),
    [files],
  );
  useEffect(() => () => previews.forEach((url) => url && URL.revokeObjectURL(url)), [previews]);

  function addFiles(incoming: FileList | File[]) {
    const accepted: File[] = [];
    let rejected: string | null = null;
    for (const file of Array.from(incoming)) {
      if (!matchesAccept(file, accept)) rejected = `${file.name} is not an accepted file type`;
      else if (file.size > maxSizeMb * 1024 * 1024)
        rejected = `${file.name} is larger than ${maxSizeMb} MB`;
      else accepted.push(file);
    }
    setError(rejected);
    if (accepted.length > 0) onChange(multiple ? [...files, ...accepted] : accepted.slice(0, 1));
  }

  return (
    <div className={cn("space-y-3", className)}>
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          addFiles(e.dataTransfer.files);
        }}
        className={cn(
          "flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
          dragging ? "border-info bg-info-soft" : "border-input bg-card hover:bg-muted/50",
        )}
      >
        <span className="flex size-11 items-center justify-center rounded-xl bg-info-soft text-info-strong">
          <UploadCloud className="size-5" />
        </span>
        <p className="text-sm font-medium">
          <span className="hidden md:inline">Drag and drop files here, or </span>
          <span className="text-info">{capture ? "Take a photo or browse" : "Browse files"}</span>
        </p>
        <p className="text-xs text-muted-foreground">Up to {maxSizeMb} MB each</p>
        <input
          ref={inputRef}
          type="file"
          hidden
          accept={accept}
          capture={capture}
          multiple={multiple}
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {error && <p className="text-xs text-danger-strong">{error}</p>}
      {files.length > 0 && (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${index}`}
              className="flex items-center gap-3 rounded-xl border bg-card p-2"
            >
              {previews[index] ? (
                // eslint-disable-next-line @next/next/no-img-element -- local blob preview, next/image cannot optimise it
                <img
                  src={previews[index]}
                  alt=""
                  className="size-11 shrink-0 rounded-lg object-cover"
                />
              ) : (
                <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <FileText className="size-5" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{file.name}</p>
                <p className="text-xs text-muted-foreground">{formatSize(file.size)}</p>
              </div>
              <button
                type="button"
                aria-label={`Remove ${file.name}`}
                onClick={() => onChange(files.filter((_, i) => i !== index))}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
