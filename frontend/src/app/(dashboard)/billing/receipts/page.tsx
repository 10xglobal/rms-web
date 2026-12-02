import type { Metadata } from "next";
import { ReceiptsView } from "@/features/billing/components/receipts-view";

export const metadata: Metadata = { title: "Receipts" };

export default function ReceiptsPage() {
  return <ReceiptsView />;
}
