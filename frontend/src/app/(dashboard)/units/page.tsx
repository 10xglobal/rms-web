import type { Metadata } from "next";
import { UnitsView } from "@/features/units/components/units-table";

export const metadata: Metadata = { title: "Units" };

export default function UnitsPage() {
  return <UnitsView />;
}
