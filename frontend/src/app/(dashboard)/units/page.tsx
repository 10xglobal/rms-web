import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { UnitsTable } from "@/features/units/components/units-table";

export const metadata: Metadata = { title: "Units" };

export default function UnitsPage() {
  return (
    <>
      <PageHeader
        title="Units"
        description="All units in the housing complex and their current status."
      />
      <UnitsTable />
    </>
  );
}
