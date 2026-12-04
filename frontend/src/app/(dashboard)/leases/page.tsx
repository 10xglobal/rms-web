import type { Metadata } from "next";
import { LeasesView } from "@/features/leases/components/leases-table";
import { RoleSwitch } from "@/features/portal/components/role-switch";
import { TenantLeases } from "@/features/portal/components/tenant-leases";

export const metadata: Metadata = { title: "Leases" };

export default function LeasesPage() {
  return <RoleSwitch tenant={<TenantLeases />} staff={<LeasesView />} />;
}
