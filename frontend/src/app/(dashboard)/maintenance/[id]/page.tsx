import type { Metadata } from "next";
import { JobDetail } from "@/features/maintenance/components/job-detail";

export const metadata: Metadata = { title: "Maintenance job" };

export default async function MaintenanceJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <JobDetail id={id} />;
}
