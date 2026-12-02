import type { Metadata } from "next";
import { Handshake } from "lucide-react";
import { ModulePlaceholder } from "@/components/common/module-placeholder";

export const metadata: Metadata = { title: "Settlements" };

export default function Page() {
  return (
    <ModulePlaceholder
      title="Settlements"
      description="Move-out deposit settlements."
      icon={Handshake}
      tone="green"
      planned={[
        "Step pipeline: inspection to settlement",
        "Deductions and refund calculation",
        "Tenant and manager signatures",
        "Settlement statement PDF",
      ]}
    />
  );
}
