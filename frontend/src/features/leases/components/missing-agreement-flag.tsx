"use client";

import { useState } from "react";
import { FileWarning, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Lease } from "@/lib/api/types";
import { useAuth } from "@/lib/auth";
import { canUploadAgreement, isMissingAgreement } from "../lib/agreement";
import { UploadDialog } from "./agreements-panel";

/** Amber pill shown when a lease has no agreement on file. Renders nothing otherwise. */
export function MissingAgreementBadge({ lease }: { lease: Pick<Lease, "hasAgreement"> }) {
  if (!isMissingAgreement(lease)) return null;
  return (
    <Badge tone="amber">
      <FileWarning className="size-3.5" aria-hidden="true" /> Missing agreement
    </Badge>
  );
}

/**
 * The badge plus, for roles that may upload, a shortcut that opens the upload dialog in place.
 * Used in list rows, so clicks and keys stay inside and never open the row.
 */
export function MissingAgreementFlag({
  lease,
}: {
  lease: Pick<Lease, "id" | "unitNo" | "hasAgreement">;
}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  if (!isMissingAgreement(lease)) return null;
  return (
    <span
      className="inline-flex flex-wrap items-center gap-2"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <MissingAgreementBadge lease={lease} />
      {canUploadAgreement(user?.role) && (
        <>
          <Button
            size="sm"
            variant="outline"
            className="min-h-11 lg:min-h-8"
            onClick={() => setOpen(true)}
            aria-label={`Upload agreement for unit ${lease.unitNo}`}
          >
            <Upload /> Upload
          </Button>
          <UploadDialog leaseId={lease.id} nextVersion={1} open={open} onOpenChange={setOpen} />
        </>
      )}
    </span>
  );
}
