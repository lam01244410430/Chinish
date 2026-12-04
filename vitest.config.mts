import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: { include: ["tests/unit/**/*.test.ts"], setupFiles: ["dotenv/config"], fileParallelism: false, testTimeout: 30000 },
});
