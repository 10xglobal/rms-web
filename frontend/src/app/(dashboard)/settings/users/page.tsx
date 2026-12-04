import type { Metadata } from "next";
import { UsersView } from "@/features/settings/components/users-view";

export const metadata: Metadata = { title: "Users and Roles" };

export default function Page() {
  return <UsersView />;
}
