import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "out/**", ".data/**", "next-env.d.ts", "server/db/migrations/**"]),
  {
    // Vendored verbatim from shadcn/ui – keep the registry source untouched.
    files: ["components/ui/**/*.{ts,tsx}"],
    rules: { "@typescript-eslint/no-unused-vars": "off" },
  },
]);
