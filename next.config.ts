import type { NextConfig } from "next";
import { applicationEnvironment } from "./src/config/environment";

const config: NextConfig = {
  agentRules: false,
  distDir:
    process.env.BROWSER_TEST_PHASE === "5"
      ? ".next/phase5-browser"
      : process.env.BROWSER_TEST_PHASE === "4"
        ? ".next/phase4-browser"
        : ".next",
  logging: { serverFunctions: false, browserToTerminal: false },
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            key: "Content-Security-Policy",
            value:
              "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
          },
          ...(applicationEnvironment() !== "development" &&
          process.env.NEXTAUTH_URL?.startsWith("https://")
            ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]
            : []),
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "geolocation=(self), camera=(), microphone=()",
          },
        ],
      },
    ];
  },
};
export default config;
