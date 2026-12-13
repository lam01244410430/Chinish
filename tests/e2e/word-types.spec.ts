import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import path from "node:path";

const db = new PrismaClient();
const screenshotDir = process.env.WIDE_SCREENSHOT_DIR;
let idiomId = "";
let newIdiomId = "";
let classifierId = "";
let hskIdiomId = "";

test.beforeAll(async () => {
  idiomId = (await db.word.findFirstOrThrow({
    where: { simplified: "三思而行", traditional: "三思而行", hskLevel: null },
    select: { id: true },
  })).id;
  newIdiomId = (await db.word.findFirstOrThrow({
    where: { simplified: "一得之愚", hskLevel: null, source: "wiktionary" },
    select: { id: true },
  })).id;
  classifierId = (await db.word.findFirstOrThrow({
    where: { simplified: "甬", pinyinNumbered: "tong3", pos: { has: "classifier" }, hskLevel: null },
    select: { id: true },
  })).id;
  hskIdiomId = (await db.word.findFirstOrThrow({
    where: { simplified: "画蛇添足", hskLevel: 7 },
    select: { id: true },
  })).id;
});

test.afterAll(async () => {
  await db.$disconnect();
});

async function visitLocale(page: Page, locale: "vi" | "en" | "zh", url: string) {
  if (page.url() === "about:blank") await page.goto("/dictionary");
  const origin = new URL(page.url()).origin;
  await page.context().addCookies([{ name: "locale", value: locale, url: `${origin}/` }]);
  await page.goto(url);
}

async function capture(page: Page, filename: string) {
  if (screenshotDir) await page.screenshot({ path: path.join(screenshotDir, filename) });
}

async function expectNoHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test("word-type browse navigation is localized, query-preserving, and paginated", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await visitLocale(page, "vi", "/dictionary?mode=results&type=idiom");
  const nav = page.getByRole("navigation", { name: "Danh mục từ điển" });
  await expect(nav.getByRole("link").first()).toHaveText("Từ vựng");
  await expect(nav.getByRole("link", { name: "Thành ngữ" })).toHaveAttribute("aria-current", "true");
  await expect(page.getByTestId("search-results")).toBeVisible();
  const navBox = await nav.boundingBox();
  const navScrollBox = await page.getByTestId("word-type-navigation-scroll").boundingBox();
  expect(navBox).not.toBeNull();
  expect(navScrollBox).not.toBeNull();
  expect(Math.abs(navBox!.x + navBox!.width / 2 - (navScrollBox!.x + navScrollBox!.width / 2))).toBeLessThanOrEqual(1);
  await capture(page, "word-types-idiom-1280x900.png");

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/dictionary?mode=results&type=idiom");
  await expectNoHorizontalOverflow(page);
  await capture(page, "word-types-idiom-360x800.png");
  const scrollArea = page.getByTestId("word-type-navigation-scroll");
  expect(await scrollArea.evaluate((element) => element.scrollWidth)).toBeGreaterThan(
    await scrollArea.evaluate((element) => element.clientWidth),
  );
  // No vertical scrollbar: the GooeyNav canvas overflows the pill vertically
  // (72px margin), which used to make this horizontal scroll container
  // vertically scrollable too (scrollHeight 107 vs clientHeight 40 on live).
  // (scrollHeight still counts clipped overflow, so assert the behavior:
  // overflow-y is clip and the box cannot be scrolled vertically at all —
  // overflow-y: hidden would still allow programmatic/keyboard scrolling.)
  expect(await scrollArea.evaluate((element) => getComputedStyle(element).overflowY)).toBe(
    "clip",
  );
  expect(
    await scrollArea.evaluate((element) => {
      element.scrollTop = 50;
      return element.scrollTop;
    }),
  ).toBe(0);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.reload();
  await expectNoHorizontalOverflow(page);

  await page.goto("/dictionary?q=%E6%80%9D&mode=results&type=idiom&page=2");
  const secondPage = page.getByRole("navigation", { name: "Trang kết quả" }).getByRole("link", { name: "Trước" });
  await expect(secondPage).toHaveAttribute("href", /type=idiom/);
  await expect(secondPage).toHaveAttribute("href", /q=%E6%80%9D/);
  await page.getByRole("navigation", { name: "Danh mục từ điển" }).getByRole("link", { name: "Phó từ" }).click();
  await expect(page).toHaveURL(/type=adverb/);
  await expect(page).toHaveURL(/q=%E6%80%9D/);
  await expect(page).not.toHaveURL(/page=/);

  await page.goto("/dictionary?q=%E6%80%9D&mode=results&type=idiom&page=2");
  await expect(page.getByTestId("search-results").getByText("三思而行", { exact: true })).toBeVisible();
  await page.getByRole("navigation", { name: "Danh mục từ điển" }).getByRole("link", { name: "Từ vựng" }).click();
  await expect(page).toHaveURL(/q=%E6%80%9D/);
  await expect(page).not.toHaveURL(/type=/);

  await visitLocale(page, "en", "/dictionary?mode=results&type=idiom");
  await expect(page.getByRole("navigation", { name: "Dictionary categories" }).getByRole("link", { name: "Idiom" })).toHaveAttribute("aria-current", "true");
  await visitLocale(page, "zh", "/dictionary?mode=results&type=idiom");
  await expect(page.getByRole("navigation", { name: "词典分类" }).getByRole("link", { name: "成语" })).toHaveAttribute("aria-current", "true");
});

