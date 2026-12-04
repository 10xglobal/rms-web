"use client";

import type { ReactNode } from "react";
import { useAuth } from "@/lib/auth";

/** Shows the tenant version of a screen to tenants and the staff version to everyone else. */
export function RoleSwitch({ tenant, staff }: { tenant: ReactNode; staff: ReactNode }) {
  const { user } = useAuth();
  return <>{user?.role === "TENANT" ? tenant : staff}</>;
}
