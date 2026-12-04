"use client";

import { useEffect } from "react";
import { ErrorView } from "@/components/common/error-view";
import { Button } from "@/components/ui/button";

export default function AppError({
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
    <ErrorView
      title="Something went wrong"
      description="An unexpected error stopped this page from loading. You can try again or go back to the dashboard."
    >
      <Button className="min-h-11" onClick={reset}>
        Try again
      </Button>
      <Button asChild variant="outline" className="min-h-11">
        <a href="/dashboard">Back to dashboard</a>
      </Button>
    </ErrorView>
  );
}
