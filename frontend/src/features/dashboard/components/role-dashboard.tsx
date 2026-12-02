"use client";

import { Home } from "lucide-react";
import { ModulePlaceholder } from "@/components/common/module-placeholder";
import { PageHeader } from "@/components/common/page-header";
import { useAuth } from "@/lib/auth";
import { DashboardOverview } from "./dashboard-overview";

/** Staff roles see complex wide figures, tenants get their own (placeholder) view. */
export function RoleDashboard() {
  const { user } = useAuth();

  if (user?.role === "TENANT") {
    return (
      <ModulePlaceholder
        title="My dashboard"
        description="Your lease, balance and requests."
        icon={Home}
        tone="blue"
        planned={[
          "Current lease and next due date",
          "Outstanding balance and pay now",
          "Recent receipts",
          "Open maintenance requests",
        ]}
      />
    );
  }

  return (
    <>
      <PageHeader
        title={`Good day, ${user?.name.split(" ")[0] ?? ""}`}
        description="Here is how the complex is doing today."
      />
      <DashboardOverview />
    </>
  );
}
