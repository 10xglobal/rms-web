import type { Metadata } from "next";
import { InspectionDetail } from "@/features/inventory/components/inspection-detail";

export const metadata: Metadata = { title: "Inspection" };

export default async function InspectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <InspectionDetail id={id} />;
}
