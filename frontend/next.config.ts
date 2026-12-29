import type { NextConfig } from "next";

// Phone testing through one HTTPS tunnel to this server (docs/local-setup.md). Opt-in: unless
// PHONE_TUNNEL is "true", nothing here applies.
const phoneTunnel = process.env.PHONE_TUNNEL === "true";

const nextConfig: NextConfig = {
  ...(phoneTunnel && {
    // Empty origin: the browser calls /api/v1 on whichever address served the page, so the
    // phone needs no localhost address and the login cookie is first party. Wins over .env.local.
    env: { NEXT_PUBLIC_API_URL: "" },
    allowedDevOrigins: ["*.trycloudflare.com"],
  }),
  async headers() {
    return [
      {
        // Browsers must always re-check the worker so updates are picked up.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
  async rewrites() {
    // Optional same-origin proxy for hosting the app and the API on different sites (two
    // *.vercel.app projects, docs/deploy-vercel.md). The browser then calls /api/v1 on this
    // origin, so the refresh cookie stays first party and Safari keeps it. Set API_PROXY_URL to
    // the API origin and NEXT_PUBLIC_API_URL to this app's own origin. Unset: no rewrite at all.
    // PHONE_TUNNEL uses the same rewrite, towards the local API.
    const target =
      process.env.API_PROXY_URL?.trim().replace(/\/$/, "") ||
      (phoneTunnel ? "http://localhost:4000" : "");
    if (!target) return [];
    return [{ source: "/api/v1/:path*", destination: `${target}/api/v1/:path*` }];
  },
  turbopack: {
    resolveAlias: {
      // MSW marks "msw/browser" as unavailable under the "node" condition, which the server
      // pass of the bundler uses even though the module is only ever loaded in the browser.
      "msw/browser": "./node_modules/msw/lib/browser/index.js",
    },
  },
};

export default nextConfig;
