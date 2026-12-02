import type { Metadata } from "next";
import { LoginForm } from "@/features/auth/components/login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <div>
      <h1 className="text-2xl font-bold sm:text-3xl">Welcome back</h1>
      <p className="mt-2 mb-8 text-sm text-muted-foreground">
        Sign in to your RMS account to continue.
      </p>
      <LoginForm />
    </div>
  );
}
