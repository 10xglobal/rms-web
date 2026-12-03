"use client";

import { useEffect, useMemo, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Check, Loader2, Search, UserPlus, Users, X } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { DateText } from "@/components/common/date-text";
import { EmptyState } from "@/components/common/empty-state";
import { FormField } from "@/components/common/form-field";
import { InfoList } from "@/components/common/info-list";
import { MoneyInput } from "@/components/common/money-input";
import { MoneyText } from "@/components/common/money-text";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { ALL_ROWS, errorMessage, type Lease, type Tenant, type Unit } from "@/lib/api";
import { applyFieldErrors } from "@/lib/forms";
import { cn, formatCentsPlain, parseMoneyToCents, toIsoDate } from "@/lib/utils";
import { useToastBelow } from "@/lib/use-toast-below";
import { TenantForm } from "@/features/tenants/components/tenant-form";
import { useTenants } from "@/features/tenants/hooks/use-tenants";
import { UNIT_TYPE_LABELS } from "@/features/units/schemas/unit";
import { useUnits } from "@/features/units/hooks/use-units";
import { useCreateLease, useUploadAgreement } from "../hooks/use-leases";
import { defaultEndDate, leaseTermsSchema, type LeaseTermsValues } from "../schemas/lease";
import { AgreementPicker } from "./agreement-picker";

const STEPS = [
  { key: "unit", label: "Unit" },
  { key: "tenant", label: "Tenant" },
  { key: "terms", label: "Terms" },
  { key: "agreement", label: "Agreement" },
  { key: "review", label: "Review" },
] as const;

type StepKey = (typeof STEPS)[number]["key"];

export interface LeaseWizardProps {
  open: boolean;
  initialUnitId?: string;
  initialTenantId?: string;
  onClose: () => void;
  onCreated: (lease: Lease) => void;
}

/**
 * Create lease wizard. A full screen sequence of steps on phones and a tall dialog from md.
 * Steps: unit, tenant (pick or create), terms, agreement upload, review. State lives in the
 * session component, so closing the wizard always starts the next one clean.
 */
export function LeaseWizard({ open, ...props }: LeaseWizardProps) {
  return open ? <WizardSession {...props} /> : null;
}

function SelectCard({
  selected,
  onSelect,
  children,
}: {
  selected: boolean;
  onSelect: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        "flex min-h-14 w-full items-center gap-3 rounded-2xl border bg-card p-3 text-left shadow-soft transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
        selected ? "border-info bg-info-soft/50 ring-1 ring-info" : "hover:bg-muted/50",
      )}
    >
      <div className="min-w-0 flex-1">{children}</div>
      <span
        aria-hidden="true"
        className={cn(
          "flex size-6 shrink-0 items-center justify-center rounded-full border-2",
          selected ? "border-info bg-info text-white" : "border-input",
        )}
      >
        {selected && <Check className="size-3.5" />}
      </span>
    </button>
  );
}

function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        inputMode="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="rounded-full pl-9"
      />
    </div>
  );
}

function UnitStep({ unitId, onSelect }: { unitId: string | null; onSelect: (unit: Unit) => void }) {
  const [search, setSearch] = useState("");
  const { data, isLoading } = useUnits({ ...ALL_ROWS, status: "VACANT" });
  const units = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (data?.items ?? []).filter((u) => !term || u.unitNo.toLowerCase().includes(term));
  }, [data, search]);

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-lg font-semibold">Choose a unit</h3>
        <p className="text-sm text-muted-foreground">Only vacant units can be let.</p>
      </div>
      <SearchBox value={search} onChange={setSearch} placeholder="Search by unit number" />
      {isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-2xl" />
          ))}
        </div>
      ) : units.length === 0 ? (
        <EmptyState
          title="No vacant units"
          description={
            search
              ? "No vacant unit matches your search."
              : "Every unit is let or under maintenance."
          }
          className="py-8"
        />
      ) : (
        <div role="radiogroup" aria-label="Vacant units" className="space-y-2">
          {units.map((unit) => (
            <SelectCard key={unit.id} selected={unit.id === unitId} onSelect={() => onSelect(unit)}>
              <p className="font-semibold">Unit {unit.unitNo}</p>
              <p className="text-xs text-muted-foreground">
                {UNIT_TYPE_LABELS[unit.type]}, floor {unit.floor} <span aria-hidden="true">/</span>{" "}
                <MoneyText cents={unit.baseRentCents} /> per month
              </p>
            </SelectCard>
          ))}
        </div>
      )}
    </div>
  );
}

