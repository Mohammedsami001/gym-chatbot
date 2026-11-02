import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async redirects() {
    return [
      {
        source: "/leads",
        destination: "/clients",
        permanent: false,
      },
      {
        source: "/simulator",
        destination: "/preview",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
