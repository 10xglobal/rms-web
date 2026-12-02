"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Home } from "lucide-react";
import { findNavTrail } from "@/lib/auth";

export function Breadcrumbs() {
  const pathname = usePathname();
  const trail = findNavTrail(pathname);

  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <li>
          <Link
            href="/dashboard"
            aria-label="Home"
            className="flex items-center hover:text-foreground"
          >
            <Home className="size-4" />
          </Link>
        </li>
        {trail
          .filter((item) => item.href !== "/dashboard")
          .map((item, index, list) => {
            const last = index === list.length - 1;
            return (
              <li key={item.label} className="flex min-w-0 items-center gap-1.5">
                <ChevronRight className="size-3.5 shrink-0" />
                {last || !item.href ? (
                  <span
                    aria-current={last ? "page" : undefined}
                    className="truncate font-semibold text-foreground"
                  >
                    {item.label}
                  </span>
                ) : (
                  <Link href={item.href} className="truncate hover:text-foreground">
                    {item.label}
                  </Link>
                )}
              </li>
            );
          })}
        {trail.length === 1 && trail[0].href === "/dashboard" && (
          <li className="flex items-center gap-1.5">
            <ChevronRight className="size-3.5" />
            <span aria-current="page" className="font-semibold text-foreground">
              Dashboard
            </span>
          </li>
        )}
      </ol>
    </nav>
  );
}
