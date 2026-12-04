import type { Metadata } from "next";
import { StatementsView } from "@/features/portal/components/statements-view";

export const metadata: Metadata = { title: "Statements" };

export default function Page() {
  return <StatementsView />;
}
