import { setupWorker } from "msw/browser";
import { handlers } from "./server/handlers";

let started: Promise<void> | null = null;

/** Starts the MSW service worker once. Resolves when requests are being intercepted. */
export function startMockWorker(): Promise<void> {
  started ??= setupWorker(...handlers)
    // The PWA worker (public/sw.js) imports the MSW worker, so one registration serves both.
    .start({ onUnhandledFrame: "bypass", quiet: true, serviceWorker: { url: "/sw.js" } })
    .then(() => undefined);
  return started;
}
