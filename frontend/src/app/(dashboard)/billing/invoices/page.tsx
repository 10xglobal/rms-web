import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { InvoicesTable } from "@/features/billing/components/invoices-table";

export const metadata: Metadata = { title: "Invoices" };

export default function InvoicesPage() {
  return (
    <>
      <PageHeader title="Invoices" description="Rent invoices and their payment status." />
      <InvoicesTable />
    </>
  );
}
