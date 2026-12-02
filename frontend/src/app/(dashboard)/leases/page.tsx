import type { Metadata } from "next";
import { LeasesView } from "@/features/leases/components/leases-table";

export const metadata: Metadata = { title: "Leases" };

export default function LeasesPage() {
  return <LeasesView />;
}
