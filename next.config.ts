import type { NextConfig } from "next";

/**
 * STATIC_DEMO=1 (npm run build:pages): a static website for GitHub Pages in out/.
 * - only page files (.tsx) are routes, so the API routes and the password proxy are left out;
 * - *.static.tsx / *.static.ts files win over their normal twin (the in-browser API);
 * - PAGES_BASE_PATH = "/<repo name>" (GitHub Pages serves the site under it).
 */
const staticDemo = process.env.STATIC_DEMO === "1";
const basePath = staticDemo ? (process.env.PAGES_BASE_PATH ?? "") : "";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: !staticDemo,
  partialPrefetching: !staticDemo,
  ...(staticDemo && {
    output: "export",
    basePath,
    trailingSlash: true,
    images: { unoptimized: true },
    pageExtensions: ["tsx"],
    env: { NEXT_PUBLIC_STATIC_DEMO: "1", NEXT_PUBLIC_BASE_PATH: basePath },
  }),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
    ...(staticDemo && {
      resolveExtensions: [".static.tsx", ".static.ts", ".tsx", ".ts", ".jsx", ".js", ".mjs", ".json"],
      resolveAlias: {
        "node:fs": { browser: "./src/lib/static/empty.ts" },
        "node:path": { browser: "./src/lib/static/empty.ts" },
      },
    }),
  },
};

export default nextConfig;
