import type { Metadata } from "next";
import { SignView } from "@/features/portal/components/sign-view";

export const metadata: Metadata = { title: "Sign" };

export default function Page() {
  return <SignView />;
}
