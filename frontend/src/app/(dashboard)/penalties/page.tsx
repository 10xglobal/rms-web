import type { Metadata } from "next";
import { PenaltiesView } from "@/features/penalties/components/penalties-view";

export const metadata: Metadata = { title: "Penalties" };

export default function PenaltiesPage() {
  return <PenaltiesView />;
}
