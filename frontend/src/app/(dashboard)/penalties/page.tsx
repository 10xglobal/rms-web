import type { Metadata } from "next";
import { ShieldAlert } from "lucide-react";
import { ModulePlaceholder } from "@/components/common/module-placeholder";

export const metadata: Metadata = { title: "Penalties" };

export default function Page() {
  return (
    <ModulePlaceholder
      title="Penalties"
      description="Late fees and rule based penalties."
      icon={ShieldAlert}
      tone="red"
      planned={[
        "Automatic late fee calculation",
        "Waive or adjust with approval",
        "Penalty ledger per tenant",
        "Rules driven by Settings",
      ]}
    />
  );
}
