import type { Metadata } from "next";
import { RatesView } from "@/features/settings/components/rates-view";

export const metadata: Metadata = { title: "Rates and Rules" };

export default function Page() {
  return <RatesView />;
}
