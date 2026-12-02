import type { Metadata } from "next";
import { BarChart3 } from "lucide-react";
import { ModulePlaceholder } from "@/components/common/module-placeholder";

export const metadata: Metadata = { title: "Reports" };

export default function Page() {
  return (
    <ModulePlaceholder
      title="Reports"
      description="Financial and occupancy reporting."
      icon={BarChart3}
      tone="blue"
      planned={[
        "Collections and arrears",
        "Occupancy and vacancy trends",
        "Expense and profit summary",
        "Export to PDF and CSV",
      ]}
    />
  );
}
