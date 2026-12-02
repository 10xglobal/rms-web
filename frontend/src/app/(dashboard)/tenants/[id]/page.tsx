import type { Metadata } from "next";
import { TenantDetail } from "@/features/tenants/components/tenant-detail";

export const metadata: Metadata = { title: "Tenant" };

export default async function TenantDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TenantDetail id={id} />;
}
