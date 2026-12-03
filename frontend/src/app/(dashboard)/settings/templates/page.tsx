import { redirect } from "next/navigation";

export default function Page() {
  redirect("/notifications?tab=templates");
}
