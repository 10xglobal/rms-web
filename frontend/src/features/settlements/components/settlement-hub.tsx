"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ClipboardCheck,
  Calculator,
  Handshake,
  Loader2,
  PenLine,
  Play,
  Printer,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { BackLink } from "@/components/common/back-link";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { DateText } from "@/components/common/date-text";
import { EmptyState } from "@/components/common/empty-state";
import { StickyActionBar } from "@/components/common/fab";
import { InfoList } from "@/components/common/info-list";
import { MoneyText } from "@/components/common/money-text";
import { PageHeader } from "@/components/common/page-header";
import { PullToRefresh } from "@/components/common/pull-to-refresh";
import { SectionCard } from "@/components/common/section-card";
import { StatusBadge } from "@/components/common/status-badge";
import { MOVE_OUT_STEPS, StepPipeline } from "@/components/common/step-pipeline";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  errorMessage,
  settlementsApi,
  type CreateSignatureRequest,
  type Id,
  type SignerType,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatMoney } from "@/lib/utils";
import { useInvalidate } from "@/lib/query/invalidate";
import { PdfButtons } from "@/features/billing/components/pdf-buttons";
import { ComparisonView } from "@/features/inventory/components/comparison-view";
import { InspectionFormDialog } from "@/features/inventory/components/inspection-form-dialog";
import { SignaturesCard } from "@/features/inventory/components/signatures-card";
import {
  useInspection,
  useInspections,
  useSignInspection,
} from "@/features/inventory/hooks/use-inventory";
import {
  INSPECTION_TYPE_SHORT,
  signatureState,
  signerTypesFor,
} from "@/features/inventory/lib/inspections";
import { useLease } from "@/features/leases/hooks/use-leases";
import {
  useApproveSettlement,
  useCalculateSettlement,
  useCompleteSettlement,
  useSettlement,
  useSettlements,
  useSignSettlement,
} from "../hooks/use-settlements";
import {
  describeOutcome,
  isOpen,
  moveOutStep,
  nextAction,
  type NextAction,
} from "../lib/settlement";
import { SettlementBreakdown } from "./settlement-breakdown";
import { SettlementStatement } from "./settlement-statement";

function scrollTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/**
 * Everything about one move-out in one place: the five step pipeline, the move-out inspection,
 * the comparison with editable deductions, the settlement formula, signatures and approval.
 * Keyed by lease, because the settlement does not exist until it has been calculated.
 */
