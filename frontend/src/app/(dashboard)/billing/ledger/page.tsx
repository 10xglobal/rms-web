import type { Metadata } from "next";
import { LedgerView } from "@/features/billing/components/ledger-view";

export const metadata: Metadata = { title: "Tenant ledger" };

export default function LedgerPage() {
  return <LedgerView />;
}