test("invalid type falls back to ordinary browse and only null-level entries enter inventories", async ({ page }) => {
  await page.goto("/dictionary?type=unknown&q=%E6%80%9D");
  await expect(page.getByTestId("search-results")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Danh mục từ điển" }).getByRole("link", { name: "Từ vựng" })).toHaveAttribute("aria-current", "true");

  await page.goto("/dictionary?type=unknown");
  await expect(page.getByText("Nhập một từ để bắt đầu tra.")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Danh mục từ điển" })).toBeVisible();

  await page.goto("/dictionary?q=%E9%A0%93%E7%84%B6&mode=results&type=adverb");
  await expect(page.getByTestId("search-results").getByText("顿然", { exact: true })).toBeVisible();
  await page.goto("/dictionary?q=%E9%A9%80%E7%84%B6&mode=results&type=adverb");
  await expect(page.getByTestId("search-results").getByText("蓦然", { exact: true })).toBeVisible();
  await page.goto("/dictionary?q=%E7%94%AC&mode=results&type=classifier");
  await expect(page.getByTestId("search-results").getByText("甬", { exact: true })).toBeVisible();
  await expect(page.locator(`a[href="/dictionary/${classifierId}"]`)).toContainText("tǒng");

  await page.goto(`/dictionary/${hskIdiomId}`);
  await expect(page.getByRole("heading", { name: "画蛇添足" })).toBeVisible();
  const hskHeader = page.locator("section", { has: page.getByRole("heading", { level: 1 }) });
  await expect(hskHeader).toContainText("HSK 7-9");
  await page.goto("/dictionary?q=%E7%94%BB%E8%9B%87%E6%B7%BB%E8%B6%B3&mode=results&type=idiom");
  await expect(page.getByTestId("search-empty")).toBeVisible();
});

test("Wiktionary additions and POS cards link to localized type inventories", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await visitLocale(page, "en", `/dictionary/${newIdiomId}`);
  await expect(page.locator("p[lang='en']").getByText("(humble) my humble opinion")).toBeVisible();
  await expect(page.locator(".word-meanings-card p[lang='vi']")).toHaveCount(0);

  await visitLocale(page, "vi", `/dictionary/${newIdiomId}`);
  const newIdiomBrowseLinks = page.getByRole("link", { name: "Xem tất cả Thành ngữ" });
  await expect(newIdiomBrowseLinks).toHaveCount(1);
  await expect(newIdiomBrowseLinks).toBeVisible();
  await expect(newIdiomBrowseLinks).toHaveAttribute("href", "/dictionary?mode=results&type=idiom");

  await visitLocale(page, "vi", `/dictionary/${idiomId}`);
  const allIdioms = page.getByRole("link", { name: "Xem tất cả Thành ngữ" });
  await expect(allIdioms).toHaveCount(1);
  await expect(allIdioms).toBeVisible();
  await expect(allIdioms).toHaveAttribute("href", "/dictionary?mode=results&type=idiom");
  await expect(page.getByText("Cấp độ:", { exact: true })).toHaveCount(0);
  await allIdioms.scrollIntoViewIfNeeded();
  await capture(page, "word-types-three-thoughts-detail.png");
  await page.goto(`/dictionary?q=${encodeURIComponent("三思而行")}`);
  await expect(page).toHaveURL(`/dictionary/${idiomId}`);

  await page.goto(`/dictionary/${classifierId}`);
  await expect(page.getByRole("link", { name: "Tìm từ có chữ 甬" })).toHaveAttribute(
    "href",
    "/dictionary?q=%E7%94%AC&mode=results",
  );
});

test("HSK browse counts distinct source terms and preserves the band across pages", async ({ page }) => {
  const counts = [500, 772, 973, 1000, 1071, 1140, 5636];
  for (const [index, count] of counts.entries()) {
    const level = index + 1;
    await page.goto(`/dictionary?mode=results&level=${level}&type=idiom`);
    await expect(page.getByTestId("hsk-band")).toHaveText(`Từ vựng HSK ${level === 7 ? "7–9" : level}`);
    await expect(page.getByTestId("search-results").locator(":scope > li")).toHaveCount(20);
    await expect(page.getByText(`${count} kết quả`, { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Sau", exact: true })).toHaveAttribute("href", `/dictionary?mode=results&level=${level}&page=2`);
  }
  await page.goto("/dictionary?mode=results&level=7&page=999999999");
  await expect(page.getByTestId("search-results")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /trang cuối/i })).toHaveAttribute("href", "/dictionary?mode=results&level=7&page=282");
  await page.goto("/dictionary?mode=results&level=8");
  await expect(page.getByTestId("hsk-band")).toHaveCount(0);
  await page.goto("/dictionary?mode=results&level=1&q=%E5%AD%A6%E4%B9%A0");
  await expect(page.getByTestId("hsk-band")).toHaveCount(0);
  await expect(page.getByTestId("search-results").getByText("学习", { exact: true }).first()).toBeVisible();
});

test("word-type tabs stay on dictionary lists but hide on mobile detail pages", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/dictionary?q=${encodeURIComponent("爱")}&mode=results`);
  await expect(page.getByTestId("word-type-navigation-scroll")).toBeVisible();

  const wordHref = await page.locator('main a[href^="/dictionary/"]').first().getAttribute("href");
  if (!wordHref) throw new Error("No dictionary result found for 爱");
  await page.goto(wordHref);
  await expect(page.locator("main h1").first()).toBeVisible();
  const tabs = page.getByTestId("word-type-navigation-scroll");
  await expect(tabs).toBeHidden();

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(tabs).toBeVisible();
});