function TenantStep({
  tenantId,
  mode,
  onModeChange,
  onSelect,
}: {
  tenantId: string | null;
  mode: "existing" | "new";
  onModeChange: (mode: "existing" | "new") => void;
  onSelect: (tenant: Tenant) => void;
}) {
  const [search, setSearch] = useState("");
  const { data, isLoading } = useTenants();
  const tenants = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (data?.items ?? []).filter(
      (t) =>
        !term ||
        [t.fullName, t.idNumber, t.phone, t.currentUnitNo ?? ""].some((v) =>
          v.toLowerCase().includes(term),
        ),
    );
  }, [data, search]);

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-lg font-semibold">Choose the tenant</h3>
        <p className="text-sm text-muted-foreground">Pick an existing tenant or add a new one.</p>
      </div>
      <div
        role="tablist"
        aria-label="Tenant source"
        className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1"
      >
        {(
          [
            ["existing", "Existing tenant", Users],
            ["new", "New tenant", UserPlus],
          ] as const
        ).map(([value, label, Icon]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={mode === value}
            onClick={() => onModeChange(value)}
            className={cn(
              "flex min-h-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
              mode === value ? "bg-card text-navy-800 shadow-soft" : "text-muted-foreground",
            )}
          >
            <Icon className="size-4" /> {label}
          </button>
        ))}
      </div>

      {mode === "new" ? (
        <TenantForm
          actions="inline"
          onCancel={() => onModeChange("existing")}
          onSaved={(tenant) => {
            onSelect(tenant);
            onModeChange("existing");
          }}
        />
      ) : (
        <>
          <SearchBox
            value={search}
            onChange={setSearch}
            placeholder="Search by name, ID or phone"
          />
          {isLoading ? (
            <div className="space-y-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-16 w-full rounded-2xl" />
              ))}
            </div>
          ) : tenants.length === 0 ? (
            <EmptyState
              title="No tenants found"
              description="Try another search, or add a new tenant."
              className="py-8"
            />
          ) : (
            <div role="radiogroup" aria-label="Tenants" className="space-y-2">
              {tenants.map((tenant) => (
                <SelectCard
                  key={tenant.id}
                  selected={tenant.id === tenantId}
                  onSelect={() => onSelect(tenant)}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate font-semibold">{tenant.fullName}</p>
                    <StatusBadge status={tenant.status} />
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {tenant.idNumber} <span aria-hidden="true">/</span> {tenant.phone}
                  </p>
                </SelectCard>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

const DAYS = Array.from({ length: 28 }, (_, i) => String(i + 1));

function WizardSession({
  initialUnitId,
  initialTenantId,
  onClose,
  onCreated,
}: Omit<LeaseWizardProps, "open">) {
  const [stepIndex, setStepIndex] = useState(0);
  const [unit, setUnit] = useState<Unit | null>(null);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [tenantMode, setTenantMode] = useState<"existing" | "new">("existing");
  const [file, setFile] = useState<File | null>(null);
  const [notes, setNotes] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);

  const createLease = useCreateLease();
  const uploadAgreement = useUploadAgreement();
  const units = useUnits({ ...ALL_ROWS, status: "VACANT" });
  const tenants = useTenants();

  const today = toIsoDate(new Date());
  const terms = useForm<LeaseTermsValues>({
    resolver: zodResolver(leaseTermsSchema),
    defaultValues: {
      startDate: today,
      endDate: defaultEndDate(today),
      monthlyRent: "",
      deposit: "",
      dueDay: "1",
    },
  });
  const {
    register,
    setValue,
    watch,
    trigger,
    getValues,
    setError,
    formState: { errors, dirtyFields },
  } = terms;

  // Preselect the unit or tenant the wizard was opened from, once the lists have loaded.
  useEffect(() => {
    if (!initialUnitId || unit) return;
    const found = units.data?.items.find((u) => u.id === initialUnitId);
    if (found) selectUnit(found);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per list load
  }, [units.data, initialUnitId]);

  useEffect(() => {
    if (!initialTenantId || tenant) return;
    const found = tenants.data?.items.find((t) => t.id === initialTenantId);
    if (found) setTenant(found);
  }, [tenants.data, initialTenantId, tenant]);

  // The end date follows the start date until the user picks one themselves.
  const startDate = watch("startDate");
  useEffect(() => {
    if (!dirtyFields.endDate) setValue("endDate", defaultEndDate(startDate));
  }, [startDate, dirtyFields.endDate, setValue]);

  function selectUnit(next: Unit) {
    setUnit(next);
    if (!dirtyFields.monthlyRent) {
      setValue("monthlyRent", formatCentsPlain(next.baseRentCents));
    }
  }

  const step: StepKey = STEPS[stepIndex].key;
  // A unit or tenant preselected from the link the wizard was opened with is not user input.
  const dirty =
    (!!unit && unit.id !== initialUnitId) ||
    (!!tenant && tenant.id !== initialTenantId) ||
    !!file ||
    Object.keys(dirtyFields).length > 0 ||
    tenantMode === "new";

  function requestClose() {
    if (submitting) return;
    if (dirty) setConfirmClose(true);
    else onClose();
  }

  const canContinue =
    (step === "unit" && !!unit) ||
    (step === "tenant" && !!tenant && tenantMode === "existing") ||
    step === "terms" ||
    step === "agreement" ||
    step === "review";

  async function next() {
    if (step === "terms") {
      const ok = await trigger();
      if (!ok) return;
    }
    setSubmitError(null);
    setStepIndex((i) => Math.min(STEPS.length - 1, i + 1));
  }

  async function submit() {
    if (!unit || !tenant) return;
    const values = getValues();
    setSubmitting(true);
    setSubmitError(null);
    let lease: Lease;
    try {
      lease = await createLease.mutateAsync({
        unitId: unit.id,
        tenantId: tenant.id,
        startDate: values.startDate,
        endDate: values.endDate,
        monthlyRentCents: parseMoneyToCents(values.monthlyRent) ?? 0,
        depositCents: parseMoneyToCents(values.deposit) ?? 0,
        dueDay: Number(values.dueDay),
      });
    } catch (error) {
      setSubmitting(false);
      if (
        applyFieldErrors(error, setError, {
          monthlyRentCents: "monthlyRent",
          depositCents: "deposit",
        })
      ) {
        setStepIndex(STEPS.findIndex((s) => s.key === "terms"));
      }
      setSubmitError(errorMessage(error));
      return;
    }

    if (file) {
      const form = new FormData();
      form.append("file", file);
      if (notes.trim()) form.append("notes", notes.trim());
      try {
        await uploadAgreement.mutateAsync({ id: lease.id, form });
        toast.success("Lease created", `Unit ${lease.unitNo} now has an active lease.`);
      } catch (error) {
        toast.warning(
          "Lease created, agreement missing",
          `The agreement was not uploaded (${errorMessage(error)}). Upload it from the lease page.`,
        );
      }
    } else {
      toast.success("Lease created", `Unit ${lease.unitNo} now has an active lease.`);
    }
    setSubmitting(false);
    onCreated(lease);
  }

  const review = getValues();
  const rentCents = parseMoneyToCents(review.monthlyRent ?? "") ?? 0;
  const depositCents = parseMoneyToCents(review.deposit ?? "") ?? 0;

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
                aria-label={stepIndex === 0 ? "Close" : "Previous step"}
                onClick={() => (stepIndex === 0 ? requestClose() : setStepIndex((i) => i - 1))}
              >
                {stepIndex === 0 ? <X /> : <ArrowLeft />}
              </Button>
              <div className="min-w-0 flex-1">
                <DialogPrimitive.Title className="truncate text-base font-semibold">
                  New lease
                </DialogPrimitive.Title>
                <p className="text-xs text-muted-foreground" aria-live="polite">
                  Step {stepIndex + 1} of {STEPS.length}: {STEPS[stepIndex].label}
                </p>
              </div>
              {stepIndex > 0 && (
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
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
            {submitError && (
              <div
                role="alert"
                className="mb-4 rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger-strong"
              >
                {submitError}
              </div>
            )}

            {step === "unit" && <UnitStep unitId={unit?.id ?? null} onSelect={selectUnit} />}

            {step === "tenant" && (
              <TenantStep
                tenantId={tenant?.id ?? null}
                mode={tenantMode}
                onModeChange={setTenantMode}
                onSelect={setTenant}
              />
            )}

            {step === "terms" && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-lg font-semibold">Lease terms</h3>
                  <p className="text-sm text-muted-foreground">
                    Unit {unit?.unitNo} for {tenant?.fullName}.
                  </p>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <FormField
                    label="Start date"
                    htmlFor="lease-start"
                    error={errors.startDate?.message}
                    required
                  >
                    <Input
                      id="lease-start"
                      type="date"
                      aria-invalid={!!errors.startDate}
                      {...register("startDate")}
                    />
                  </FormField>
                  <FormField
                    label="End date"
                    htmlFor="lease-end"
                    error={errors.endDate?.message}
                    required
                  >
                    <Input
                      id="lease-end"
                      type="date"
                      aria-invalid={!!errors.endDate}
                      {...register("endDate")}
                    />
                  </FormField>
                  <FormField
                    label="Monthly rent"
                    htmlFor="lease-rent"
                    error={errors.monthlyRent?.message}
                    hint={unit ? "Prefilled from the unit's advertised rent." : undefined}
                    required
                  >
                    <MoneyInput
                      id="lease-rent"
                      aria-invalid={!!errors.monthlyRent}
                      {...register("monthlyRent")}
                    />
                  </FormField>
                  <FormField
                    label="Security deposit"
                    htmlFor="lease-deposit"
                    error={errors.deposit?.message}
                    required
                  >
                    <MoneyInput
                      id="lease-deposit"
                      aria-invalid={!!errors.deposit}
                      {...register("deposit")}
                    />
                  </FormField>
                  <FormField
                    label="Rent due day"
                    htmlFor="lease-due-day"
                    error={errors.dueDay?.message}
                    hint="Day of the month rent is due, 1 to 28."
                    required
                  >
                    <NativeSelect id="lease-due-day" {...register("dueDay")}>
                      {DAYS.map((day) => (
                        <option key={day} value={day}>
                          {day}
                        </option>
                      ))}
                    </NativeSelect>
                  </FormField>
                </div>
              </div>
            )}

            {step === "agreement" && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-lg font-semibold">Signed agreement</h3>
                  <p className="text-sm text-muted-foreground">
                    Upload a PDF or take a photo. This is optional, you can add it later from the
                    lease page.
                  </p>
                </div>
                <AgreementPicker file={file} onChange={setFile} />
                {file && (
                  <FormField label="Note" htmlFor="agreement-notes" hint="Optional">
                    <Textarea
                      id="agreement-notes"
                      rows={2}
                      maxLength={300}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="For example: signed copy from the tenant"
                    />
                  </FormField>
                )}
              </div>
            )}

            {step === "review" && unit && tenant && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-lg font-semibold">Review and create</h3>
                  <p className="text-sm text-muted-foreground">
                    Check the details. The unit becomes occupied once the lease is created.
                  </p>
                </div>
                <div className="rounded-2xl border bg-card p-4 shadow-soft">
                  <InfoList
                    items={[
                      { label: "Unit", value: unit.unitNo },
                      { label: "Tenant", value: tenant.fullName },
                      { label: "Start date", value: <DateText value={review.startDate} /> },
                      { label: "End date", value: <DateText value={review.endDate} /> },
                      { label: "Monthly rent", value: <MoneyText cents={rentCents} /> },
                      { label: "Security deposit", value: <MoneyText cents={depositCents} /> },
                      { label: "Rent due day", value: review.dueDay },
                      { label: "Agreement", value: file ? file.name : "Not uploaded yet" },
                    ]}
                  />
                </div>
              </div>
            )}
          </div>

          <footer className="flex shrink-0 gap-3 border-t bg-card px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:rounded-b-2xl md:px-6 md:pb-4">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="flex-1 md:flex-none"
              onClick={() => (stepIndex === 0 ? requestClose() : setStepIndex((i) => i - 1))}
              disabled={submitting}
            >
              {stepIndex === 0 ? "Cancel" : "Back"}
            </Button>
            {step === "review" ? (
              <Button
                type="button"
                size="lg"
                className="flex-1 md:ml-auto md:flex-none"
                onClick={submit}
                disabled={submitting}
              >
                {submitting && <Loader2 className="animate-spin" />}
                Create lease
              </Button>
            ) : (
              <Button
                type="button"
                size="lg"
                className="flex-1 md:ml-auto md:flex-none"
                onClick={next}
                disabled={!canContinue}
              >
                {step === "agreement" && !file ? "Skip for now" : "Continue"}
              </Button>
            )}
          </footer>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
      <ConfirmDialog
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title="Discard this lease?"
        description="The details you entered will be lost."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        destructive
        onConfirm={onClose}
      />
    </DialogPrimitive.Root>
  );
}
