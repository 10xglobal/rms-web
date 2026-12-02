import type { Metadata } from "next";
import { BadgeDollarSign } from "lucide-react";
import { ModulePlaceholder } from "@/components/common/module-placeholder";

export const metadata: Metadata = { title: "Rates and Rules" };

export default function Page() {
  return (
    <ModulePlaceholder
      title="Rates and Rules"
      description="Rent rates, penalties and billing rules."
      icon={BadgeDollarSign}
      tone="amber"
      planned={[
        "Rent rates per unit type",
        "Late fee and grace period rules",
        "Deposit rules",
        "Effective dating of changes",
      ]}
    />
  );
}
