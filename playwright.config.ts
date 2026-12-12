import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "@playwright/test";

const PORT = Number(process.env.PLAYWRIGHT_PORT ?? 3100);

// The official papers are not in the repository. Where they have not been fetched, the e2e run gets
// placeholder files for one paper so the exam room can be exercised.
let officialDir = path.resolve("data/official");
if (!existsSync(path.join(officialDir, "hsk3-1", "audio.mp3"))) {
  officialDir = path.resolve("test-results/official");
  const dir = path.join(officialDir, "hsk3-1");
  mkdirSync(dir, { recursive: true });
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  for (const name of ["page-01.png", "after-01.png"]) writeFileSync(path.join(dir, name), png);
  writeFileSync(path.join(dir, "audio.mp3"), Buffer.alloc(417));
}

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: `http://localhost:${PORT}`, locale: "vi-VN", colorScheme: "light", contextOptions: { reducedMotion: "reduce" }, trace: "retain-on-failure" },
  webServer: {
    command: `pnpm start --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    env: { AUTH_URL: `http://localhost:${PORT}`, OFFICIAL_PAPERS_DIR: officialDir, CHINISH_MODERATOR_USER_IDS: "e2e-moderator" },
  },
});
