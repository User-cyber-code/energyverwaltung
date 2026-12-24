import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite loads a WebAssembly build of Postgres at runtime and must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default nextConfig;
