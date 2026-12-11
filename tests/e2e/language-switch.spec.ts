import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

/**
 * Language switcher regressions (Lam 2026-12-11 18:16, clarified 18:30):
 * 1. Opening the language menu must not shift the page. The Radix dropdown
 *    used to be modal, so it scroll-locked the body (Radix injects
 *    margin-right = scrollbar width on body[data-scroll-locked]); on the
 *    homepage the viewport scrollbar stays, so that margin just narrowed
 *    the page and pushed the floating header left. The dropdown is now
 *    non-modal (modal={false}).
 * 2. The Chinese UI is a Chinese–English dictionary (Lam 2026-12-11 18:30):
 *    headwords stay Chinese (Hanzi + pinyin), meanings and explanations are
 *    ENGLISH — the English glosses already in the DB (CC-CEDICT meaning_en).
 *    UI chrome (nav, buttons, menus) stays Chinese. Before the fix the
 *    dictionary showed NO meanings at all in zh ("释义 0" / "暂无释义。"),
 *    while lessons already showed English. dictionaryMeaningLanguage now
 *    returns "en" for zh, so word detail, search rows/suggestions, sentence
 *    views, example translations, word of the day and MEANING contributions
 *    all show English in zh.
 */

async function headerBox(page: Page) {
  return page.evaluate(() => {
    const header = document.querySelector("header[data-site-header]")!;
    const r = header.getBoundingClientRect();
    return { x: r.x, width: r.width, bodyWidth: document.body.getBoundingClientRect().width };
  });
}

test("opening the language menu does not shift the page", async ({ page }) => {
  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(page.locator("header[data-site-header]")).toBeVisible();
    const before = await headerBox(page);
    const trigger = page.locator('header button[aria-label="Ngôn ngữ giao diện"]');
    await trigger.click();
    await expect(page.getByRole("menu")).toBeVisible();
    // No scroll lock while the menu is open: no Radix body styles at all.
    await expect(page.locator("body[data-scroll-locked]")).toHaveCount(0);
    const open = await headerBox(page);
    expect(open.x).toBeCloseTo(before.x, 0);
    expect(open.width).toBeCloseTo(before.width, 0);
    expect(open.bodyWidth).toBeCloseTo(before.bodyWidth, 0);
    // Escape closes the menu and leaves the layout untouched.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    const closed = await headerBox(page);
    expect(closed.x).toBeCloseTo(before.x, 0);
    expect(closed.width).toBeCloseTo(before.width, 0);
    // Outside click also closes the (non-modal) menu.
    await trigger.click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.mouse.click(10, 500);
    await expect(page.getByRole("menu")).toHaveCount(0);
  }
});

test("Chinese UI stays Chinese and shows English meanings (Chinese–English dictionary)", async ({ page }) => {
  await page.context().addCookies([{ name: "locale", value: "zh", url: "http://localhost/" }]);
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh");
  await expect(page.locator("header nav a").first()).toContainText("词典");
  // Word of the day (2026-12-11: 小说): English gloss, not Vietnamese.
  await expect(page.getByTestId("home-daily-word-gloss")).toContainText("novel");
  await expect(page.getByTestId("home-daily-word-gloss")).not.toContainText("tiểu thuyết");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh");
  await expect(page.locator("header nav a").first()).toContainText("词典");
  await page.goto("/dictionary");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh");
  await page.goto("/dictionary/64a74d3b06bb6bd3");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh");
  // Headword stays Chinese; meanings are English (CC-CEDICT), never Vietnamese.
  await expect(page.locator("h1")).toContainText("亲切");
  await expect(page.locator(".word-meanings-card")).toContainText("amiable");
  await expect(page.locator(".word-meanings-card")).toContainText("cordial");
  await expect(page.locator("body")).not.toContainText("thân thiện");
  await expect(page.locator(".word-meanings-card").getByText("暂无释义。", { exact: true })).toHaveCount(0);
});

test("lesson meanings are Vietnamese in vi, English in en and in zh", async ({ page }) => {
  // Only the local, isolated database gets this demo account. No real account password is used.
  const email = `lang-switch-${randomUUID()}@example.com`;
  const password = randomUUID();
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu").fill(password);
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await page.waitForURL(/\/learn/);

  const openLessonAs = async (locale: "vi" | "en" | "zh") => {
    await page.context().addCookies([{ name: "locale", value: locale, url: "http://localhost/" }]);
    await page.goto("/learn/lesson/hsk1-u1-l1");
    // The lesson loads its data client-side; on a loaded dev server this
    // can take a while, so allow longer than the default 5s.
    await expect(page.getByTestId("lesson-intro")).toBeVisible({ timeout: 30000 });
  };

  // Vietnamese UI: Vietnamese meaning.
  await openLessonAs("vi");
  const introVi = page.getByTestId("lesson-intro");
  await expect(introVi).toContainText("爱");
  await expect(introVi).toContainText("yêu");
  await expect(introVi).not.toContainText("to love");

  // English UI: English meaning.
  await openLessonAs("en");
  const introEn = page.getByTestId("lesson-intro");
  await expect(introEn).toContainText("爱");
  await expect(introEn).toContainText("to love");

  // Chinese UI: English meaning (Chinese–English dictionary).
  await openLessonAs("zh");
  const introZh = page.getByTestId("lesson-intro");
  await expect(introZh).toContainText("爱");
  await expect(introZh).toContainText("to love");
  await expect(introZh).not.toContainText("yêu");
});
