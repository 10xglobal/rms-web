"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { ArrowLeft, CheckCircle2, Loader2, Receipt, Search, Users, X } from "lucide-react";
import { toast } from "@/lib/toast";
import { DateText } from "@/components/common/date-text";
import { EmptyState } from "@/components/common/empty-state";
import { StickyActionBar } from "@/components/common/fab";
import { FormField } from "@/components/common/form-field";
import { MoneyInput } from "@/components/common/money-input";
import { MoneyText } from "@/components/common/money-text";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  errorMessage,
  type CreatePaymentResponse,
  type Id,
  type Lease,
  type OutstandingCharge,
  type PaymentMethod,
} from "@/lib/api";
import { cn, formatCentsPlain, formatMoney, parseMoneyToCents, toIsoDate } from "@/lib/utils";
import { useToastBelow } from "@/lib/use-toast-below";
import { useLeases } from "@/features/leases/hooks/use-leases";
import { useCreatePayment, useOutstandingCharges } from "../hooks/use-payments";
import {
  autoAllocate,
  chargeKey,
  evaluateManual,
  inputsFromPreview,
  toManualAllocations,
  totalOutstanding,
} from "../lib/allocation";
import { METHOD_LABELS, RECORDABLE_METHODS, REFERENCE_REQUIRED } from "../lib/labels";
import { AllocationPreviewList } from "./allocation-preview";

const LIVE_STATUSES = ["ACTIVE", "MOVE_OUT", "EXPIRED"];
const STEPS = [
  { key: "tenant", label: "Tenant" },
  { key: "payment", label: "Payment" },
  { key: "review", label: "Review" },
] as const;
type StepKey = (typeof STEPS)[number]["key"];

export interface RecordPaymentFlowProps {
  open: boolean;
  /** Pre-fill from a lease, a tenant (when they have exactly one live lease) or an invoice. */
  initial?: { leaseId?: Id; tenantId?: Id; invoiceId?: Id };
  onClose: () => void;
  onRecorded?: (result: CreatePaymentResponse) => void;
  /** Called when the user chooses to open the new receipt. */
  onViewReceipt: (receiptId: Id) => void;
}

/**
 * Record Payment. A full screen flow on phones and a tall dialog from md. Steps: find the tenant,
 * enter the payment, review the allocation and confirm. State lives in the session component so
 * closing always starts the next one clean.
 */
export function RecordPaymentFlow({ open, ...props }: RecordPaymentFlowProps) {
  return open ? <Session {...props} /> : null;
}

/** Scrolling body of a step. The sticky action bar lives inside it, pinned to the bottom. */
function FlowBody({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4 pb-0 md:px-6">
      <div className="mx-auto flex min-h-full max-w-xl flex-col gap-4">{children}</div>
    </div>
  );
}

/** Confirm bar pinned to the bottom of the screen, above the home indicator. */
function ConfirmBar({ children }: { children: ReactNode }) {
  return (
    <StickyActionBar className="bottom-0 mt-auto pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:sticky lg:bottom-0 lg:-mx-4 lg:justify-end lg:border-t lg:bg-card/95 lg:px-4 lg:pb-3 lg:*:flex-1">
      {children}
    </StickyActionBar>
  );
}

