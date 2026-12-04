"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, PenLine } from "lucide-react";
import { toast } from "@/lib/toast";
import { FormField } from "@/components/common/form-field";
import { SectionCard } from "@/components/common/section-card";
import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  errorMessage,
  type CreateSignatureRequest,
  type Signature,
  type SignerType,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/lib/utils/date";
import { signatureState } from "../lib/inspections";

const SIGNER_LABELS: Record<SignerType, string> = { TENANT: "Tenant", MANAGER: "Manager" };

export function SignDialog({
  open,
  signerType,
  defaultName,
  forTenantByStaff,
  onClose,
  onSign,
}: {
  open: boolean;
  signerType: SignerType;
  defaultName: string;
  /** Staff capturing the tenant's signature on their own device. */
  forTenantByStaff: boolean;
  onClose: () => void;
  onSign: (body: CreateSignatureRequest) => Promise<void>;
}) {
  const [name, setName] = useState(defaultName);
  const [image, setImage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName(defaultName);
      setImage(null);
    }
  }, [open, defaultName]);

  const nameOk = name.trim().length >= 2;

  async function submit() {
    if (!image || !nameOk) return;
    setSaving(true);
    try {
      await onSign({ signerType, signerName: name.trim(), imageDataUrl: image });
      onClose();
    } catch (error) {
      toast.error("Signature not saved", errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !saving && onClose()}>
      <DialogContent className="md:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {forTenantByStaff
              ? "Tenant signature"
              : `Sign as ${SIGNER_LABELS[signerType].toLowerCase()}`}
          </DialogTitle>
          <DialogDescription>
            {forTenantByStaff
              ? "Hand the device to the tenant and ask them to sign with a finger or stylus."
              : "Draw your signature with a finger, stylus or mouse."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <FormField label="Full name" htmlFor="signer-name" required>
            <Input
              id="signer-name"
              value={name}
              autoComplete="name"
              onChange={(e) => setName(e.target.value)}
            />
          </FormField>
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Signature</p>
            <SignaturePad onChange={setImage} label="Sign here" />
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="button" onClick={submit} disabled={!image || !nameOk || saving}>
              {saving && <Loader2 className="animate-spin" />}
              Confirm signature
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Slot({
  signerType,
  signature,
  canSign,
  forTenantByStaff,
  disabledReason,
  onStart,
}: {
  signerType: SignerType;
  signature: Signature | null;
  canSign: boolean;
  forTenantByStaff: boolean;
  disabledReason: string | null;
  onStart: () => void;
}) {
  const label = SIGNER_LABELS[signerType];
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col rounded-2xl border p-3",
        signature ? "bg-card" : "border-dashed bg-muted/40",
      )}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold">{label}</p>
        {signature && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-success-strong">
            <CheckCircle2 className="size-3.5" /> Signed
          </span>
        )}
      </div>
      {signature ? (
        <>
          <div className="flex h-24 items-center justify-center rounded-xl border bg-white p-1">
            {/* eslint-disable-next-line @next/next/no-img-element -- drawn data url, not optimisable */}
            <img
              src={signature.image.url}
              alt={`${label} signature of ${signature.signerName}`}
              className="max-h-full max-w-full object-contain"
            />
          </div>
          <p className="mt-2 truncate text-sm font-medium">{signature.signerName}</p>
          <p className="text-xs text-muted-foreground">{formatDateTime(signature.signedAt)}</p>
        </>
      ) : (
        <>
          <div className="flex h-24 items-center justify-center rounded-xl border border-dashed bg-card text-xs text-muted-foreground">
            Waiting for the {label.toLowerCase()}
          </div>
          {canSign ? (
            <Button className="mt-3 w-full" onClick={onStart}>
              <PenLine /> {forTenantByStaff ? "Sign for tenant" : `Sign as ${label.toLowerCase()}`}
            </Button>
          ) : (
            disabledReason && <p className="mt-2 text-xs text-muted-foreground">{disabledReason}</p>
          )}
        </>
      )}
    </div>
  );
}

export interface SignaturesCardProps {
  title?: string;
  signatures: readonly Signature[];
  /** Which parties the viewer may sign for. Empty for read-only roles. */
  allowed: readonly SignerType[];
  /** False while the record is not open for signing, with the reason shown under each slot. */
  open: boolean;
  closedReason?: string;
  defaultNames: Record<SignerType, string>;
  onSign: (body: CreateSignatureRequest) => Promise<void>;
  /** True when the viewer is staff, so the tenant slot reads "Sign for tenant". */
  staff: boolean;
  /** Renders without the card chrome, for use inside another card or the wizard. */
  bare?: boolean;
}

/** Tenant and manager signatures side by side, with a pad dialog for whoever may sign. */
export function SignaturesCard({
  title = "Signatures",
  signatures,
  allowed,
  open,
  closedReason,
  defaultNames,
  onSign,
  staff,
  bare = false,
}: SignaturesCardProps) {
  const state = signatureState(signatures);
  const [signing, setSigning] = useState<SignerType | null>(null);

  const slot = (type: SignerType, signature: Signature | null) => (
    <Slot
      key={type}
      signerType={type}
      signature={signature}
      canSign={open && allowed.includes(type)}
      forTenantByStaff={staff && type === "TENANT"}
      disabledReason={
        !open
          ? (closedReason ?? null)
          : allowed.length === 0
            ? "Only the tenant and the manager sign."
            : `Waiting for the ${SIGNER_LABELS[type].toLowerCase()} to sign.`
      }
      onStart={() => setSigning(type)}
    />
  );

  const body = (
    <>
      <div className="grid gap-3 md:grid-cols-2">
        {slot("TENANT", state.tenant)}
        {slot("MANAGER", state.manager)}
      </div>
      {signing && (
        <SignDialog
          open
          signerType={signing}
          defaultName={defaultNames[signing]}
          forTenantByStaff={staff && signing === "TENANT"}
          onClose={() => setSigning(null)}
          onSign={async (payload) => {
            await onSign(payload);
            toast.success(
              "Signature saved",
              `${SIGNER_LABELS[payload.signerType]} signature added.`,
            );
          }}
        />
      )}
    </>
  );

  return bare ? body : <SectionCard title={title}>{body}</SectionCard>;
}

/** Loaded on demand: the canvas code is only needed when someone actually signs. */
const SignaturePad = dynamic(
  () => import("@/components/common/signature-pad").then((m) => m.SignaturePad),
  { ssr: false, loading: () => <Skeleton className="h-40 w-full rounded-xl" /> },
);
