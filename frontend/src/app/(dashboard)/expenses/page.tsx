import type { Metadata } from "next";
import { Receipt } from "lucide-react";
import { ModulePlaceholder } from "@/components/common/module-placeholder";

export const metadata: Metadata = { title: "Expenses" };

export default function Page() {
  return (
    <ModulePlaceholder
      title="Expenses"
      description="Operating costs of the housing complex."
      icon={Receipt}
      tone="pink"
      planned={[
        "Record expenses with receipts",
        "Categories and vendors",
        "Approval workflow",
        "Monthly expense summary",
      ]}
    />
  );
}
