import type { Metadata } from "next";
import { FileSignature } from "lucide-react";
import { ModulePlaceholder } from "@/components/common/module-placeholder";

export const metadata: Metadata = { title: "Leases" };

export default function Page() {
  return (
    <ModulePlaceholder
      title="Leases"
      description="Rental agreements, terms and renewals."
      icon={FileSignature}
      tone="navy"
      planned={[
        "Lease list with status pipeline",
        "Create and renew agreements",
        "Expiry alerts 30 and 60 days ahead",
        "Deposit and rent schedule per lease",
      ]}
    />
  );
}
