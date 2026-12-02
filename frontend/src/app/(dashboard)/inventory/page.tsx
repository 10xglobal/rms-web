import type { Metadata } from "next";
import { ClipboardCheck } from "lucide-react";
import { ModulePlaceholder } from "@/components/common/module-placeholder";

export const metadata: Metadata = { title: "Inventory and Inspections" };

export default function Page() {
  return (
    <ModulePlaceholder
      title="Inventory and Inspections"
      description="Unit inventory and condition inspections."
      icon={ClipboardCheck}
      tone="purple"
      planned={[
        "Inventory checklist per unit",
        "Move-in and move-out inspections",
        "Photo evidence",
        "Condition comparison",
      ]}
    />
  );
}
