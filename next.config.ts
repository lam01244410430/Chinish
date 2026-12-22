import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const config: NextConfig = {
  reactStrictMode: true,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  outputFileTracingIncludes: {
    "/api/strokes/[char]": ["./node_modules/hanzi-writer-data/*.json"],
    "/api/words/[id]": ["./data/sources/tatoeba/examples.tsv.gz"],
    "/dictionary/[wordId]": ["./data/sources/tatoeba/examples.tsv.gz"],
  },
};

export default withNextIntl(config);
