"use client";

import { useRouter } from "next/navigation";
import { UserX } from "lucide-react";
import { BackLink } from "@/components/common/back-link";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { SectionCard } from "@/components/common/section-card";
import { Skeleton } from "@/components/ui/skeleton";
import type { Id } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTenant } from "../hooks/use-tenants";
import { TenantForm } from "./tenant-form";

/** Full screen create (no id) or edit (with id) page for a tenant. */
export function TenantFormPage({ id }: { id?: Id }) {
  const router = useRouter();
  const { user } = useAuth();
  const { data: tenant, isLoading, isError } = useTenant(id);
  const canWrite = user?.role === "SUPER_ADMIN" || user?.role === "MANAGER";
  const back = id ? `/tenants/${id}` : "/tenants";

  if (!canWrite) {
    return (
      <SectionCard>
        <EmptyState title="No access" description="Only managers can add or edit tenants." />
      </SectionCard>
    );
  }
  if (id && isLoading) return <Skeleton className="h-96 w-full rounded-2xl" />;
  if (id && (isError || !tenant)) {
    return (
      <>
        <BackLink href="/tenants" label="Tenants" />
        <SectionCard>
          <EmptyState icon={UserX} title="Tenant not found" />
        </SectionCard>
      </>
    );
  }

  return (
    <>
      <BackLink href={back} label={tenant ? tenant.fullName : "Tenants"} />
      <PageHeader
        title={tenant ? "Edit tenant" : "New tenant"}
        description={
          tenant ? "Update the contact and ID details." : "Record the details of a new tenant."
        }
      />
      <div className="mx-auto max-w-3xl">
        <TenantForm
          tenant={tenant}
          onCancel={() => router.push(back)}
          onSaved={(saved) => router.push(`/tenants/${saved.id}`)}
        />
      </div>
    </>
  );
}
