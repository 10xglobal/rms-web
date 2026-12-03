"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  PartyPopper,
  PenLine,
  TriangleAlert,
  X,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { IconTile } from "@/components/common/icon-tile";
import { MoneyInput } from "@/components/common/money-input";
import { MoneyText } from "@/components/common/money-text";
import { PhotoStrip } from "@/components/common/photo-strip";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/input";
import {
  INVENTORY_CATEGORIES,
  errorMessage,
  type CreateSignatureRequest,
  type InspectionDetail,
  type InspectionLine,
  type ItemCondition,
  type SignerType,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn, formatCentsPlain, parseMoneyToCents } from "@/lib/utils";
import { useToastBelow } from "@/lib/use-toast-below";
import {
  useAddInspectionPhoto,
  useCompleteInspection,
  useInspectionComparison,
  useSignInspection,
  useUpdateInspectionLine,
} from "../hooks/use-inventory";
import {
  INSPECTION_TYPE_SHORT,
  signerTypesFor,
  suggestDeduction,
  summarizeLines,
} from "../lib/inspections";
import { CATEGORY_ICONS, CATEGORY_LABELS, CATEGORY_TONES } from "../lib/inventory";
import { ConditionPicker, QuantityStepper } from "./condition-picker";
import { SignaturesCard } from "./signatures-card";

interface Draft {
  quantityFound: number;
  condition: ItemCondition;
  remarks: string;
  /** True once the inspector typed their own deduction (move-out). */
  overridden: boolean;
  deductionText: string;
}

function draftFrom(line: InspectionLine): Draft {
  const suggested = suggestDeduction(line);
  return {
    quantityFound: line.quantityFound,
    condition: line.condition,
    remarks: line.remarks ?? "",
    overridden: line.deductionCents !== suggested,
    deductionText: formatCentsPlain(line.deductionCents),
  };
}

function isDirty(line: InspectionLine, draft: Draft): boolean {
  return (
    draft.quantityFound !== line.quantityFound ||
    draft.condition !== line.condition ||
    draft.remarks.trim() !== (line.remarks ?? "") ||
    (draft.overridden && parseMoneyToCents(draft.deductionText) !== line.deductionCents)
  );
}

/** The deduction the draft stands for: the typed override, or the live suggestion. */
function draftDeduction(line: InspectionLine, draft: Draft): number {
  if (draft.overridden) return Math.max(0, parseMoneyToCents(draft.deductionText) ?? 0);
  return suggestDeduction({ ...line, ...draft });
}

/**
 * Step wizard for an inspection: one item per card, then a review, then signatures. Full screen
 * below md (it covers the tab bar), and an inline card from md. Each item is saved when the
 * inspector moves on, so a dropped connection never loses more than the item in hand.
 */
