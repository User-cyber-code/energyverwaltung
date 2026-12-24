import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite loads a WebAssembly build of Postgres at runtime and must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
  // The portal shows images as they are; this closes the public /_next/image endpoint.
  images: { unoptimized: true },
  // Customer data: never list the portal in search engines, never show it inside another site.
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ],
    },
  ],
};

export default nextConfig;
