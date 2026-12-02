import { CalendarRange } from "lucide-react";
import { NativeSelect } from "@/components/ui/native-select";
import { RANGE_PRESETS, type RangeId } from "../lib/range";

export function DateRangeFilter({
  value,
  onChange,
}: {
  value: RangeId;
  onChange: (id: RangeId) => void;
}) {
  return (
    <div className="relative w-full sm:w-52">
      <CalendarRange className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-muted-foreground" />
      <NativeSelect
        className="[&_select]:pl-9"
        aria-label="Date range for charts and recent payments"
        value={value}
        onChange={(e) => onChange(e.target.value as RangeId)}
      >
        {RANGE_PRESETS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}
