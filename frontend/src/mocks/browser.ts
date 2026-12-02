import { setupWorker } from "msw/browser";
import { handlers } from "./server/handlers";

let started: Promise<void> | null = null;

/** Starts the MSW service worker once. Resolves when requests are being intercepted. */
export function startMockWorker(): Promise<void> {
  started ??= setupWorker(...handlers)
    .start({ onUnhandledFrame: "bypass", quiet: true })
    .then(() => undefined);
  return started;
}
