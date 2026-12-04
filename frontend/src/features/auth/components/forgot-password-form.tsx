"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, CheckCircle2, Loader2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { USE_MOCKS, authApi } from "@/lib/api";
import { forgotPasswordSchema, type ForgotPasswordValues } from "../schemas/login";

export function ForgotPasswordForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  async function onSubmit(values: ForgotPasswordValues) {
    await authApi.forgotPassword(values);
    setSentTo(values.email);
  }

  if (sentTo) {
    return (
      <div className="space-y-4 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-success-soft text-success-strong">
          <CheckCircle2 className="size-7" />
        </span>
        <h1 className="text-2xl font-bold">Check your email</h1>
        <p className="text-sm text-muted-foreground">
          If an account exists for {sentTo}, we have sent instructions to reset the password.
        </p>
        {USE_MOCKS && (
          <div className="rounded-xl bg-amber-50 p-3.5 text-left text-xs leading-relaxed text-navy-800">
            <p className="font-semibold">Demo mode</p>
            <p>
              No email is sent here.{" "}
              <Link href="/reset-password?token=demo-reset" className="font-semibold underline">
                Open the reset link
              </Link>
              .
            </p>
          </div>
        )}
        <Button asChild variant="outline" className="w-full">
          <Link href="/login">Back to sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold sm:text-3xl">Forgot password</h1>
      <p className="mt-2 mb-8 text-sm text-muted-foreground">
        Enter your email and we will send you a link to reset your password.
      </p>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <div className="relative">
            <Mail className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              className="pl-9"
              aria-invalid={!!errors.email}
              {...register("email")}
            />
          </div>
          {errors.email && <p className="text-xs text-danger-strong">{errors.email.message}</p>}
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="animate-spin" />}
          Send reset link
        </Button>
        <Link
          href="/login"
          className="flex min-h-11 items-center justify-center gap-1.5 text-sm font-medium text-info hover:underline"
        >
          <ArrowLeft className="size-4" /> Back to sign in
        </Link>
      </form>
    </div>
  );
}
