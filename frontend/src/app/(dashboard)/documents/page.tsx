import type { Metadata } from "next";
import { DocumentsView } from "@/features/portal/components/documents-view";

export const metadata: Metadata = { title: "Documents" };

export default function Page() {
  return <DocumentsView />;
}