function Session({
  initial,
  onClose,
  onRecorded,
  onViewReceipt,
}: Omit<RecordPaymentFlowProps, "open">) {
  const leasesQuery = useLeases();
  const liveLeases = useMemo(
    () =>
      (leasesQuery.data?.items ?? [])
        .filter((l) => LIVE_STATUSES.includes(l.status))
        .sort((a, b) => a.unitNo.localeCompare(b.unitNo, undefined, { numeric: true })),
    [leasesQuery.data],
  );

  // The lease the flow was opened for, if any. A tenant counts only when they have one live lease.
  const preselected = useMemo<Lease | undefined>(() => {
    if (initial?.leaseId) return liveLeases.find((l) => l.id === initial.leaseId);
    if (initial?.tenantId) {
      const own = liveLeases.filter((l) => l.tenantId === initial.tenantId);
      return own.length === 1 ? own[0] : undefined;
    }
    return undefined;
  }, [initial, liveLeases]);

  // undefined: use the preselected lease. null: the user chose to change it.
  const [chosenId, setChosenId] = useState<Id | null | undefined>(undefined);
  const [stepOverride, setStepOverride] = useState<StepKey | null>(null);
  const [result, setResult] = useState<CreatePaymentResponse | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);

  const lease =
    chosenId === null
      ? undefined
      : chosenId
        ? liveLeases.find((l) => l.id === chosenId)
        : preselected;
  const waitingForLeases =
    leasesQuery.isLoading && chosenId === undefined && !!(initial?.leaseId || initial?.tenantId);
  const step: StepKey = stepOverride ?? (lease ? "payment" : "tenant");
  const stepIndex = STEPS.findIndex((s) => s.key === step);
  const [dirty, setDirty] = useState(false);

  function requestClose() {
    if (result || !dirty) onClose();
    else setConfirmClose(true);
  }

  function chooseLease(id: Id | null) {
    setChosenId(id);
    setStepOverride(id ? "payment" : "tenant");
    setDirty(false);
  }

  const headerRef = useToastBelow<HTMLElement>();

  return (
    <DialogPrimitive.Root open onOpenChange={(next) => !next && requestClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-navy-950/50 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-50 flex flex-col bg-background outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom md:inset-auto md:top-1/2 md:left-1/2 md:h-[min(48rem,92dvh)] md:w-full md:max-w-2xl md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:border md:shadow-pop md:data-[state=open]:slide-in-from-bottom-0 md:data-[state=open]:zoom-in-95"
        >
          <header
            ref={headerRef}
            className="shrink-0 border-b bg-card px-2 pt-[env(safe-area-inset-top)] md:rounded-t-2xl"
          >
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={result || step === "tenant" ? "Close" : "Previous step"}
                onClick={() => {
                  if (result || step === "tenant") requestClose();
                  else if (step === "payment") chooseLease(null);
                  else setStepOverride("payment");
                }}
              >
                {result || step === "tenant" ? <X /> : <ArrowLeft />}
              </Button>
              <div className="min-w-0 flex-1">
                <DialogPrimitive.Title className="truncate text-base font-semibold">
                  {result ? "Payment recorded" : "Record payment"}
                </DialogPrimitive.Title>
                {!result && (
                  <p className="text-xs text-muted-foreground" aria-live="polite">
                    Step {stepIndex + 1} of {STEPS.length}: {STEPS[stepIndex]?.label}
                  </p>
                )}
              </div>
              {!result && step !== "tenant" && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Close"
                  onClick={requestClose}
                >
                  <X />
                </Button>
              )}
            </div>
            {!result && (
              <ol className="mt-1 flex gap-1.5 px-2 pb-3" aria-hidden="true">
                {STEPS.map((s, i) => (
                  <li
                    key={s.key}
                    className={cn(
                      "h-1.5 flex-1 rounded-full transition-colors",
                      i < stepIndex ? "bg-success" : i === stepIndex ? "bg-info" : "bg-navy-100",
                    )}
                  />
                ))}
              </ol>
            )}
          </header>

          {confirmClose && (
            <div
              role="alertdialog"
              aria-label="Discard this payment?"
              className="shrink-0 border-b bg-warning-soft px-4 py-3 text-sm"
            >
              <p className="font-medium text-warning-strong">
                Discard this payment? Nothing has been saved.
              </p>
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setConfirmClose(false)}>
                  Keep editing
                </Button>
                <Button size="sm" variant="destructive" onClick={onClose}>
                  Discard
                </Button>
              </div>
            </div>
          )}

          {result ? (
            <SuccessScreen
              result={result}
              onDone={onClose}
              onViewReceipt={() => onViewReceipt(result.receipt.id)}
            />
          ) : waitingForLeases ? (
            <FlowBody>
              <Skeleton className="h-24 w-full rounded-2xl" />
              <Skeleton className="h-48 w-full rounded-2xl" />
            </FlowBody>
          ) : step === "tenant" || !lease ? (
            <TenantStep
              leases={liveLeases}
              isLoading={leasesQuery.isLoading}
              onSelect={(l) => chooseLease(l.id)}
            />
          ) : (
            <PaymentSteps
              key={lease.id}
              lease={lease}
              step={step}
              initialInvoiceId={initial?.invoiceId}
              onStep={setStepOverride}
              onChangeLease={() => chooseLease(null)}
              onDirty={() => setDirty(true)}
              onRecorded={(r) => {
                setResult(r);
                onRecorded?.(r);
              }}
            />
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

// ---------------------------------------------------------------------------
// Step 1: tenant
// ---------------------------------------------------------------------------

function TenantStep({
  leases,
  isLoading,
  onSelect,
}: {
  leases: Lease[];
  isLoading: boolean;
  onSelect: (lease: Lease) => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const matches = q
    ? leases.filter(
        (l) => l.tenantName.toLowerCase().includes(q) || l.unitNo.toLowerCase().includes(q),
      )
    : leases;

  return (
    <FlowBody>
      <div>
        <h3 className="text-lg font-semibold">Who is paying?</h3>
        <p className="text-sm text-muted-foreground">Search by tenant name or unit number.</p>
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Tenant or unit"
          aria-label="Search tenants"
          className="rounded-full pl-9"
        />
      </div>
      {isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-2xl" />
          ))}
        </div>
      ) : matches.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No tenants found"
          description="Only tenants with a live lease can make a payment."
          className="py-8"
        />
      ) : (
        <ul className="space-y-2 pb-4">
          {matches.map((l) => (
            <li key={l.id}>
              <button
                type="button"
                onClick={() => onSelect(l)}
                className="flex min-h-16 w-full items-center gap-3 rounded-2xl border bg-card p-3 text-left shadow-soft transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 active:bg-muted"
              >
                <span className="flex h-10 min-w-14 shrink-0 items-center justify-center rounded-xl bg-info-soft px-2 text-sm font-bold whitespace-nowrap text-info-strong">
                  {l.unitNo}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{l.tenantName}</span>
                  <span className="block text-xs text-muted-foreground">
                    Unit {l.unitNo}, rent <MoneyText cents={l.monthlyRentCents} />
                  </span>
                </span>
                <StatusBadge status={l.status} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </FlowBody>
  );
}

// ---------------------------------------------------------------------------
// Steps 2 and 3: payment and review (form state lives here, mounted per lease)
// ---------------------------------------------------------------------------

type Mode = "AUTO" | "MANUAL";

function PaymentSteps({
  lease,
  step,
  initialInvoiceId,
  onStep,
  onChangeLease,
  onDirty,
  onRecorded,
}: {
  lease: Lease;
  step: StepKey;
  initialInvoiceId?: Id;
  onStep: (step: StepKey) => void;
  onChangeLease: () => void;
  onDirty: () => void;
  onRecorded: (result: CreatePaymentResponse) => void;
}) {
  const charges = useOutstandingCharges(lease.id);
  if (charges.isLoading) {
    return (
      <FlowBody>
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </FlowBody>
    );
  }
  if (charges.isError || !charges.data) {
    return (
      <FlowBody>
        <EmptyState
          title="Could not load what this tenant owes"
          description={errorMessage(charges.error)}
          action={<Button onClick={() => void charges.refetch()}>Try again</Button>}
        />
      </FlowBody>
    );
  }
  return (
    <PaymentForm
      lease={lease}
      charges={charges.data}
      step={step}
      initialInvoiceId={initialInvoiceId}
      onStep={onStep}
      onChangeLease={onChangeLease}
      onDirty={onDirty}
      onRecorded={onRecorded}
    />
  );
}

function PaymentForm({
  lease,
  charges,
  step,
  initialInvoiceId,
  onStep,
  onChangeLease,
  onDirty,
  onRecorded,
}: {
  lease: Lease;
  charges: OutstandingCharge[];
  step: StepKey;
  initialInvoiceId?: Id;
  onStep: (step: StepKey) => void;
  onChangeLease: () => void;
  onDirty: () => void;
  onRecorded: (result: CreatePaymentResponse) => void;
}) {
  const create = useCreatePayment();
  const today = toIsoDate(new Date());
  const total = totalOutstanding(charges);

  // Opened from an invoice: start with that invoice's balance, applied to it only.
  const target = initialInvoiceId
    ? charges.find((c) => c.targetType === "INVOICE" && c.invoiceId === initialInvoiceId)
    : undefined;
  const [amountText, setAmountText] = useState(
    target ? formatCentsPlain(target.outstandingCents) : "",
  );
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [reference, setReference] = useState("");
  const [paidDate, setPaidDate] = useState(today);
  const [mode, setMode] = useState<Mode>(target ? "MANUAL" : "AUTO");
  const [manualInputs, setManualInputs] = useState<Record<string, string>>(
    target ? { [chargeKey(target)]: formatCentsPlain(target.outstandingCents) } : {},
  );
  const [touched, setTouched] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const amountCents = parseMoneyToCents(amountText);
  const amountValid = amountCents !== null && amountCents > 0;
  const needsReference = REFERENCE_REQUIRED.includes(method);
  const errors = {
    amount: amountValid ? undefined : "Enter an amount greater than zero",
    reference:
      needsReference && reference.trim().length < 2
        ? method === "CHEQUE"
          ? "Enter the cheque number"
          : "Enter the transfer reference"
        : undefined,
    date: !paidDate || paidDate > today ? "Choose today or an earlier date" : undefined,
  };
  const paymentHasErrors = Boolean(errors.amount || errors.reference || errors.date);

  const payment = amountValid ? amountCents : 0;
  const auto = useMemo(() => autoAllocate(charges, payment), [charges, payment]);
  const manual = useMemo(
    () => evaluateManual(charges, manualInputs, payment),
    [charges, manualInputs, payment],
  );
  const preview = mode === "AUTO" ? auto : manual;
  const remainingAfter = Math.max(0, total - preview.allocatedCents);
  const overpay = payment > total ? payment - total : 0;
  const canConfirm = amountValid && (mode === "AUTO" || manual.valid);

  function changeAmount(text: string) {
    setAmountText(text);
    onDirty();
    // A new amount invalidates hand edited allocations, go back to the automatic split.
    if (mode === "MANUAL") {
      setMode("AUTO");
      setManualInputs({});
    }
  }

  function chooseMode(next: Mode) {
    if (next === "MANUAL" && Object.keys(manualInputs).length === 0) {
      setManualInputs(inputsFromPreview(auto));
    }
    setMode(next);
  }

  function next() {
    setTouched(true);
    if (!paymentHasErrors) onStep("review");
  }

  async function confirm() {
    if (!canConfirm || amountCents === null) return;
    setSubmitError(null);
    try {
      const response = await create.mutateAsync({
        leaseId: lease.id,
        amountCents,
        method,
        reference: reference.trim() || null,
        // Today means "now", the server stamps the time. An earlier date is kept at midday Colombo.
        paidAt: paidDate === today ? undefined : `${paidDate}T12:00:00+05:30`,
        allocationMode: mode,
        allocations: mode === "MANUAL" ? toManualAllocations(manual.lines) : undefined,
      });
      toast.success("Payment recorded", `${formatMoney(amountCents)} was added to the ledger.`);
      onRecorded(response);
    } catch (error) {
      setSubmitError(errorMessage(error));
    }
  }

  const leaseHeader = (
    <div className="flex items-center gap-3 rounded-2xl border bg-card p-3 shadow-soft">
      <span className="flex h-10 min-w-14 shrink-0 items-center justify-center rounded-xl bg-info-soft px-2 text-sm font-bold whitespace-nowrap text-info-strong">
        {lease.unitNo}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{lease.tenantName}</p>
        <p className="text-xs text-muted-foreground">
          Owes <MoneyText cents={total} className="font-semibold text-foreground" />
        </p>
      </div>
      {step === "payment" && (
        <Button type="button" variant="ghost" size="sm" onClick={onChangeLease}>
          Change
        </Button>
      )}
    </div>
  );

  if (step === "review") {
    return (
      <>
        <FlowBody>
          {leaseHeader}
          {submitError && (
            <div
              role="alert"
              className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger-strong"
            >
              {submitError}
            </div>
          )}
          <dl className="grid grid-cols-2 gap-3 rounded-2xl border bg-card p-4 text-sm shadow-soft">
            <div>
              <dt className="text-xs text-muted-foreground">Amount</dt>
              <dd className="text-lg font-bold">
                <MoneyText cents={payment} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Method</dt>
              <dd className="font-medium">{METHOD_LABELS[method]}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Date</dt>
              <dd className="font-medium">
                <DateText value={paidDate} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Reference</dt>
              <dd className="font-medium break-words">{reference.trim() || "-"}</dd>
            </div>
          </dl>

          <div className="flex items-center justify-between gap-3">
            <h3 className="text-base font-semibold">What this pays</h3>
            <div
              role="radiogroup"
              aria-label="Allocation"
              className="flex rounded-xl bg-muted p-1 text-sm font-semibold"
            >
              {(["AUTO", "MANUAL"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  disabled={m === "MANUAL" && charges.length === 0}
                  onClick={() => chooseMode(m)}
                  className={cn(
                    "min-h-11 rounded-lg px-3 transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:opacity-50 lg:min-h-9",
                    mode === m ? "bg-card text-info-strong shadow-soft" : "text-muted-foreground",
                  )}
                >
                  {m === "AUTO" ? "Automatic" : "Manual"}
                </button>
              ))}
            </div>
          </div>
          {mode === "AUTO" ? (
            <p className="-mt-2 text-xs text-muted-foreground">
              Oldest first: penalties, then rent, then maintenance.
            </p>
          ) : (
            <p className="-mt-2 text-xs text-muted-foreground">
              Type how much goes to each item. Anything left over is kept as account credit.
            </p>
          )}

          {mode === "MANUAL" && (
            <ManualAllocationEditor
              charges={charges}
              inputs={manualInputs}
              onChange={(key, value) => setManualInputs((cur) => ({ ...cur, [key]: value }))}
              errors={manual.errors}
              formError={manual.formError}
              remainingCents={manual.unallocatedCents}
            />
          )}
          <AllocationPreviewList preview={preview} remainingBalanceCents={remainingAfter} />
          {overpay > 0 && mode === "AUTO" && (
            <p className="rounded-xl bg-info-soft px-3 py-2 text-xs text-info-strong">
              This is {formatMoney(overpay)} more than the tenant owes. The extra is kept as account
              credit.
            </p>
          )}
          <ConfirmBar>
            <Button
              type="button"
              size="lg"
              variant="outline"
              onClick={() => onStep("payment")}
              disabled={create.isPending}
            >
              Back
            </Button>
            <Button
              type="button"
              size="lg"
              onClick={() => void confirm()}
              disabled={!canConfirm || create.isPending}
            >
              {create.isPending && <Loader2 className="animate-spin" />}
              Record {formatMoney(payment)}
            </Button>
          </ConfirmBar>
        </FlowBody>
      </>
    );
  }

  return (
    <>
      <FlowBody>
        {leaseHeader}
        <OutstandingList charges={charges} total={total} />
        <div className="space-y-4">
          <FormField
            label="Amount"
            htmlFor="pay-amount"
            error={touched ? errors.amount : undefined}
            required
          >
            <MoneyInput
              id="pay-amount"
              value={amountText}
              onChange={(e) => changeAmount(e.target.value)}
              placeholder="0.00"
              aria-invalid={touched && !!errors.amount}
              className="h-12 text-lg font-semibold"
            />
          </FormField>
          {total > 0 && (
            <div className="-mt-2 flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => changeAmount(formatCentsPlain(total))}
              >
                Full balance {formatMoney(total)}
              </Button>
              {lease.monthlyRentCents !== total && lease.monthlyRentCents < total && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => changeAmount(formatCentsPlain(lease.monthlyRentCents))}
                >
                  One month {formatMoney(lease.monthlyRentCents)}
                </Button>
              )}
            </div>
          )}
          {amountValid && total > 0 && payment < total && (
            <p className="rounded-xl bg-warning-soft px-3 py-2 text-xs text-warning-strong">
              Partial payment. {formatMoney(total - payment)} will still be owed.
            </p>
          )}
          {overpay > 0 && (
            <p className="rounded-xl bg-info-soft px-3 py-2 text-xs text-info-strong">
              {formatMoney(overpay)} more than owed. The extra is kept as account credit.
            </p>
          )}

          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">Method</legend>
            <div role="radiogroup" aria-label="Payment method" className="grid grid-cols-3 gap-2">
              {RECORDABLE_METHODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={method === m}
                  onClick={() => {
                    setMethod(m);
                    onDirty();
                  }}
                  className={cn(
                    "min-h-12 rounded-xl border px-2 text-sm font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
                    method === m
                      ? "border-info bg-info-soft text-info-strong"
                      : "bg-card text-foreground active:bg-muted",
                  )}
                >
                  {METHOD_LABELS[m]}
                </button>
              ))}
            </div>
          </fieldset>

          <FormField
            label={method === "CHEQUE" ? "Cheque number" : "Reference"}
            htmlFor="pay-reference"
            error={touched ? errors.reference : undefined}
            hint={needsReference ? undefined : "Optional, for example a slip number."}
            required={needsReference}
          >
            <Input
              id="pay-reference"
              value={reference}
              onChange={(e) => {
                setReference(e.target.value);
                onDirty();
              }}
              autoComplete="off"
              inputMode={method === "CHEQUE" ? "numeric" : "text"}
              aria-invalid={touched && !!errors.reference}
            />
          </FormField>

          <FormField
            label="Payment date"
            htmlFor="pay-date"
            error={touched ? errors.date : undefined}
          >
            <Input
              id="pay-date"
              type="date"
              max={today}
              value={paidDate}
              onChange={(e) => {
                setPaidDate(e.target.value);
                onDirty();
              }}
            />
          </FormField>
        </div>
        <ConfirmBar>
          <Button type="button" size="lg" onClick={next}>
            Review allocation
          </Button>
        </ConfirmBar>
      </FlowBody>
    </>
  );
}

