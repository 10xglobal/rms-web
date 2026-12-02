import type { Metadata } from "next";
import { Bell } from "lucide-react";
import { ModulePlaceholder } from "@/components/common/module-placeholder";

export const metadata: Metadata = { title: "Notifications" };

export default function Page() {
  return (
    <ModulePlaceholder
      title="Notifications"
      description="Alerts and messages sent by the system."
      icon={Bell}
      tone="amber"
      planned={[
        "In app notification inbox",
        "Mark as read",
        "Email and SMS delivery log",
        "Per user preferences",
      ]}
    />
  );
}
