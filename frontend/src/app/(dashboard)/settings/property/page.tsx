import type { Metadata } from "next";
import { PropertyView } from "@/features/settings/components/property-view";

export const metadata: Metadata = { title: "Property Profile" };

export default function Page() {
  return <PropertyView />;
}
