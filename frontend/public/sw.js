/*
 * RMS service worker.
 * - Serves /offline.html when a page navigation fails because the device is offline.
 * - Also hosts the Mock Service Worker (MSW) so the mock API keeps working. A page can have only
 *   one service worker per scope, so MSW is registered from this file (see src/mocks/browser.ts).
 */
const CACHE = "rms-shell-v1";
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png"];

// Our navigation handler is registered first and stops propagation, so MSW never sees page loads.
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.stopImmediatePropagation();
  event.respondWith(
    fetch(event.request).catch(async () => {
      const cached = await caches.match(OFFLINE_URL);
      return cached ?? Response.error();
    }),
  );
});

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("rms-shell-") && k !== CACHE)
            .map((k) => caches.delete(k)),
        ),
      ),
  );
});

// MSW is a dev and demo tool. A missing worker file must not break the PWA.
try {
  importScripts("/mockServiceWorker.js");
} catch {
  // Not deployed, nothing to mock.
}
