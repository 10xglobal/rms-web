import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
    const target = process.env.API_PROXY_URL?.trim().replace(/\/$/, "");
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
