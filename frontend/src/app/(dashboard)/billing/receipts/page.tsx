import type { Metadata } from "next";
import { ReceiptText } from "lucide-react";
import { ModulePlaceholder } from "@/components/common/module-placeholder";

export const metadata: Metadata = { title: "Receipts" };

export default function Page() {
  return (
    <ModulePlaceholder
      title="Receipts"
      description="Issued receipts for received payments."
      icon={ReceiptText}
      tone="teal"
      planned={[
        "Receipt list and PDF download",
        "Reissue and void with reason",
        "Email receipt to tenant",
        "Numbering series",
      ]}
    />
  );
}
