import type { Metadata } from "next";
import { SettlementsView } from "@/features/settlements/components/settlements-view";

export const metadata: Metadata = { title: "Settlements" };

export default function SettlementsPage() {
  return <SettlementsView />;
}
