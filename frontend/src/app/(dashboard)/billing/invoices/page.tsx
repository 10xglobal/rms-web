import type { Metadata } from "next";
import { InvoicesView } from "@/features/billing/components/invoices-table";
import { RoleSwitch } from "@/features/portal/components/role-switch";
import { TenantInvoices } from "@/features/portal/components/tenant-billing";

export const metadata: Metadata = { title: "Invoices" };

export default function InvoicesPage() {
  return <RoleSwitch tenant={<TenantInvoices />} staff={<InvoicesView />} />;
}
