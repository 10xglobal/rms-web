import type { Metadata } from "next";
import { ReceiptsView } from "@/features/billing/components/receipts-view";
import { RoleSwitch } from "@/features/portal/components/role-switch";
import { TenantReceipts } from "@/features/portal/components/tenant-billing";

export const metadata: Metadata = { title: "Receipts" };

export default function ReceiptsPage() {
  return <RoleSwitch tenant={<TenantReceipts />} staff={<ReceiptsView />} />;
}
