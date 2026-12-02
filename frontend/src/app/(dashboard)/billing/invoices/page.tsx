import type { Metadata } from "next";
import { InvoicesView } from "@/features/billing/components/invoices-table";

export const metadata: Metadata = { title: "Invoices" };

export default function InvoicesPage() {
  return <InvoicesView />;
}
