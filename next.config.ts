import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const config: NextConfig = {
  reactStrictMode: true,
  outputFileTracingIncludes: {
    "/api/strokes/[char]": ["./node_modules/hanzi-writer-data/*.json"],
    "/api/words/[id]": ["./data/sources/tatoeba/examples.tsv.gz"],
    "/dictionary/[wordId]": ["./data/sources/tatoeba/examples.tsv.gz"],
  },
};

export default withNextIntl(config);
