import type { Metadata } from "next";
import { ReportPage } from "@/features/reports/components/report-page";

export const metadata: Metadata = { title: "Report" };

export default async function Page({ params }: { params: Promise<{ report: string }> }) {
  const { report } = await params;
  return <ReportPage slug={report} />;
}