export function InspectionWizard({
  inspection,
  onExit,
}: {
  inspection: InspectionDetail;
  onExit: () => void;
}) {
  const { user } = useAuth();
  const moveOut = inspection.type === "MOVE_OUT";
  const updateLine = useUpdateInspectionLine();
  const addPhoto = useAddInspectionPhoto();
  const complete = useCompleteInspection();
  const sign = useSignInspection();
  const comparison = useInspectionComparison(moveOut ? inspection.id : undefined);

  // Walk the checklist category by category, in the same order as the inventory screen.
  const lines = useMemo(
    () =>
      [...inspection.lines].sort(
        (a, b) =>
          INVENTORY_CATEGORIES.indexOf(a.category) - INVENTORY_CATEGORIES.indexOf(b.category) ||
          a.itemName.localeCompare(b.itemName),
      ),
    [inspection.lines],
  );
  const total = lines.length;
  const reviewStep = total;
  const signStep = total + 1;

  const [step, setStep] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);

  const draftOf = (line: InspectionLine): Draft => drafts[line.id] ?? draftFrom(line);
  const patchDraft = (line: InspectionLine, patch: Partial<Draft>) =>
    setDrafts((current) => ({ ...current, [line.id]: { ...draftOf(line), ...patch } }));

  const live = lines.map((l) => ({
    ...l,
    ...draftOf(l),
    deductionCents: moveOut ? draftDeduction(l, draftOf(l)) : 0,
  }));
  const summary = summarizeLines(live, checked);
  const finished = inspection.status !== "SCHEDULED" && inspection.status !== "IN_PROGRESS";

  /** Saves the changes of one line. Returns false (and tells the user) when it failed. */
  async function save(line: InspectionLine): Promise<boolean> {
    const draft = draftOf(line);
    if (!isDirty(line, draft)) return true;
    const body: Parameters<typeof updateLine.mutateAsync>[0]["body"] = {};
    if (draft.quantityFound !== line.quantityFound) body.quantityFound = draft.quantityFound;
    if (draft.condition !== line.condition) body.condition = draft.condition;
    if (draft.remarks.trim() !== (line.remarks ?? "")) body.remarks = draft.remarks.trim() || null;
    if (moveOut && draft.overridden) body.deductionCents = draftDeduction(line, draft);
    try {
      await updateLine.mutateAsync({ id: inspection.id, lineId: line.id, body });
      return true;
    } catch (error) {
      toast.error("Could not save", errorMessage(error));
      return false;
    }
  }

  async function go(next: number) {
    const line = lines[step];
    if (line) {
      setSaving(true);
      const ok = await save(line);
      setSaving(false);
      if (!ok) return;
      if (next > step) setChecked((current) => new Set(current).add(line.id));
    }
    setStep(Math.max(0, Math.min(signStep, next)));
  }

  async function finish() {
    setSaving(true);
    try {
      await complete.mutateAsync(inspection.id);
      setStep(signStep);
    } catch (error) {
      toast.error("Could not save", errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function onSign(body: CreateSignatureRequest) {
    await sign.mutateAsync({ id: inspection.id, body });
  }

  const current = lines[step];
  const title = `${INSPECTION_TYPE_SHORT[inspection.type]}, unit ${inspection.unitNo}`;
  const progress = step >= reviewStep ? 100 : Math.round((step / Math.max(1, total)) * 100);

  const headerRef = useToastBelow<HTMLElement>();

  return (
    <section
      aria-label={`${title} wizard`}
      data-no-pull
      className="fixed inset-0 z-50 flex flex-col bg-background md:static md:z-auto md:min-h-[32rem] md:rounded-2xl md:border md:bg-card md:shadow-soft print:hidden"
    >
      <header
        ref={headerRef}
        className="shrink-0 border-b bg-card px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-3 md:rounded-t-2xl md:pt-3"
      >
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Save and exit"
            onClick={async () => {
              if (current) {
                setSaving(true);
                await save(current);
                setSaving(false);
              }
              onExit();
            }}
          >
            <X />
          </Button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{title}</p>
            <p className="text-xs text-muted-foreground">
              {step < reviewStep
                ? `Item ${step + 1} of ${total}`
                : step === reviewStep
                  ? "Review"
                  : "Signatures"}
            </p>
          </div>
          {step < reviewStep && (
            <span className="tabular text-xs font-medium text-muted-foreground">
              {summary.checked}/{total} checked
            </span>
          )}
        </div>
        <Progress value={progress} className="mt-2" aria-label="Inspection progress" />
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-4 md:px-6 md:py-5">
        {current && step < reviewStep && (
          <ItemStep
            key={current.id}
            line={current}
            draft={draftOf(current)}
            moveOut={moveOut}
            moveIn={comparison.data?.lines.find((c) => c.itemId === current.itemId) ?? null}
            onChange={(patch) => patchDraft(current, patch)}
            onPhoto={async (file) => {
              const form = new FormData();
              form.append("file", file);
              await addPhoto.mutateAsync({ id: inspection.id, lineId: current.id, form });
              toast.success("Photo added", "The photo is attached to this item.");
            }}
          />
        )}

        {step === reviewStep && (
          <div className="mx-auto max-w-2xl space-y-4">
            <div className="flex items-start gap-3">
              <IconTile icon={ClipboardCheck} tone="purple" />
              <div>
                <h2 className="text-lg font-semibold">Review the inspection</h2>
                <p className="text-sm text-muted-foreground">
                  {summary.checked === total
                    ? "Every item has been checked."
                    : `${total - summary.checked} items have not been checked yet.`}
                </p>
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-3">
              {[
                ["Items checked", `${summary.checked} of ${total}`],
                ["Flagged", String(summary.issues)],
                ["Damaged", String(summary.damaged)],
                ["Missing or short", String(summary.missing)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-2xl border bg-card p-3">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="tabular mt-0.5 text-xl font-bold">{value}</dd>
                </div>
              ))}
            </dl>
            {moveOut && (
              <div className="flex items-center justify-between rounded-2xl bg-muted/60 p-4">
                <span className="text-sm font-medium">Deductions to charge</span>
                <MoneyText cents={summary.deductionCents} className="text-lg font-bold" />
              </div>
            )}
            {summary.checked < total && (
              <Button
                variant="outline"
                className="w-full"
                onClick={() => {
                  const index = lines.findIndex((l) => !checked.has(l.id));
                  if (index >= 0) setStep(index);
                }}
              >
                Go to the first unchecked item
              </Button>
            )}
            {live.some(
              (l) =>
                l.condition === "DAMAGED" ||
                l.condition === "MISSING" ||
                l.quantityFound < l.quantityExpected,
            ) && (
              <section aria-label="Flagged items" className="space-y-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-danger-strong">
                  <TriangleAlert className="size-4" /> Flagged items
                </h3>
                <ul className="space-y-2">
                  {live
                    .map((l, index) => ({ l, index }))
                    .filter(
                      ({ l }) =>
                        l.condition === "DAMAGED" ||
                        l.condition === "MISSING" ||
                        l.quantityFound < l.quantityExpected,
                    )
                    .map(({ l, index }) => (
                      <li key={l.id}>
                        <button
                          type="button"
                          onClick={() => setStep(index)}
                          className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border bg-card px-3 py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">{l.itemName}</span>
                            <span className="block text-xs text-muted-foreground">
                              Found {l.quantityFound} of {l.quantityExpected}
                            </span>
                          </span>
                          <StatusBadge status={l.condition} />
                        </button>
                      </li>
                    ))}
                </ul>
              </section>
            )}
          </div>
        )}

        {step === signStep && (
          <div className="mx-auto max-w-2xl space-y-4">
            {inspection.status === "SIGNED" ? (
              <div className="flex flex-col items-center gap-3 py-6 text-center">
                <IconTile icon={PartyPopper} tone="green" size="lg" />
                <h2 className="text-lg font-semibold">Inspection signed</h2>
                <p className="max-w-sm text-sm text-muted-foreground">
                  Both signatures are in. The inspection is now locked.
                </p>
              </div>
            ) : (
              <div className="flex items-start gap-3">
                <IconTile icon={PenLine} tone="amber" />
                <div>
                  <h2 className="text-lg font-semibold">Sign the inspection</h2>
                  <p className="text-sm text-muted-foreground">
                    The tenant and the manager both sign to confirm what was found.
                  </p>
                </div>
              </div>
            )}
            <SignaturesCard
              bare
              signatures={inspection.signatures}
              allowed={signerTypesFor(user?.role)}
              open={inspection.status === "COMPLETED"}
              closedReason="Signed and locked."
              defaultNames={
                { TENANT: inspection.tenantName, MANAGER: user?.name ?? "" } satisfies Record<
                  SignerType,
                  string
                >
              }
              staff
              onSign={onSign}
            />
          </div>
        )}
      </div>

      <footer className="flex shrink-0 gap-3 border-t bg-card px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:rounded-b-2xl md:px-6">
        {step < signStep ? (
          <>
            <Button
              variant="outline"
              className="flex-1 md:flex-none"
              disabled={step === 0 || saving}
              onClick={() => void go(step - 1)}
            >
              <ArrowLeft /> Back
            </Button>
            {step < reviewStep ? (
              <Button
                className="flex-1 md:ml-auto md:flex-none"
                disabled={saving}
                onClick={() => void go(step + 1)}
              >
                {saving ? <Loader2 className="animate-spin" /> : null}
                {step === total - 1 ? "Review" : "Next item"} <ArrowRight />
              </Button>
            ) : (
              <Button
                className="flex-1 md:ml-auto md:flex-none"
                disabled={saving || summary.checked < total || finished}
                onClick={() => void finish()}
              >
                {saving ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
                Complete and sign
              </Button>
            )}
          </>
        ) : (
          <Button className="flex-1 md:ml-auto md:flex-none" onClick={onExit}>
            {inspection.status === "SIGNED" ? "Done" : "Finish later"}
          </Button>
        )}
      </footer>
    </section>
  );
}

function ItemStep({
  line,
  draft,
  moveOut,
  moveIn,
  onChange,
  onPhoto,
}: {
  line: InspectionLine;
  draft: Draft;
  moveOut: boolean;
  moveIn: { moveInQuantity: number; moveInCondition: ItemCondition } | null;
  onChange: (patch: Partial<Draft>) => void;
  onPhoto: (file: File) => Promise<unknown>;
}) {
  const Icon = CATEGORY_ICONS[line.category];
  const suggested = suggestDeduction({ ...line, ...draft });
  const flagged =
    draft.condition === "DAMAGED" ||
    draft.condition === "MISSING" ||
    draft.quantityFound < line.quantityExpected;
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-start gap-3">
        <IconTile icon={Icon} tone={CATEGORY_TONES[line.category]} variant="soft" size="lg" />
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">
            {CATEGORY_LABELS[line.category]}
          </p>
          <h2 className="text-lg leading-tight font-semibold break-words">{line.itemName}</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {moveOut && moveIn ? (
              <>
                At move-in: {moveIn.moveInQuantity} in{" "}
                <StatusBadge status={moveIn.moveInCondition} />
              </>
            ) : (
              <>On the inventory: {line.quantityExpected}</>
            )}
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">
          Quantity found{" "}
          <span className="text-muted-foreground">(expected {line.quantityExpected})</span>
        </p>
        <QuantityStepper
          value={draft.quantityFound}
          label="Quantity found"
          onChange={(quantityFound) =>
            onChange({ quantityFound, overridden: false, deductionText: "" })
          }
        />
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Condition</p>
        <ConditionPicker
          value={draft.condition}
          onChange={(condition) => onChange({ condition, overridden: false, deductionText: "" })}
        />
      </div>

      <div className="space-y-2">
        <label htmlFor={`remarks-${line.id}`} className="text-sm font-medium">
          Remarks
        </label>
        <Textarea
          id={`remarks-${line.id}`}
          rows={3}
          value={draft.remarks}
          placeholder="Scratches, stains, what is wrong"
          onChange={(e) => onChange({ remarks: e.target.value })}
        />
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Photos</p>
        <PhotoStrip photos={line.photos} canAdd onAdd={onPhoto} />
      </div>

      {moveOut && (
        <div
          className={cn(
            "space-y-2 rounded-2xl border p-3",
            flagged ? "border-danger/40 bg-danger-soft/30" : "bg-muted/40",
          )}
        >
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium">Deduction</p>
            <p className="text-xs text-muted-foreground">
              Suggested <MoneyText cents={suggested} />
            </p>
          </div>
          <MoneyInput
            aria-label="Deduction"
            value={draft.overridden ? draft.deductionText : formatCentsPlain(suggested)}
            onChange={(e) => onChange({ overridden: true, deductionText: e.target.value })}
          />
          <p className="text-xs text-muted-foreground">
            Replacement cost <MoneyText cents={line.replacementCostCents} /> each. Change the amount
            to overrule the suggestion.
          </p>
        </div>
      )}
    </div>
  );
}
