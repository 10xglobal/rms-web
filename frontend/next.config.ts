import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    resolveAlias: {
      // MSW marks "msw/browser" as unavailable under the "node" condition, which the server
      // pass of the bundler uses even though the module is only ever loaded in the browser.
      "msw/browser": "./node_modules/msw/lib/browser/index.js",
    },
  },
};

export default nextConfig;
