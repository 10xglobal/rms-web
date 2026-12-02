import type { Metadata } from "next";
import { FileText } from "lucide-react";
import { ModulePlaceholder } from "@/components/common/module-placeholder";

export const metadata: Metadata = { title: "Templates" };

export default function Page() {
  return (
    <ModulePlaceholder
      title="Templates"
      description="Invoice, receipt and notice templates."
      icon={FileText}
      tone="teal"
      planned={[
        "Invoice and receipt layout",
        "Email and SMS wording",
        "Lease agreement template",
        "Preview with sample data",
      ]}
    />
  );
}
