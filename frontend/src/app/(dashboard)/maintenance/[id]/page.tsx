import type { Metadata } from "next";
import { JobDetail } from "@/features/maintenance/components/job-detail";
import { RequestDetail } from "@/features/portal/components/request-detail";
import { RoleSwitch } from "@/features/portal/components/role-switch";

export const metadata: Metadata = { title: "Maintenance job" };

export default async function MaintenanceJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RoleSwitch tenant={<RequestDetail id={id} />} staff={<JobDetail id={id} />} />;
}
