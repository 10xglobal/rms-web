import type { Metadata } from "next";
import { UnitDetail } from "@/features/units/components/unit-detail";

export const metadata: Metadata = { title: "Unit" };

export default async function UnitDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <UnitDetail id={id} />;
}
