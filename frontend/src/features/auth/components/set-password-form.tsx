"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Loader2, LockKeyhole, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, authApi, errorMessage } from "@/lib/api";
import { setPasswordSchema, type SetPasswordValues } from "../schemas/login";

const COPY = {
  reset: {
    title: "Choose a new password",
    intro: "Pick a password you have not used here before.",
    submit: "Reset password",
    doneTitle: "Password updated",
    doneText: "You can now sign in with your new password.",
    deadLink: "/forgot-password",
    deadLabel: "Request a new link",
  },
  invite: {
    title: "Welcome, set your password",
    intro: "Choose a password to finish setting up your account.",
    submit: "Set password",
    doneTitle: "You are all set",
    doneText: "Your password is saved. Sign in to get started.",
    deadLink: "/login",
    deadLabel: "Back to sign in",
  },
} as const;

/**
 * Shared by the reset password page (link from the forgot password email) and the set password
 * page (link from the invite email). The one time token comes from the `token` query parameter.
 */
export function SetPasswordForm({ mode }: { mode: "reset" | "invite" }) {
  const copy = COPY[mode];
  const token = useSearchParams().get("token") ?? "";
  const [done, setDone] = useState(false);
  const [deadLink, setDeadLink] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SetPasswordValues>({
    resolver: zodResolver(setPasswordSchema),
    defaultValues: { password: "", confirm: "" },
  });

  async function onSubmit(values: SetPasswordValues) {
    setServerError(null);
    try {
      const body = { token, password: values.password };
      if (mode === "reset") await authApi.resetPassword(body);
      else await authApi.setPassword(body);
      setDone(true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 410) setDeadLink(error.message);
      else setServerError(errorMessage(error));
    }
  }

  if (done) {
    return (
      <div className="space-y-4 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-success-soft text-success-strong">
          <CheckCircle2 className="size-7" />
        </span>
        <h1 className="text-2xl font-bold">{copy.doneTitle}</h1>
        <p className="text-sm text-muted-foreground">{copy.doneText}</p>
        <Button asChild size="lg" className="w-full">
          <Link href="/login">Go to sign in</Link>
        </Button>
      </div>
    );
  }

  if (!token || deadLink) {
    return (
      <div className="space-y-4 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-danger-soft text-danger-strong">
          <TriangleAlert className="size-7" />
        </span>
        <h1 className="text-2xl font-bold">Link not valid</h1>
        <p className="text-sm text-muted-foreground">
          {deadLink ?? "This link is incomplete. Open it again from your email."}
        </p>
        <Button asChild variant="outline" size="lg" className="w-full">
          <Link href={copy.deadLink}>{copy.deadLabel}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold sm:text-3xl">{copy.title}</h1>
      <p className="mt-2 mb-8 text-sm text-muted-foreground">{copy.intro}</p>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        {serverError && (
          <p
            role="alert"
            className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger-strong"
          >
            {serverError}
          </p>
        )}
        <div className="space-y-2">
          <Label htmlFor="password">New password</Label>
          <div className="relative">
            <LockKeyhole className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              className="pl-9"
              aria-invalid={!!errors.password}
              {...register("password")}
            />
          </div>
          <p className="text-xs text-muted-foreground">At least 8 characters.</p>
          {errors.password && (
            <p className="text-xs text-danger-strong">{errors.password.message}</p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm">Repeat password</Label>
          <div className="relative">
            <LockKeyhole className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="confirm"
              type="password"
              autoComplete="new-password"
              className="pl-9"
              aria-invalid={!!errors.confirm}
              {...register("confirm")}
            />
          </div>
          {errors.confirm && <p className="text-xs text-danger-strong">{errors.confirm.message}</p>}
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="animate-spin" />}
          {copy.submit}
        </Button>
      </form>
    </div>
  );
}
