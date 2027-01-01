import type { NextConfig } from "next";

/**
 * What a page of the portal may load. Everything comes from our own server, so
 * a smuggled-in script could neither load further code nor send data elsewhere.
 * Next.js writes small inline scripts into each page, hence 'unsafe-inline';
 * 'unsafe-eval' is only needed by `npm run dev`.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const nextConfig: NextConfig = {
  // Does not tell visitors which software the server runs.
  poweredByHeader: false,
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
        { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
        // Browsers use HTTPS only from now on (ignored on http://localhost).
        { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        // One-time links (/invite/…) never leave the portal as "referrer".
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
      ],
    },
  ],
};

export default nextConfig;
