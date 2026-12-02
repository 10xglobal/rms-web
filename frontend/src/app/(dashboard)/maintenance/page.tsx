import type { Metadata } from "next";
import { Wrench } from "lucide-react";
import { ModulePlaceholder } from "@/components/common/module-placeholder";

export const metadata: Metadata = { title: "Maintenance" };

export default function Page() {
  return (
    <ModulePlaceholder
      title="Maintenance"
      description="Maintenance requests from report to resolved."
      icon={Wrench}
      tone="orange"
      planned={[
        "Request board with status pipeline",
        "Assign to maintenance staff",
        "Photos and notes",
        "Cost tracking linked to expenses",
      ]}
    />
  );
}