function OutstandingList({ charges, total }: { charges: OutstandingCharge[]; total: number }) {
  return (
    <section aria-label="Outstanding items" className="rounded-2xl border bg-card shadow-soft">
      <div className="flex items-center justify-between border-b px-3 py-2.5">
        <h3 className="text-sm font-semibold">Outstanding items</h3>
        <MoneyText cents={total} className="text-sm font-bold" />
      </div>
      {charges.length === 0 ? (
        <p className="p-3 text-sm text-muted-foreground">
          Nothing is owed. A payment will be kept as account credit.
        </p>
      ) : (
        <ul className="max-h-48 divide-y overflow-y-auto">
          {charges.map((c) => (
            <li key={chargeKey(c)} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm">{c.label}</p>
                <p className="text-xs text-muted-foreground">
                  {c.kind === "PENALTY" ? "Penalty" : c.kind === "RENT" ? "Rent" : "Maintenance"},{" "}
                  <DateText value={c.date} />
                </p>
              </div>
              <MoneyText cents={c.outstandingCents} className="text-sm font-medium" />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ManualAllocationEditor({
  charges,
  inputs,
  onChange,
  errors,
  formError,
  remainingCents,
}: {
  charges: OutstandingCharge[];
  inputs: Record<string, string>;
  onChange: (key: string, value: string) => void;
  errors: Record<string, string>;
  formError: string | null;
  remainingCents: number;
}) {
  return (
    <section
      aria-label="Manual allocation"
      className="space-y-3 rounded-2xl border bg-card p-3 shadow-soft"
    >
      {charges.map((c) => {
        const key = chargeKey(c);
        const id = `alloc-${key.replace(/[^a-z0-9]/gi, "-")}`;
        return (
          <FormField
            key={key}
            label={c.label}
            htmlFor={id}
            error={errors[key]}
            hint={`Owes ${formatMoney(c.outstandingCents)}`}
          >
            <div className="flex gap-2">
              <MoneyInput
                id={id}
                value={inputs[key] ?? ""}
                onChange={(e) => onChange(key, e.target.value)}
                placeholder="0.00"
                aria-invalid={!!errors[key]}
                className="flex-1"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onChange(key, formatCentsPlain(c.outstandingCents))}
              >
                Full
              </Button>
            </div>
          </FormField>
        );
      })}
      <p
        role={formError ? "alert" : undefined}
        className={cn("text-xs", formError ? "text-danger-strong" : "text-muted-foreground")}
      >
        {formError ?? `Left to allocate: ${formatMoney(remainingCents)}`}
      </p>
    </section>
  );
}

function SuccessScreen({
  result,
  onDone,
  onViewReceipt,
}: {
  result: CreatePaymentResponse;
  onDone: () => void;
  onViewReceipt: () => void;
}) {
  const { payment, receipt } = result;
  return (
    <>
      <FlowBody>
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <span className="flex size-16 items-center justify-center rounded-full bg-success-soft text-success-strong">
            <CheckCircle2 className="size-9" />
          </span>
          <h3 className="text-xl font-bold">
            <MoneyText cents={payment.amountCents} /> received
          </h3>
          <p className="text-sm text-muted-foreground">
            {payment.tenantName}, unit {payment.unitNo}. Receipt {receipt.number} issued.
          </p>
        </div>
        <ul className="divide-y rounded-2xl border bg-card shadow-soft" aria-label="Applied to">
          {payment.allocations.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 p-3">
              <span className="min-w-0 text-sm break-words">{a.targetLabel}</span>
              <MoneyText cents={a.amountCents} className="text-sm font-semibold" />
            </li>
          ))}
          {payment.unallocatedCents > 0 && (
            <li className="flex items-center justify-between gap-3 bg-info-soft/50 p-3">
              <span className="text-sm">Account credit</span>
              <MoneyText cents={payment.unallocatedCents} className="text-sm font-semibold" />
            </li>
          )}
        </ul>
        <ConfirmBar>
          <Button type="button" size="lg" variant="outline" onClick={onDone}>
            Done
          </Button>
          <Button type="button" size="lg" onClick={onViewReceipt}>
            <Receipt /> View receipt
          </Button>
        </ConfirmBar>
      </FlowBody>
    </>
  );
}
