import type { Metadata } from "next";
import { InventoryView } from "@/features/inventory/components/inventory-view";

export const metadata: Metadata = { title: "Inventory and Inspections" };

export default function InventoryPage() {
  return <InventoryView />;
}
