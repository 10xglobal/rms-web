"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, ClipboardCheck, Play, Printer, TriangleAlert, Wallet } from "lucide-react";
import { BackLink } from "@/components/common/back-link";
import { DateText } from "@/components/common/date-text";
import { EmptyState } from "@/components/common/empty-state";
import { KpiCard } from "@/components/common/kpi-card";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { PullToRefresh } from "@/components/common/pull-to-refresh";
import { SectionCard } from "@/components/common/section-card";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { inspectionsApi, type CreateSignatureRequest, type Id, type SignerType } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useInvalidate } from "@/lib/query/invalidate";
import { PdfButtons } from "@/features/billing/components/pdf-buttons";
import { useInspection, useSignInspection } from "../hooks/use-inventory";
import {
  INSPECTION_TYPE_LABELS,
  canInspect,
  isInProgress,
  signerTypesFor,
  summarizeLines,
} from "../lib/inspections";
import { ComparisonView } from "./comparison-view";
import { InspectionLinesView, InspectionSheet } from "./inspection-report";
import { InspectionWizard } from "./inspection-wizard";
import { SignaturesCard } from "./signatures-card";

/**
 * One inspection. In progress (for people who may inspect) it opens the step wizard. Otherwise it
 * is the read-only record: checklist, comparison for a move-out, signatures and print.
 */
export function InspectionDetail({ id }: { id: Id }) {
  const { user } = useAuth();
  const invalidate = useInvalidate();
  const { data: inspection, isLoading, isError } = useInspection(id);
  const sign = useSignInspection();
  const [wizard, setWizard] = useState<boolean | null>(null);

  const role = user?.role;
  const staff = role === "SUPER_ADMIN" || role === "MANAGER";
  // Inspectors land in the wizard. Once it has opened it stays until they leave, so the
  // signatures step survives the status change to COMPLETED.
  const autoOpen = !!inspection && isInProgress(inspection.status) && canInspect(role);
  useEffect(() => {
    if (autoOpen && wizard === null) setWizard(true);
  }, [autoOpen, wizard]);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }
  if (isError || !inspection) {
    return (
      <div>
        <BackLink href="/inventory?tab=inspections" label="Inspections" />
        <EmptyState
          icon={ClipboardCheck}
          tone="purple"
          title="Inspection not found"
          description="It may have been removed, or you may not have access to it."
        />
      </div>
    );
  }

  const inProgress = isInProgress(inspection.status);
  const moveOut = inspection.type === "MOVE_OUT";
  const showWizard = wizard ?? autoOpen;
  const summary = summarizeLines(inspection.lines, new Set());
  const signaturesOpen = inspection.status === "COMPLETED";

  async function onSign(body: CreateSignatureRequest) {
    await sign.mutateAsync({ id, body });
  }

  return (
    <PullToRefresh onRefresh={() => invalidate("inspections")}>
      {showWizard && <InspectionWizard inspection={inspection} onExit={() => setWizard(false)} />}
      <div className={showWizard ? "hidden print:block" : undefined}>
        <div className="print:hidden">
          <BackLink
            href="/inventory?tab=inspections"
            label={role === "TENANT" ? "Inspections" : "Inventory and inspections"}
          />
          <PageHeader
            title={INSPECTION_TYPE_LABELS[inspection.type]}
            badge={<StatusBadge status={inspection.status} />}
            description={`Unit ${inspection.unitNo}, ${inspection.tenantName}. Inspector ${inspection.inspectorName}.`}
            actions={
              inProgress && canInspect(role) ? (
                <Button onClick={() => setWizard(true)}>
                  <Play /> Continue inspection
                </Button>
              ) : undefined
            }
          />

          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <KpiCard
              label="Items"
              value={inspection.lines.length}
              icon={ClipboardCheck}
              tone="purple"
            />
            <KpiCard label="Flagged" value={summary.issues} icon={TriangleAlert} tone="red" />
            <KpiCard
              label="Date"
              value={<DateText value={inspection.date} />}
              icon={ClipboardCheck}
              tone="blue"
            />
            {moveOut ? (
              <KpiCard
                label="Deductions"
                value={<MoneyText cents={inspection.totalDeductionCents} />}
                icon={Wallet}
                tone="orange"
              />
            ) : (
              <KpiCard
                label="Signed by"
                value={`${inspection.signatures.length} of 2`}
                icon={ClipboardCheck}
                tone="green"
              />
            )}
          </div>

          {inspection.notes && (
            <p className="mb-4 rounded-xl bg-muted px-3 py-2.5 text-sm">{inspection.notes}</p>
          )}

          <div className="space-y-4">
            <Tabs defaultValue="checklist">
              {moveOut && (
                <TabsList className="mb-4">
                  <TabsTrigger value="checklist">Checklist</TabsTrigger>
                  <TabsTrigger value="comparison">Comparison</TabsTrigger>
                </TabsList>
              )}
              <TabsContent value="checklist">
                {inspection.lines.length === 0 ? (
                  <EmptyState
                    icon={ClipboardCheck}
                    tone="purple"
                    title="Nothing to check"
                    description="This unit has no inventory yet. Add items to the unit first."
                  />
                ) : (
                  <InspectionLinesView inspection={inspection} />
                )}
              </TabsContent>
              {moveOut && (
                <TabsContent value="comparison">
                  <ComparisonView
                    inspectionId={inspection.id}
                    lines={inspection.lines}
                    editable={staff && inspection.status !== "SIGNED"}
                  />
                </TabsContent>
              )}
            </Tabs>

            {!inProgress && (
              <SignaturesCard
                signatures={inspection.signatures}
                allowed={signerTypesFor(role)}
                open={signaturesOpen}
                closedReason="Signed and locked."
                defaultNames={
                  { TENANT: inspection.tenantName, MANAGER: user?.name ?? "" } satisfies Record<
                    SignerType,
                    string
                  >
                }
                staff={staff}
                onSign={onSign}
              />
            )}

            {moveOut && (
              <SectionCard title="Deposit settlement">
                <p className="mb-3 text-sm text-muted-foreground">
                  The damage charges from this inspection feed the deposit settlement.
                </p>
                <Button asChild variant="outline">
                  <Link href={`/settlements/${inspection.leaseId}`}>
                    Open the move-out and settlement <ArrowRight />
                  </Link>
                </Button>
              </SectionCard>
            )}

            <SectionCard title="Print and download">
              <div className="flex flex-wrap gap-2 *:flex-1 sm:*:flex-none">
                <Button variant="outline" onClick={() => window.print()}>
                  <Printer /> Print form
                </Button>
                <PdfButtons load={() => inspectionsApi.pdf(inspection.id)} />
              </div>
            </SectionCard>
          </div>
        </div>
      </div>
      <InspectionSheet inspection={inspection} />
    </PullToRefresh>
  );
}
