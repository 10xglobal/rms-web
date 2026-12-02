import type { Metadata } from "next";
import { Users } from "lucide-react";
import { ModulePlaceholder } from "@/components/common/module-placeholder";

export const metadata: Metadata = { title: "Users and Roles" };

export default function Page() {
  return (
    <ModulePlaceholder
      title="Users and Roles"
      description="Staff accounts and what each role can do."
      icon={Users}
      tone="purple"
      planned={[
        "Invite and deactivate users",
        "Assign roles",
        "Role permission matrix",
        "Sign in activity",
      ]}
    />
  );
}
