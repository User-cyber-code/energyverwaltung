import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
      // Lets the tests call the route handlers directly.
      "server-only": fileURLToPath(new URL("./tests/support/serverOnly.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Each test file spins up its own in-memory Postgres (PGlite); give it time.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
