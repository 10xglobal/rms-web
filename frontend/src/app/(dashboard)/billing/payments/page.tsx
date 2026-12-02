import type { Metadata } from "next";
import { BadgeDollarSign } from "lucide-react";
import { ModulePlaceholder } from "@/components/common/module-placeholder";

export const metadata: Metadata = { title: "Payments" };

export default function Page() {
  return (
    <ModulePlaceholder
      title="Payments"
      description="Record and reconcile rent payments."
      icon={BadgeDollarSign}
      tone="green"
      planned={[
        "Record cash, bank transfer and card payments",
        "Allocate payments to invoices",
        "Reconciliation against bank statements",
        "Payment history per tenant",
      ]}
    />
  );
}
