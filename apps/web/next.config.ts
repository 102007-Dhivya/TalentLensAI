import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // cacheComponents is intentionally omitted — it conflicts with
  // route-segment config (force-dynamic) used by API routes.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
