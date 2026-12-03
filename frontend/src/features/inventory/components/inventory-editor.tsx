"use client";

import { useEffect, useMemo, useState } from "react";
import { Camera, Package, Plus, Search, TriangleAlert, Wallet } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { EmptyState } from "@/components/common/empty-state";
import { Fab } from "@/components/common/fab";
import { IconTile } from "@/components/common/icon-tile";
import { KpiCard } from "@/components/common/kpi-card";
import { MoneyText } from "@/components/common/money-text";
import { CardListSkeleton } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { ALL_ROWS, errorMessage, type InventoryItem, type Unit } from "@/lib/api";
import { useUnits } from "@/features/units/hooks/use-units";
import { useInventory, useRemoveInventoryItem } from "../hooks/use-inventory";
import {
  CATEGORY_ICONS,
  CATEGORY_TONES,
  groupByCategory,
  itemsNeedingAttention,
  replacementValueCents,
} from "../lib/inventory";
import { ItemFormDialog } from "./item-form-dialog";

function ItemCard({ item, onOpen }: { item: InventoryItem; onOpen: () => void }) {
  const Icon = CATEGORY_ICONS[item.category];
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full min-w-0 items-start gap-3 rounded-2xl border bg-card p-3 text-left shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
    >
      <IconTile icon={Icon} tone={CATEGORY_TONES[item.category]} variant="soft" />
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <span className="text-sm font-semibold break-words">{item.name}</span>
          <StatusBadge status={item.condition} className="shrink-0" />
        </span>
        <span className="mt-0.5 block text-xs text-muted-foreground">
          Quantity {item.quantity}, <MoneyText cents={item.replacementCostCents} /> each
        </span>
        {item.remarks && (
          <span className="mt-1 block text-xs break-words text-muted-foreground">
            {item.remarks}
          </span>
        )}
        {item.photos.length > 0 && (
          <span className="mt-1.5 inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Camera className="size-3.5" /> {item.photos.length}{" "}
            {item.photos.length === 1 ? "photo" : "photos"}
          </span>
        )}
      </span>
    </button>
  );
}

/** One unit's inventory, grouped by category. SA and MG edit everything, MT updates condition and photos. */
export function InventoryEditor({
  unitId,
  onUnitChange,
  canManage,
  addOpen,
  onAddClose,
}: {
  unitId: string;
  onUnitChange: (id: string) => void;
  /** SA and MG: add, edit and delete. Others may only update condition, remarks and photos. */
  canManage: boolean;
  addOpen: boolean;
  onAddClose: (open: boolean) => void;
}) {
  const units = useUnits();
  const inventory = useInventory({ ...ALL_ROWS, unitId });
  const removeItem = useRemoveInventoryItem();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [removing, setRemoving] = useState<InventoryItem | null>(null);

  const unitList: Unit[] = useMemo(() => units.data?.items ?? [], [units.data]);
  const unit = unitList.find((u) => u.id === unitId);
  const items = useMemo(() => inventory.data?.items ?? [], [inventory.data]);
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? items.filter((i) => i.name.toLowerCase().includes(q)) : items;
  }, [items, search]);
  const groups = useMemo(() => groupByCategory(visible), [visible]);
  const loading = inventory.isLoading || units.isLoading || !unitId;

  // Open on the first unit until one is picked.
  const firstUnit = unitList[0]?.id;
  useEffect(() => {
    if (!unitId && firstUnit) onUnitChange(firstUnit);
  }, [unitId, firstUnit, onUnitChange]);

  async function confirmRemove() {
    if (!removing) return;
    try {
      await removeItem.mutateAsync(removing.id);
      toast.success("Item removed", `${removing.name} was removed from the inventory.`);
      setEditing(null);
    } catch (error) {
      toast.error("Item not removed", errorMessage(error));
    }
  }

  return (
    <div>
      <div className="mb-4 space-y-1.5 md:max-w-sm">
        <Label htmlFor="inventory-unit">Unit</Label>
        <NativeSelect
          id="inventory-unit"
          value={unitId}
          onChange={(e) => onUnitChange(e.target.value)}
        >
          {unitList.map((u) => (
            <option key={u.id} value={u.id}>
              {u.unitNo}
              {u.currentTenantName ? ` (${u.currentTenantName})` : " (vacant)"}
            </option>
          ))}
        </NativeSelect>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 lg:gap-4">
        <KpiCard label="Items" value={items.length} icon={Package} tone="purple" />
        <KpiCard
          label="Need attention"
          value={itemsNeedingAttention(items)}
          icon={TriangleAlert}
          tone="orange"
        />
        <KpiCard
          label="Replacement value"
          value={<MoneyText cents={replacementValueCents(items)} />}
          icon={Wallet}
          tone="teal"
          className="col-span-2 md:col-span-1"
        />
      </div>

      <div className="relative mb-4 md:max-w-sm">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          inputMode="search"
          enterKeyHint="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search this unit's items"
          aria-label="Search items"
          className="rounded-full pl-9 md:rounded-xl"
        />
      </div>

      {loading ? (
        <CardListSkeleton />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={Package}
          tone="purple"
          title={items.length === 0 ? "No inventory recorded" : "No item matches"}
          description={
            items.length === 0
              ? "Record the furniture, appliances, fixtures, keys and fittings of this unit."
              : "Try a different search."
          }
          action={
            canManage &&
            items.length === 0 && (
              <Button onClick={() => onAddClose(true)}>
                <Plus /> Add item
              </Button>
            )
          }
        />
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <section key={group.category} aria-label={group.label}>
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-navy-800">
                {group.label}
                <span className="tabular rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                  {group.items.length}
                </span>
              </h2>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {group.items.map((item) => (
                  <ItemCard key={item.id} item={item} onOpen={() => setEditing(item)} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {unit && (
        <ItemFormDialog
          open={addOpen || editing !== null}
          onClose={() => {
            onAddClose(false);
            setEditing(null);
          }}
          unitId={unit.id}
          unitNo={unit.unitNo}
          item={editing}
          restricted={!canManage}
          onDelete={canManage ? (item) => setRemoving(item) : undefined}
        />
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(next) => !next && setRemoving(null)}
        title="Remove this item?"
        description={
          removing ? `${removing.name} will be taken off the inventory of this unit.` : undefined
        }
        confirmLabel="Remove"
        destructive
        onConfirm={confirmRemove}
      />
      {canManage && unit && <Fab label="Add item" icon={Plus} onClick={() => onAddClose(true)} />}
    </div>
  );
}
