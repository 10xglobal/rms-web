"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { Fab } from "@/components/common/fab";
import { PageHeader } from "@/components/common/page-header";
import { PullToRefresh } from "@/components/common/pull-to-refresh";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/lib/auth";
import { useInvalidate } from "@/lib/query/invalidate";
import { canCreateInspection } from "../lib/inspections";
import { InspectionFormDialog } from "./inspection-form-dialog";
import { InspectionsList } from "./inspections-list";
import { InventoryEditor } from "./inventory-editor";

type Tab = "inventory" | "inspections";

function InventoryContent() {
  const router = useRouter();
  const params = useSearchParams();
  const invalidate = useInvalidate();
  const { user } = useAuth();
  const role = user?.role;
  const isTenant = role === "TENANT";
  const canManage = role === "SUPER_ADMIN" || role === "MANAGER";
  const canStart = canCreateInspection(role);

  // Tenants only see their inspections. Everyone else starts on the inventory.
  const requested = params.get("tab") === "inspections" ? "inspections" : "inventory";
  const tab: Tab = isTenant ? "inspections" : requested;
  const [unitId, setUnitId] = useState(params.get("unit") ?? "");
  const [adding, setAdding] = useState(false);

  const newInspection = params.get("new") === "1" && canStart;
  const go = (next: Tab) => router.replace(`/inventory?tab=${next}`, { scroll: false });

  return (
    <PullToRefresh onRefresh={() => invalidate("inventory", "inspections")}>
      <PageHeader
        title={isTenant ? "Inspections" : "Inventory and inspections"}
        description={
          isTenant
            ? "Your move-in and move-out inspections. Review them and sign."
            : "What is in every unit, and how it looked at move-in and move-out."
        }
        actions={
          canStart && (
            <Button asChild className="hidden lg:inline-flex">
              <Link href="/inventory?tab=inspections&new=1">
                <Plus /> New inspection
              </Link>
            </Button>
          )
        }
      />
      <Tabs value={tab} onValueChange={(v) => go(v as Tab)}>
        {!isTenant && (
          <TabsList className="mb-4">
            <TabsTrigger value="inventory">Unit inventory</TabsTrigger>
            <TabsTrigger value="inspections">Inspections</TabsTrigger>
          </TabsList>
        )}
        {!isTenant && (
          <TabsContent value="inventory">
            <InventoryEditor
              unitId={unitId}
              onUnitChange={setUnitId}
              canManage={canManage}
              addOpen={adding}
              onAddClose={setAdding}
            />
          </TabsContent>
        )}
        <TabsContent value="inspections">
          <InspectionsList />
          {canStart && (
            <Fab label="New inspection" icon={Plus} href="/inventory?tab=inspections&new=1" />
          )}
        </TabsContent>
      </Tabs>
      {canStart && (
        <InspectionFormDialog
          open={newInspection}
          onClose={() => router.replace("/inventory?tab=inspections", { scroll: false })}
          onCreated={(inspection) => router.push(`/inventory/inspections/${inspection.id}`)}
        />
      )}
    </PullToRefresh>
  );
}

/** `?new=1` opens the new inspection dialog, so the content sits inside Suspense. */
export function InventoryView() {
  return (
    <Suspense fallback={null}>
      <InventoryContent />
    </Suspense>
  );
}
