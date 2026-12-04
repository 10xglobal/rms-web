"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { StickyActionBar } from "@/components/common/fab";
import { FormField } from "@/components/common/form-field";
import { PageHeader } from "@/components/common/page-header";
import { SectionCard } from "@/components/common/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { errorMessage, type BillingSettings } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toast } from "@/lib/toast";
import { PenaltyExample } from "@/features/penalties/components/penalty-example";
import { useBillingSettings, useUpdateBillingSettings } from "../hooks/use-settings";
import { bpsToPercent, percentToBps } from "../lib/rates";

interface Draft {
  rentIncrease: string;
  penaltyRate: string;
  graceDays: string;
  noCap: boolean;
  capPct: string;
  compounding: boolean;
  billingDay: string;
}

function toDraft(s: BillingSettings): Draft {
  return {
    rentIncrease: bpsToPercent(s.rentIncreaseBps),
    penaltyRate: bpsToPercent(s.penaltyRateBps),
    graceDays: String(s.penaltyGraceDays),
    noCap: s.penaltyCapPct === null,
    capPct: s.penaltyCapPct === null ? "" : String(s.penaltyCapPct),
    compounding: s.penaltyCompounding,
    billingDay: String(s.billingDay),
  };
}

const WHOLE = /^\d{1,3}$/;

/** Turns the typed values into settings, or the problems with each field. */
function parseDraft(d: Draft): { value: BillingSettings | null; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const rentIncrease = percentToBps(d.rentIncrease);
  const penaltyRate = percentToBps(d.penaltyRate);
  if (rentIncrease === null || rentIncrease > 10_000)
    errors.rentIncrease = "Enter a percent from 0 to 100";
  if (penaltyRate === null || penaltyRate > 10_000)
    errors.penaltyRate = "Enter a percent from 0 to 100";
  if (!WHOLE.test(d.graceDays) || Number(d.graceDays) > 60) errors.graceDays = "Enter 0 to 60 days";
  if (!WHOLE.test(d.billingDay) || Number(d.billingDay) < 1 || Number(d.billingDay) > 28)
    errors.billingDay = "Enter a day from 1 to 28";
  let cap: number | null = null;
  if (!d.noCap) {
    if (!WHOLE.test(d.capPct) || Number(d.capPct) < 1 || Number(d.capPct) > 100)
      errors.capPct = "Enter a whole percent from 1 to 100";
    else cap = Number(d.capPct);
  }
  if (Object.keys(errors).length > 0 || rentIncrease === null || penaltyRate === null)
    return { value: null, errors };
  return {
    errors,
    value: {
      rentIncreaseBps: rentIncrease,
      penaltyRateBps: penaltyRate,
      penaltyGraceDays: Number(d.graceDays),
      penaltyCapPct: cap,
      penaltyCompounding: d.compounding,
      billingDay: Number(d.billingDay),
    },
  };
}

/** Rates and rules. Super admin edits, a manager can read. The penalty example updates as you type. */
export function RatesView() {
  const { user } = useAuth();
  const canEdit = user?.role === "SUPER_ADMIN";
  const { data, isLoading } = useBillingSettings();
  const update = useUpdateBillingSettings();
  const [draft, setDraft] = useState<Draft | null>(null);

  useEffect(() => {
    if (data) setDraft(toDraft(data));
  }, [data]);

  if (isLoading || !data || !draft) return <Skeleton className="h-96 rounded-2xl" />;

  const { value, errors } = parseDraft(draft);
  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(data));
  const set = <K extends keyof Draft>(key: K, v: Draft[K]) => setDraft({ ...draft, [key]: v });

  async function onSave() {
    if (!value) return;
    try {
      await update.mutateAsync(value);
      toast.success("Rates saved", "New invoices and penalties use these rules.");
    } catch (error) {
      toast.error("Rates not saved", errorMessage(error));
    }
  }

  return (
    <>
      <PageHeader
        title="Rates and Rules"
        description={
          canEdit
            ? "Rent increases, late penalties and billing."
            : "Rent increases, late penalties and billing. Only a super admin can change these."
        }
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Rent and billing">
          <div className="space-y-4">
            <FormField
              label="Annual rent increase (%)"
              htmlFor="rate-increase"
              error={errors.rentIncrease}
            >
              <Input
                id="rate-increase"
                inputMode="decimal"
                value={draft.rentIncrease}
                disabled={!canEdit}
                onChange={(e) => set("rentIncrease", e.target.value)}
              />
            </FormField>
            <FormField
              label="Billing day of the month"
              htmlFor="rate-billing"
              error={errors.billingDay}
              hint="Invoices for the next period are created on this day."
            >
              <Input
                id="rate-billing"
                inputMode="numeric"
                value={draft.billingDay}
                disabled={!canEdit}
                onChange={(e) => set("billingDay", e.target.value)}
              />
            </FormField>
          </div>
        </SectionCard>
        <SectionCard title="Late penalties">
          <div className="space-y-4">
            <FormField
              label="Penalty per day (%)"
              htmlFor="rate-penalty"
              error={errors.penaltyRate}
            >
              <Input
                id="rate-penalty"
                inputMode="decimal"
                value={draft.penaltyRate}
                disabled={!canEdit}
                onChange={(e) => set("penaltyRate", e.target.value)}
              />
            </FormField>
            <FormField
              label="Grace days"
              htmlFor="rate-grace"
              error={errors.graceDays}
              hint="Days after the due date before penalties start."
            >
              <Input
                id="rate-grace"
                inputMode="numeric"
                value={draft.graceDays}
                disabled={!canEdit}
                onChange={(e) => set("graceDays", e.target.value)}
              />
            </FormField>
            <label className="flex min-h-11 items-center justify-between gap-3 rounded-xl border px-4">
              <span className="text-sm font-medium">No penalty cap</span>
              <Switch
                checked={draft.noCap}
                disabled={!canEdit}
                onCheckedChange={(v) => set("noCap", v)}
                aria-label="No penalty cap"
              />
            </label>
            {!draft.noCap && (
              <FormField
                label="Penalty cap (% of the invoice)"
                htmlFor="rate-cap"
                error={errors.capPct}
              >
                <Input
                  id="rate-cap"
                  inputMode="numeric"
                  value={draft.capPct}
                  disabled={!canEdit}
                  onChange={(e) => set("capPct", e.target.value)}
                />
              </FormField>
            )}
            <label className="flex min-h-11 items-center justify-between gap-3 rounded-xl border px-4 py-2">
              <span>
                <span className="block text-sm font-medium">Compound penalties</span>
                <span className="block text-xs text-muted-foreground">
                  Charge penalty on unpaid penalties too.
                </span>
              </span>
              <Switch
                checked={draft.compounding}
                disabled={!canEdit}
                onCheckedChange={(v) => set("compounding", v)}
                aria-label="Compound penalties"
              />
            </label>
          </div>
        </SectionCard>
        <SectionCard title="Penalty preview" className="lg:col-span-2">
          {value ? (
            <PenaltyExample rules={value} />
          ) : (
            <p className="text-sm text-muted-foreground">
              Fix the highlighted fields to see the preview.
            </p>
          )}
        </SectionCard>
      </div>
      {canEdit && (
        <StickyActionBar className="mt-4">
          <Button
            variant="outline"
            disabled={!dirty || update.isPending}
            onClick={() => setDraft(toDraft(data))}
          >
            Undo changes
          </Button>
          <Button disabled={!dirty || !value || update.isPending} onClick={onSave}>
            {update.isPending && <Loader2 className="animate-spin" />}
            Save rates
          </Button>
        </StickyActionBar>
      )}
    </>
  );
}
