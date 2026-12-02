import type { Metadata } from "next";
import { TenantFormPage } from "@/features/tenants/components/tenant-form-page";

export const metadata: Metadata = { title: "Edit tenant" };

export default async function EditTenantPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TenantFormPage id={id} />;
}
