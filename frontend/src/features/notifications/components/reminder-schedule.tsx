"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { StickyActionBar } from "@/components/common/fab";
import { FormField } from "@/components/common/form-field";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { errorMessage, type ReminderSchedule as Schedule } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toast } from "@/lib/toast";
import {
  useReminderSchedule,
  useUpdateReminderSchedule,
} from "@/features/settings/hooks/use-settings";

const BEFORE_OPTIONS = [0, 1, 2, 3, 5, 7, 10, 14];
const OVERDUE_OPTIONS = [0, 1, 2, 3, 7, 14];

function Toggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 items-center justify-between gap-3 rounded-xl border px-4 py-2">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} aria-label={label} />
    </label>
  );
}

/** When reminders go out: before the due date, on it, while overdue, and before a lease ends. */
export function ReminderScheduleForm() {
  const { user } = useAuth();
  const canEdit = user?.role === "SUPER_ADMIN" || user?.role === "MANAGER";
  const { data, isLoading } = useReminderSchedule();
  const update = useUpdateReminderSchedule();
  const [draft, setDraft] = useState<Schedule | null>(null);

  useEffect(() => {
    if (data) setDraft(data);
  }, [data]);

  if (isLoading || !draft || !data) return <Skeleton className="h-96 rounded-2xl" />;

  const dirty = JSON.stringify(draft) !== JSON.stringify(data);
  const set = <K extends keyof Schedule>(key: K, value: Schedule[K]) =>
    setDraft({ ...draft, [key]: value });

  async function onSave() {
    if (!draft) return;
    try {
      await update.mutateAsync(draft);
      toast.success("Schedule saved", "Reminders will follow the new timing.");
    } catch (error) {
      toast.error("Schedule not saved", errorMessage(error));
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-4 p-4 md:p-5">
          <h3 className="text-sm font-semibold text-navy-800">Rent reminders</h3>
          <FormField label="Remind before the due date" htmlFor="sched-before">
            <NativeSelect
              id="sched-before"
              value={draft.daysBeforeDue}
              disabled={!canEdit}
              onChange={(e) => set("daysBeforeDue", Number(e.target.value))}
            >
              {BEFORE_OPTIONS.map((d) => (
                <option key={d} value={d}>
                  {d === 0 ? "Do not send" : `${d} day${d === 1 ? "" : "s"} before`}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <Toggle
            label="Remind on the due date"
            hint="One message on the day rent is due."
            checked={draft.onDueDate}
            disabled={!canEdit}
            onChange={(v) => set("onDueDate", v)}
          />
          <FormField label="Repeat when overdue" htmlFor="sched-overdue">
            <NativeSelect
              id="sched-overdue"
              value={draft.overdueEveryDays}
              disabled={!canEdit}
              onChange={(e) => set("overdueEveryDays", Number(e.target.value))}
            >
              {OVERDUE_OPTIONS.map((d) => (
                <option key={d} value={d}>
                  {d === 0
                    ? "Once, the day after it is due"
                    : d === 1
                      ? "Every day"
                      : `Every ${d} days`}
                </option>
              ))}
            </NativeSelect>
          </FormField>
        </Card>
        <Card className="space-y-3 p-4 md:p-5">
          <h3 className="text-sm font-semibold text-navy-800">Lease expiry alerts</h3>
          <Toggle
            label="90 days before the lease ends"
            hint="Early notice to plan a renewal."
            checked={draft.expiry90}
            disabled={!canEdit}
            onChange={(v) => set("expiry90", v)}
          />
          <Toggle
            label="60 days before the lease ends"
            hint="Follow up on the renewal."
            checked={draft.expiry60}
            disabled={!canEdit}
            onChange={(v) => set("expiry60", v)}
          />
          <Toggle
            label="30 days before the lease ends"
            hint="Final notice."
            checked={draft.expiry30}
            disabled={!canEdit}
            onChange={(v) => set("expiry30", v)}
          />
        </Card>
      </div>
      {canEdit ? (
        <StickyActionBar>
          <Button
            variant="outline"
            disabled={!dirty || update.isPending}
            onClick={() => setDraft(data)}
          >
            Undo changes
          </Button>
          <Button disabled={!dirty || update.isPending} onClick={onSave}>
            {update.isPending && <Loader2 className="animate-spin" />}
            Save schedule
          </Button>
        </StickyActionBar>
      ) : (
        <p className="text-xs text-muted-foreground">Only a manager can change the schedule.</p>
      )}
    </div>
  );
}
