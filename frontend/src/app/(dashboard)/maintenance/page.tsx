import type { Metadata } from "next";
import { MaintenanceView } from "@/features/maintenance/components/maintenance-view";
import { RequestsView } from "@/features/portal/components/requests-view";
import { RoleSwitch } from "@/features/portal/components/role-switch";

export const metadata: Metadata = { title: "Maintenance" };

export default function MaintenancePage() {
  return <RoleSwitch tenant={<RequestsView />} staff={<MaintenanceView />} />;
}
