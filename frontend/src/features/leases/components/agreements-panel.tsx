"use client";

import { useEffect, useState } from "react";
import { Download, ExternalLink, Eye, FileImage, FileText, Loader2, Upload } from "lucide-react";
import { toast } from "@/lib/toast";
import { DateText } from "@/components/common/date-text";
import { EmptyState } from "@/components/common/empty-state";
import { IconTile } from "@/components/common/icon-tile";
import { FormField } from "@/components/common/form-field";
import { SectionCard } from "@/components/common/section-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/input";
import {
  errorMessage,
  leasesApi,
  saveFile,
  type AgreementDocument,
  type DownloadedFile,
  type Id,
} from "@/lib/api";
import { useLeaseAgreements, useUploadAgreement } from "../hooks/use-leases";
import { AgreementPicker } from "./agreement-picker";

function formatSize(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isImage(contentType: string): boolean {
  return contentType.startsWith("image/");
}

/** Downloads the agreement with the session token and exposes it as an object URL. */
function useAgreementBlob(leaseId: Id, agreement: AgreementDocument | null) {
  const [state, setState] = useState<{
    key: string;
    file?: DownloadedFile;
    url?: string;
    error?: string;
  } | null>(null);

  useEffect(() => {
    if (!agreement) return;
    let cancelled = false;
    let objectUrl: string | undefined;
    leasesApi
      .downloadAgreement(leaseId, agreement.id)
      .then((file) => {
        if (cancelled) return;
        // The server decides the real type. Trust it over the stored name.
        objectUrl = URL.createObjectURL(file.blob);
        setState({ key: agreement.id, file, url: objectUrl });
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ key: agreement.id, error: errorMessage(error) });
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [leaseId, agreement]);

  return agreement && state?.key === agreement.id ? state : null;
}

function PreviewDialog({
  leaseId,
  agreement,
  onClose,
}: {
  leaseId: Id;
  agreement: AgreementDocument | null;
  onClose: () => void;
}) {
  const blob = useAgreementBlob(leaseId, agreement);
  const type = blob?.file?.blob.type || agreement?.file.contentType || "";

  return (
    <Dialog open={!!agreement} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="md:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="truncate pr-10">
            {agreement ? `Version ${agreement.version}: ${agreement.file.name}` : "Agreement"}
          </DialogTitle>
          <DialogDescription>Preview of the uploaded agreement.</DialogDescription>
        </DialogHeader>
        <div className="h-[55dvh] overflow-hidden rounded-xl border bg-muted md:h-[60dvh]">
          {!blob ? (
            <Skeleton className="size-full" />
          ) : blob.error ? (
            <p role="alert" className="p-4 text-sm text-danger-strong">
              {blob.error}
            </p>
          ) : isImage(type) ? (
            // eslint-disable-next-line @next/next/no-img-element -- blob URL, next/image cannot optimise it
            <img
              src={blob.url}
              alt={`Agreement version ${agreement?.version}`}
              className="size-full object-contain"
            />
          ) : type === "application/pdf" ? (
            <iframe
              src={blob.url}
              title={`Agreement version ${agreement?.version}`}
              className="size-full"
            />
          ) : (
            <p className="p-4 text-sm text-muted-foreground">
              This file type cannot be previewed. Download it to open it.
            </p>
          )}
        </div>
        {blob?.url && (
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => window.open(blob.url, "_blank", "noopener")}>
              <ExternalLink /> Open in a new tab
            </Button>
            <Button onClick={() => blob.file && saveFile(blob.file)}>
              <Download /> Download
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function UploadDialog({
  leaseId,
  nextVersion,
  open,
  onOpenChange,
}: {
  leaseId: Id;
  nextVersion: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const upload = useUploadAgreement();
  const [file, setFile] = useState<File | null>(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setFile(null);
      setNotes("");
      setError(null);
    }
  }, [open]);

  async function submit() {
    if (!file) {
      setError("Choose a file or take a photo first");
      return;
    }
    const form = new FormData();
    form.append("file", file);
    if (notes.trim()) form.append("notes", notes.trim());
    try {
      await upload.mutateAsync({ id: leaseId, form });
      toast.success("Agreement uploaded", `Version ${nextVersion} is now the latest.`);
      onOpenChange(false);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !upload.isPending && onOpenChange(next)}>
      <DialogContent className="md:max-w-lg">
        <DialogHeader>
          <DialogTitle>Upload agreement</DialogTitle>
          <DialogDescription>
            This is saved as version {nextVersion}. Earlier versions are kept.
          </DialogDescription>
        </DialogHeader>
        <AgreementPicker
          file={file}
          onChange={(next) => {
            setFile(next);
            setError(null);
          }}
        />
        <FormField label="Note" htmlFor="upload-notes" hint="Optional">
          <Textarea
            id="upload-notes"
            rows={2}
            maxLength={300}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="For example: renewal signed 02 Dec 2026"
          />
        </FormField>
        {error && (
          <p role="alert" className="text-sm text-danger-strong">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={upload.isPending}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={upload.isPending}>
            {upload.isPending && <Loader2 className="animate-spin" />}
            Upload
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Versioned agreement documents of a lease with upload, preview and download. */
export function AgreementsPanel({
  leaseId,
  canUpload,
  title = "Agreement documents",
  bare = false,
  uploadOpen,
  onUploadOpenChange,
}: {
  leaseId: Id;
  canUpload: boolean;
  title?: string;
  /** Skip the card chrome, for use inside another card. */
  bare?: boolean;
  /** Lets the parent open the upload dialog (the "Missing agreement" banner). */
  uploadOpen?: boolean;
  onUploadOpenChange?: (open: boolean) => void;
}) {
  const { data, isLoading } = useLeaseAgreements(leaseId);
  const [previewing, setPreviewing] = useState<AgreementDocument | null>(null);
  const [ownUploading, setOwnUploading] = useState(false);
  const uploading = uploadOpen ?? ownUploading;
  const setUploading = onUploadOpenChange ?? setOwnUploading;
  const [downloadingId, setDownloadingId] = useState<Id | null>(null);
  const agreements = data ?? [];
  const nextVersion = (agreements[0]?.version ?? 0) + 1;

  async function download(agreement: AgreementDocument) {
    setDownloadingId(agreement.id);
    try {
      saveFile(await leasesApi.downloadAgreement(leaseId, agreement.id));
    } catch (error) {
      toast.error("Agreement not uploaded", errorMessage(error));
    } finally {
      setDownloadingId(null);
    }
  }

  const uploadButton = canUpload && (
    <Button size="sm" variant="outline" onClick={() => setUploading(true)}>
      <Upload /> Upload
    </Button>
  );

  const list = isLoading ? (
    <div className="space-y-3">
      {[0, 1].map((i) => (
        <Skeleton key={i} className="h-24 w-full rounded-xl" />
      ))}
    </div>
  ) : agreements.length === 0 ? (
    <EmptyState
      icon={FileText}
      title="No agreement uploaded"
      description={
        canUpload
          ? "Upload the signed agreement as a PDF or a photo."
          : "No signed agreement has been uploaded yet."
      }
      className="py-8"
      action={
        canUpload ? (
          <Button onClick={() => setUploading(true)}>
            <Upload /> Upload agreement
          </Button>
        ) : undefined
      }
    />
  ) : (
    <ul className="space-y-3">
      {agreements.map((agreement, index) => (
        <li key={agreement.id} className="rounded-xl border p-3">
          <div className="flex items-start gap-3">
            <IconTile
              icon={isImage(agreement.file.contentType) ? FileImage : FileText}
              tone="purple"
              variant="soft"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold">Version {agreement.version}</p>
                {index === 0 && <Badge tone="green">Latest</Badge>}
              </div>
              <p className="truncate text-sm text-muted-foreground">{agreement.file.name}</p>
              <p className="text-xs text-muted-foreground">
                {formatSize(agreement.file.sizeBytes)} <span aria-hidden="true">/</span>{" "}
                {agreement.uploadedByName} <span aria-hidden="true">/</span>{" "}
                <DateText value={agreement.uploadedAt} />
              </p>
              {agreement.notes && <p className="mt-1 text-sm">{agreement.notes}</p>}
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="outline" size="sm" onClick={() => setPreviewing(agreement)}>
              <Eye /> Preview
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void download(agreement)}
              disabled={downloadingId === agreement.id}
            >
              {downloadingId === agreement.id ? <Loader2 className="animate-spin" /> : <Download />}
              Download
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      {bare ? (
        <div className="space-y-3">
          {agreements.length > 0 && <div className="flex justify-end">{uploadButton}</div>}
          {list}
        </div>
      ) : (
        <SectionCard title={title} action={agreements.length > 0 ? uploadButton : undefined}>
          {list}
        </SectionCard>
      )}
      <PreviewDialog leaseId={leaseId} agreement={previewing} onClose={() => setPreviewing(null)} />
      {canUpload && (
        <UploadDialog
          leaseId={leaseId}
          nextVersion={nextVersion}
          open={uploading}
          onOpenChange={setUploading}
        />
      )}
    </>
  );
}
