import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/layout/logo";

/** Full-screen message used by the 404 page and the error boundaries. */
export function ErrorView({
  code,
  title,
  description,
  children,
  className,
}: {
  code?: string;
  title: string;
  description: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <main
      className={cn(
        "flex min-h-dvh flex-col items-center justify-center bg-background px-6 py-12 text-center",
        className,
      )}
    >
      <Logo />
      <div className="mt-10 w-full max-w-md rounded-3xl border bg-card p-8 shadow-sm">
        {code && <p className="text-5xl font-bold tracking-tight text-amber-600">{code}</p>}
        <h1 className="mt-3 text-xl font-semibold text-foreground">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{description}</p>
        {children && (
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">{children}</div>
        )}
      </div>
    </main>
  );
}
