import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";

const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

test("daily word matches the detail example and is shared across locales and viewers", async ({ page, browser, baseURL }) => {
  await page.goto("/");
  const dailyWord = page.getByTestId("home-word-of-day");
  await expect(dailyWord).toHaveAttribute("data-home-state", "ready");
  const link = dailyWord.getByTestId("home-daily-word-link");
  const id = (await link.getAttribute("data-word-id"))!;
  const exampleId = (await dailyWord.getByTestId("home-daily-word-example").getAttribute("data-example-id"))!;
  const stored = await db.word.findUniqueOrThrow({ where: { id } });
  await expect(dailyWord.getByTestId("home-daily-word-gloss")).toHaveText(stored.meaningVi.find((value) => value.trim())!);
  await expect(dailyWord.locator("time")).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}$/);
  await link.click();
  await expect(page).toHaveURL(`/dictionary/${encodeURIComponent(stored.simplified)}`);
  await expect(page.locator(`[data-testid="dictionary-example"][data-example-id="${exampleId}"]`)).toHaveCount(1);

  const email = `${randomUUID()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu").fill(randomUUID());
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await page.waitForURL("/learn");
  try {
    await page.goto("/");
    await expect(link).toHaveAttribute("data-word-id", id);
    const other = await browser.newContext();
    try {
      const localized = await other.newPage();
      for (const [locale, gloss] of [
        ["en", stored.meaningEn.find((value) => value.trim()) ?? null],
        ["zh", null],
      ] as const) {
        await other.addCookies([{ url: baseURL!, name: "locale", value: locale }]);
        await localized.goto("/");
        await expect(localized.getByTestId("home-daily-word-link")).toHaveAttribute("data-word-id", id);
        // No gloss in this locale, no gloss line (no empty-state note).
        if (gloss) await expect(localized.getByTestId("home-daily-word-gloss")).toHaveText(gloss);
        else await expect(localized.getByTestId("home-daily-word-gloss")).toHaveCount(0);
        await expect(localized.getByTestId("home-daily-word-example")).toHaveAttribute("data-example-id", exampleId);
      }
    } finally {
      await other.close();
    }
  } finally {
    await db.user.delete({ where: { email } });
  }
});
