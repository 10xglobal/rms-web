"use client";

import "./globals.css";

/** Last resort boundary: replaces the root layout, so it brings its own html and body. */
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body>
        <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-6 text-center">
          <div className="w-full max-w-md rounded-3xl border bg-card p-8 shadow-sm">
            <h1 className="text-xl font-semibold text-foreground">RMS could not start</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              A critical error occurred. Reload the page to try again.
            </p>
            <button
              type="button"
              onClick={reset}
              className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-medium text-primary-foreground"
            >
              Reload
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
