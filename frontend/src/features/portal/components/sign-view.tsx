"use client";

import { useState } from "react";
import { CheckCircle2, ClipboardCheck, Handshake } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { SignDialog } from "@/features/inventory/components/signatures-card";
import { useSignInspection } from "@/features/inventory/hooks/use-inventory";
import { useSignSettlement } from "@/features/settlements/hooks/use-settlements";
import { inspectionsApi, settlementsApi, type CreateSignatureRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toast } from "@/lib/toast";
import { formatDate } from "@/lib/utils";
import { usePendingSignatures, type PendingSignature } from "../hooks/use-portal";
import { DownloadButton } from "./download-button";
import { PortalRow } from "./portal-parts";

/** Inspections and settlement statements that wait for the tenant signature. */
export function SignView() {
  const { user } = useAuth();
  const { items, isLoading } = usePendingSignatures();
  const signInspection = useSignInspection();
  const signSettlement = useSignSettlement();
  const [signing, setSigning] = useState<PendingSignature | null>(null);

  async function onSign(body: CreateSignatureRequest) {
    if (!signing) return;
    if (signing.kind === "INSPECTION") await signInspection.mutateAsync({ id: signing.id, body });
    else await signSettlement.mutateAsync({ id: signing.id, body });
    toast.success("Signature saved", `${signing.title} signed.`);
  }

  return (
    <>
      <PageHeader title="Sign" description="Read each document, then sign it with your finger." />
      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 2 }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            icon={CheckCircle2}
            tone="green"
            title="Nothing to sign"
            description="When an inspection or settlement is ready for your signature it will show up here."
          />
        </Card>
      ) : (
        <ul className="space-y-3 md:grid md:grid-cols-2 md:gap-3 md:space-y-0">
          {items.map((p) => (
            <li key={`${p.kind}-${p.id}`}>
              <Card className="space-y-3 p-3">
                <PortalRow
                  icon={p.kind === "INSPECTION" ? ClipboardCheck : Handshake}
                  tone="amber"
                  title={p.title}
                  subtitle={formatDate(p.date)}
                  className="border-0 bg-transparent p-0 shadow-none"
                />
                <p className="text-sm text-muted-foreground">{p.description}</p>
                <div className="flex gap-2">
                  <DownloadButton
                    label={`Download ${p.title}`}
                    load={() =>
                      p.kind === "INSPECTION"
                        ? inspectionsApi.pdf(p.id)
                        : settlementsApi.statementPdf(p.id)
                    }
                  />
                  <Button className="min-h-11 flex-1" onClick={() => setSigning(p)}>
                    Review and sign
                  </Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {signing && (
        <SignDialog
          open
          signerType="TENANT"
          defaultName={user?.name ?? ""}
          forTenantByStaff={false}
          onClose={() => setSigning(null)}
          onSign={onSign}
        />
      )}
    </>
  );
}
