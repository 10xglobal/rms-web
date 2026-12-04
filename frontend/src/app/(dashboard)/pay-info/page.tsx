import type { Metadata } from "next";
import { PayInfoView } from "@/features/portal/components/pay-info-view";

export const metadata: Metadata = { title: "Pay info" };

export default function Page() {
  return <PayInfoView />;
}
