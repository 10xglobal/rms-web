import type { Metadata } from "next";
import { LeaseDetail } from "@/features/leases/components/lease-detail";

export const metadata: Metadata = { title: "Lease" };

export default async function LeaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LeaseDetail id={id} />;
}