export function SettlementHub({ leaseId }: { leaseId: Id }) {
  const router = useRouter();
  const { user } = useAuth();
  const invalidate = useInvalidate();
  const role = user?.role;
  const staff = role === "SUPER_ADMIN" || role === "MANAGER";

  const lease = useLease(leaseId);
  const inspections = useInspections({ leaseId, type: "MOVE_OUT", sort: "-date" });
  const moveOutId = inspections.data?.items[0]?.id;
  const inspection = useInspection(moveOutId);
  const settlements = useSettlements({ leaseId });
  const settlementId = settlements.data?.items[0]?.id;
  const settlementQuery = useSettlement(settlementId);

  const calculate = useCalculateSettlement();
  const signSettlement = useSignSettlement();
  const signInspection = useSignInspection();
  const approve = useApproveSettlement();
  const complete = useCompleteSettlement();

  const [starting, setStarting] = useState(false);
  const [approving, setApproving] = useState(false);

  const settlement = settlementQuery.data ?? null;
  const detail = inspection.data ?? null;
  const loading =
    lease.isLoading || inspections.isLoading || settlements.isLoading || inspection.isLoading;

  if (loading || (settlementId && settlementQuery.isLoading)) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }
  if (!lease.data) {
    return (
      <div>
        <BackLink href="/settlements" label="Settlements" />
        <EmptyState
          icon={Handshake}
          tone="green"
          title="Lease not found"
          description="It may have been removed, or you may not have access to it."
        />
      </div>
    );
  }

  const leaseData = lease.data;
  const inspectionSigs = signatureState(detail?.signatures ?? []);
  const settlementSigs = signatureState(settlement?.signatures ?? []);
  const moving = leaseData.status === "MOVE_OUT";
  const step = moveOutStep({
    leaseStatus: leaseData.status,
    inspection: detail ? { status: detail.status } : null,
    settlement: settlement
      ? { status: settlement.status, signatureCount: settlement.signatures.length }
      : null,
  });
  const action = nextAction({
    role,
    leaseStatus: leaseData.status,
    inspection: detail
      ? {
          status: detail.status,
          tenantSigned: inspectionSigs.tenant !== null,
          managerSigned: inspectionSigs.manager !== null,
        }
      : null,
    settlement: settlement
      ? {
          status: settlement.status,
          tenantSigned: settlementSigs.tenant !== null,
          managerSigned: settlementSigs.manager !== null,
        }
      : null,
  });

  const outcome = settlement ? describeOutcome(settlement.refundCents) : null;
  const completed = settlement?.status === "COMPLETED";
  const nothing = !moving && !settlement && !detail;

  async function run<T>(work: () => Promise<T>, success: string, detail: string): Promise<boolean> {
    try {
      await work();
      toast.success(success, detail);
      return true;
    } catch (error) {
      toast.error("Settlement not updated", errorMessage(error));
      return false;
    }
  }

  const onCalculate = () =>
    run(
      () => calculate.mutateAsync(leaseId),
      settlement ? "Settlement recalculated" : "Settlement calculated",
      "The refund or balance due is up to date.",
    );

  async function onApprove() {
    if (!settlement) return;
    // Approval closes the lease: approve, then complete in one go.
    try {
      await approve.mutateAsync(settlement.id);
    } catch (error) {
      toast.error("Settlement not approved", errorMessage(error));
      return;
    }
    try {
      await complete.mutateAsync(settlement.id);
      toast.success(
        "Settlement approved",
        `The lease is closed and unit ${leaseData.unitNo} is vacant.`,
      );
    } catch (error) {
      toast.error(
        "Approved, lease still open",
        `The lease could not be closed yet: ${errorMessage(error)}`,
      );
    }
  }

  const onCompleteOnly = () =>
    run(
      () => complete.mutateAsync(settlement?.id as Id),
      "Lease closed",
      `Unit ${leaseData.unitNo} is now vacant.`,
    );

  const names: Record<SignerType, string> = {
    TENANT: leaseData.tenantName,
    MANAGER: user?.name ?? "",
  };
  const busy = calculate.isPending || approve.isPending || complete.isPending;

  function primary(a: NextAction) {
    switch (a) {
      case "START_INSPECTION":
        return (
          <Button onClick={() => setStarting(true)}>
            <Play /> Start move-out inspection
          </Button>
        );
      case "CONTINUE_INSPECTION":
        return (
          <Button asChild>
            <Link href={`/inventory/inspections/${detail?.id}`}>
              <Play /> Continue inspection
            </Link>
          </Button>
        );
      case "SIGN_INSPECTION":
        return (
          <Button onClick={() => scrollTo("inspection-signatures")}>
            <PenLine /> Sign the inspection
          </Button>
        );
      case "CALCULATE":
        return (
          <Button onClick={() => void onCalculate()} disabled={busy}>
            {calculate.isPending ? <Loader2 className="animate-spin" /> : <Calculator />}
            Calculate settlement
          </Button>
        );
      case "SIGN_SETTLEMENT":
        return (
          <Button onClick={() => scrollTo("settlement-signatures")}>
            <PenLine /> Sign the settlement
          </Button>
        );
      case "APPROVE":
        return (
          <Button variant="accent" onClick={() => setApproving(true)} disabled={busy}>
            <ShieldCheck /> Approve settlement
          </Button>
        );
      case "COMPLETE":
        return (
          <Button onClick={() => void onCompleteOnly()} disabled={busy}>
            {complete.isPending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
            Complete and close lease
          </Button>
        );
      case "PRINT":
        return (
          <Button variant="outline" onClick={() => window.print()}>
            <Printer /> Print statement
          </Button>
        );
      default:
        return null;
    }
  }

  return (
    <PullToRefresh onRefresh={() => invalidate("inspections", "settlements", "leases")}>
      <div className="print:hidden">
        <BackLink href="/settlements" label="Settlements" />
        <PageHeader
          title={`Move-out, unit ${leaseData.unitNo}`}
          badge={<StatusBadge status={leaseData.status} />}
          description={leaseData.tenantName}
        />

        {nothing ? (
          <EmptyState
            icon={Handshake}
            tone="green"
            title="This lease is not moving out"
            description="Terminate the lease first. The move-out inspection and the deposit settlement follow."
            action={
              <Button asChild variant="outline">
                <Link href={`/leases/${leaseData.id}`}>Open the lease</Link>
              </Button>
            }
          />
        ) : (
          <div className="space-y-4">
            <SectionCard title="Progress">
              <StepPipeline steps={MOVE_OUT_STEPS} current={step} />
            </SectionCard>

            {completed && outcome && (
              <div
                role="status"
                className="flex items-start gap-3 rounded-2xl bg-success-soft p-4 text-success-strong"
              >
                <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
                <div className="text-sm">
                  <p className="font-semibold">
                    Settled. The lease is closed and unit {leaseData.unitNo} is vacant.
                  </p>
                  <p>
                    {outcome.outcome === "REFUND" && (
                      <>
                        Refund of <MoneyText cents={outcome.amountCents} /> is due to the tenant.
                      </>
                    )}
                    {outcome.outcome === "BALANCE_DUE" && (
                      <>
                        Balance of <MoneyText cents={outcome.amountCents} /> stays on the tenant
                        ledger to be collected.
                      </>
                    )}
                    {outcome.outcome === "NIL" && "The deposit covered everything, nothing is due."}
                  </p>
                </div>
              </div>
            )}

            <SectionCard title="Lease">
              <InfoList
                items={[
                  { label: "Unit", value: leaseData.unitNo },
                  { label: "Tenant", value: leaseData.tenantName },
                  { label: "Deposit held", value: <MoneyText cents={leaseData.depositCents} /> },
                  {
                    label: "Move-out date",
                    value: leaseData.moveOutDate ? (
                      <DateText value={leaseData.moveOutDate} />
                    ) : null,
                  },
                  { label: "Lease ends", value: <DateText value={leaseData.endDate} /> },
                  {
                    label: "Monthly rent",
                    value: <MoneyText cents={leaseData.monthlyRentCents} />,
                  },
                ]}
              />
            </SectionCard>

            <SectionCard
              title="Move-out inspection"
              action={detail && <StatusBadge status={detail.status} />}
            >
              {detail ? (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    {INSPECTION_TYPE_SHORT[detail.type]} inspection on{" "}
                    <DateText value={detail.date} /> by {detail.inspectorName}.{" "}
                    {detail.lines.length} items.
                  </p>
                  <Button asChild variant="outline">
                    <Link href={`/inventory/inspections/${detail.id}`}>
                      <ClipboardCheck /> Open the inspection
                    </Link>
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    {staff
                      ? "Walk through the unit with the tenant. The checklist starts from what the move-in found."
                      : "The manager has not started the move-out inspection yet."}
                  </p>
                  {staff && moving && (
                    <Button onClick={() => setStarting(true)}>
                      <Play /> Start move-out inspection
                    </Button>
                  )}
                </div>
              )}
            </SectionCard>

            {detail && detail.status !== "SCHEDULED" && detail.status !== "IN_PROGRESS" && (
              <SectionCard title="Comparison and deductions">
                <p className="mb-4 text-sm text-muted-foreground">
                  {staff && detail.status !== "SIGNED"
                    ? "Check what changed since move-in. Change a deduction to overrule the suggestion, it is locked once the inspection is signed."
                    : "What changed since move-in and what is charged for it."}
                </p>
                <ComparisonView
                  inspectionId={detail.id}
                  lines={detail.lines}
                  editable={staff && detail.status !== "SIGNED"}
                />
              </SectionCard>
            )}

            {detail && detail.status !== "SCHEDULED" && detail.status !== "IN_PROGRESS" && (
              <div id="inspection-signatures" className="scroll-mt-20">
                <SignaturesCard
                  title="Inspection signatures"
                  signatures={detail.signatures}
                  allowed={signerTypesFor(role)}
                  open={detail.status === "COMPLETED"}
                  closedReason="Signed and locked."
                  defaultNames={names}
                  staff={staff}
                  onSign={async (body: CreateSignatureRequest) => {
                    await signInspection.mutateAsync({ id: detail.id, body });
                  }}
                />
              </div>
            )}

            <SectionCard
              title="Deposit settlement"
              action={settlement && <StatusBadge status={settlement.status} />}
            >
              {settlement ? (
                <div className="space-y-4">
                  <SettlementBreakdown settlement={settlement} />
                  {staff && isOpen(settlement) && (
                    <Button variant="outline" onClick={() => void onCalculate()} disabled={busy}>
                      {calculate.isPending ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                      Recalculate
                    </Button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    {detail?.status === "SIGNED"
                      ? staff
                        ? "The inspection is signed. Calculate the settlement from the lease ledger and the damage charges."
                        : "The manager will calculate the settlement."
                      : "The settlement is calculated once the move-out inspection is completed and signed by both parties."}
                  </p>
                  {staff && detail?.status === "SIGNED" && (
                    <Button onClick={() => void onCalculate()} disabled={busy}>
                      {calculate.isPending ? <Loader2 className="animate-spin" /> : <Calculator />}
                      Calculate settlement
                    </Button>
                  )}
                </div>
              )}
            </SectionCard>

            {settlement && (
              <div id="settlement-signatures" className="scroll-mt-20">
                <SignaturesCard
                  title="Settlement signatures"
                  signatures={settlement.signatures}
                  allowed={signerTypesFor(role)}
                  open={isOpen(settlement)}
                  closedReason="Approved and locked."
                  defaultNames={names}
                  staff={staff}
                  onSign={async (body: CreateSignatureRequest) => {
                    await signSettlement.mutateAsync({ id: settlement.id, body });
                  }}
                />
              </div>
            )}

            {settlement && (
              <SectionCard title="Approval">
                {settlement.approvedAt ? (
                  <p className="text-sm">
                    Approved by <strong>{settlement.approvedByName}</strong> on{" "}
                    <DateText value={settlement.approvedAt} />.
                    {settlement.status === "APPROVED" &&
                      " The lease is not closed yet, complete the settlement to close it."}
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {settlement.status === "PENDING_APPROVAL"
                      ? staff
                        ? "Both parties have signed. Approve to close the lease and free the unit."
                        : "Both parties have signed. Waiting for the manager to approve."
                      : "The tenant and the manager sign first, then the manager approves."}
                  </p>
                )}
                {staff && settlement.status === "PENDING_APPROVAL" && (
                  <Button
                    className="mt-3"
                    variant="accent"
                    onClick={() => setApproving(true)}
                    disabled={busy}
                  >
                    <ShieldCheck /> Approve settlement
                  </Button>
                )}
                {settlement.status === "APPROVED" && (staff || role === "ACCOUNTANT") && (
                  <Button className="mt-3" onClick={() => void onCompleteOnly()} disabled={busy}>
                    <CheckCircle2 /> Complete and close lease
                  </Button>
                )}
              </SectionCard>
            )}

            {settlement && (
              <SectionCard title="Final statement">
                <div className="flex flex-wrap gap-2 *:flex-1 sm:*:flex-none">
                  <Button variant="outline" onClick={() => window.print()}>
                    <Printer /> Print statement
                  </Button>
                  <PdfButtons load={() => settlementsApi.statementPdf(settlement.id)} />
                </div>
              </SectionCard>
            )}

            {action && action !== "PRINT" && <StickyActionBar>{primary(action)}</StickyActionBar>}
          </div>
        )}
      </div>

      {settlement && <SettlementStatement settlement={settlement} />}

      {staff && (
        <InspectionFormDialog
          open={starting}
          onClose={() => setStarting(false)}
          defaultType="MOVE_OUT"
          defaultLeaseId={leaseId}
          lockType
          onCreated={(created) => {
            router.push(`/inventory/inspections/${created.id}`);
          }}
        />
      )}
      <ConfirmDialog
        open={approving}
        onOpenChange={setApproving}
        title="Approve this settlement?"
        description={
          outcome
            ? `${outcome.label}: ${formatMoney(outcome.amountCents)}. The lease closes, the unit becomes vacant and the tenant becomes a former tenant. This cannot be undone.`
            : undefined
        }
        confirmLabel="Approve and close lease"
        onConfirm={onApprove}
      />
    </PullToRefresh>
  );
}
