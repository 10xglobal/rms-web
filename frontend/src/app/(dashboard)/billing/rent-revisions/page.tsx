import type { Metadata } from "next";
import { RentRevisionsView } from "@/features/billing/components/rent-revisions-view";

export const metadata: Metadata = { title: "Rent revisions" };

export default function RentRevisionsPage() {
  return <RentRevisionsView />;
}
