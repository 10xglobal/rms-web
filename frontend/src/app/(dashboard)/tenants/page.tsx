import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { TenantsTable } from "@/features/tenants/components/tenants-table";

export const metadata: Metadata = { title: "Tenants" };

export default function TenantsPage() {
  return (
    <>
      <PageHeader title="Tenants" description="Current and former tenants." />
      <TenantsTable />
    </>
  );
}
