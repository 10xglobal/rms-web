import type { Metadata } from "next";
import { LoginForm } from "@/features/auth/components/login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <div>
      <h1 className="text-2xl font-bold md:text-3xl">Welcome back</h1>
      <p className="mt-2 mb-6 text-sm text-muted-foreground md:mb-8">
        Sign in to your RMS account to continue.
      </p>
      <LoginForm />
    </div>
  );
}
