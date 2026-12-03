"use client";

import { Minus, Plus } from "lucide-react";
import { STATUS_REGISTRY } from "@/components/common/status-badge";
import { TONES } from "@/components/ui/tones";
import { ITEM_CONDITIONS, type ItemCondition } from "@/lib/api";
import { cn } from "@/lib/utils";
import { CONDITION_LABELS } from "../lib/inventory";

/** Condition chips: a radio group with 44px targets, three to a row on phones. */
export function ConditionPicker({
  value,
  onChange,
  label = "Condition",
  disabled = false,
}: {
  value: ItemCondition;
  onChange: (next: ItemCondition) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-3 gap-2">
      {ITEM_CONDITIONS.map((condition) => {
        const selected = condition === value;
        const tone = STATUS_REGISTRY[condition]?.tone ?? "slate";
        return (
          <button
            key={condition}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChange(condition)}
            className={cn(
              "min-h-11 rounded-xl border px-2 text-sm font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:opacity-60",
              selected
                ? cn(TONES[tone].soft, "border-current ring-1 ring-current")
                : "bg-card text-muted-foreground hover:bg-muted",
            )}
          >
            {CONDITION_LABELS[condition]}
          </button>
        );
      })}
    </div>
  );
}

/** Minus, number and plus. The buttons are 44px so a thumb can tap them. */
export function QuantityStepper({
  value,
  onChange,
  min = 0,
  max = 999,
  label = "Quantity",
  disabled = false,
}: {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  label?: string;
  disabled?: boolean;
}) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  return (
    <div className="inline-flex items-center gap-2" role="group" aria-label={label}>
      <button
        type="button"
        aria-label={`Decrease ${label.toLowerCase()}`}
        disabled={disabled || value <= min}
        onClick={() => onChange(clamp(value - 1))}
        className="flex size-11 items-center justify-center rounded-xl border bg-card outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:opacity-50"
      >
        <Minus className="size-4" />
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label={label}
        disabled={disabled}
        value={String(value)}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "");
          onChange(clamp(digits === "" ? min : Number(digits)));
        }}
        className="tabular h-11 w-16 rounded-xl border bg-card text-center text-lg font-semibold outline-none focus-visible:border-info focus-visible:ring-[3px] focus-visible:ring-ring/30"
      />
      <button
        type="button"
        aria-label={`Increase ${label.toLowerCase()}`}
        disabled={disabled || value >= max}
        onClick={() => onChange(clamp(value + 1))}
        className="flex size-11 items-center justify-center rounded-xl border bg-card outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:opacity-50"
      >
        <Plus className="size-4" />
      </button>
    </div>
  );
}
