import type { Metadata } from "next";
import { SettlementHub } from "@/features/settlements/components/settlement-hub";

export const metadata: Metadata = { title: "Move-out and settlement" };

export default async function MoveOutPage({ params }: { params: Promise<{ leaseId: string }> }) {
  const { leaseId } = await params;
  return <SettlementHub leaseId={leaseId} />;
}
