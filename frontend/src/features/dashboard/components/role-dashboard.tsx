"use client";

import { useAuth } from "@/lib/auth";
import { TenantHome } from "@/features/portal/components/tenant-home";
import { DashboardOverview } from "./dashboard-overview";

/** Staff roles see complex wide figures, tenants get their own home screen. */
export function RoleDashboard() {
  const { user } = useAuth();

  if (user?.role === "TENANT") return <TenantHome />;

  return (
    <DashboardOverview firstName={user?.name.split(" ")[0] ?? ""} role={user?.role ?? "MANAGER"} />
  );
}
