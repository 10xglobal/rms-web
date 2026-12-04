"use client";

import { useEffect } from "react";
import { TriangleAlert } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";

/** Keeps the shell (sidebar, tab bar) alive when a single page crashes. */
export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <EmptyState
      as="h1"
      icon={TriangleAlert}
      tone="red"
      title="This page could not be shown"
      description="Something went wrong while loading it. Try again, or use the menu to open another page."
      action={
        <Button className="min-h-11" onClick={reset}>
          Try again
        </Button>
      }
    />
  );
}
