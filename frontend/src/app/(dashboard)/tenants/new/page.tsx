import type { Metadata } from "next";
import { TenantFormPage } from "@/features/tenants/components/tenant-form-page";

export const metadata: Metadata = { title: "New tenant" };

export default function NewTenantPage() {
  return <TenantFormPage />;
}
