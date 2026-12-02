import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface InfoItem {
  label: string;
  value: ReactNode;
}

/** Label and value pairs. Two columns on phones, three from md. Empty values show a dash. */
export function InfoList({ items, className }: { items: InfoItem[]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-2 gap-x-4 gap-y-4 md:grid-cols-3", className)}>
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{item.label}</dt>
          <dd className="mt-0.5 text-sm font-medium break-words">
            {item.value === null || item.value === undefined || item.value === ""
              ? "-"
              : item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
