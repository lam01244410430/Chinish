import { PrismaClient } from "@prisma/client";
import { expect, test, type Locator, type Page } from "@playwright/test";
import path from "node:path";

const db = new PrismaClient();
const screenshotDir = process.env.TATOEBA_SCREENSHOT_DIR;
let studyId = "";
let longChangId = "";
let longZhangId = "";
let leId = "";
let viaEnglishWordId = "";
let viaEnglishCmnId = "";

test.beforeAll(async () => {
  const findWordId = async (simplified: string, pinyinNumbered: string) =>
    (await db.word.findFirstOrThrow({
      where: { simplified, pinyinNumbered },
      select: { id: true },
    })).id;
  studyId = await findWordId("学习", "xue2 xi2");
  longChangId = await findWordId("长", "chang2");
  longZhangId = await findWordId("长", "zhang3");
  leId = await findWordId("了", "le5");
  const viaEnglish = await db.example.findFirstOrThrow({
    where: { source: "tatoeba-via-en" },
    orderBy: { id: "asc" },
    select: { wordId: true, sourceRef: true },
  });
  viaEnglishWordId = viaEnglish.wordId;
  viaEnglishCmnId = /^cmn#(\d+)/.exec(viaEnglish.sourceRef ?? "")?.[1] ?? "";
});

test.afterAll(async () => {
  await db.$disconnect();
});

async function visitWord(page: Page, locale: "vi" | "en" | "zh", wordId: string) {
  await page.goto("/dictionary");
  const origin = new URL(page.url()).origin;
  await page.context().addCookies([{ name: "locale", value: locale, url: `${origin}/` }]);
  await page.goto(`/dictionary/${wordId}`);
}

function tatoebaExample(page: Page, sentenceId: string, scope?: Locator) {
  const link = (scope ?? page.locator("body")).locator(`a[href="https://tatoeba.org/sentences/show/${sentenceId}"]`);
  return link.locator("xpath=ancestor::*[@data-testid='tatoeba-example']");
}

async function capture(page: Page, filename: string) {
  if (screenshotDir) await page.screenshot({ path: path.join(screenshotDir, filename) });
}

test("学习 examples appear under a matching Vietnamese meaning with pinyin and attribution", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitWord(page, "vi", studyId);
  const example = tatoebaExample(page, "19", page.locator(".word-meanings-card"));
  await expect(example).toBeVisible();
  await expect(example.locator('p[lang="zh-Hant"]')).toContainText("學習");
  await expect(example).toContainText("xuéxí");
  await expect(example.locator('p[lang="vi"]')).toContainText("Rốt cuộc, ai cũng phải tự học thôi.");
  await expect(example.getByRole("link", { name: "#19" })).toHaveAttribute("href", "https://tatoeba.org/sentences/show/19");
  await expect(example).toContainText("Tatoeba");
  await expect(example).toContainText("autuno");
  await expect(example.getByRole("link", { name: "CC BY 2.0 FR" })).toHaveAttribute("href", "https://creativecommons.org/licenses/by/2.0/fr/");
  await example.scrollIntoViewIfNeeded();
  await capture(page, "learning-1440x900.png");
});

test("examples use localized English and Chinese display behavior", async ({ page }) => {
  await visitWord(page, "en", studyId);
  const englishExample = tatoebaExample(page, "19");
  await expect(englishExample).toBeVisible();
  await expect(englishExample.locator('p[lang="en"]')).toContainText("Everyone must learn on their own in the end.");

  await visitWord(page, "en", viaEnglishWordId);
  const viaEnglishExample = tatoebaExample(page, viaEnglishCmnId);
  await expect(viaEnglishExample).toBeVisible();
  await expect(viaEnglishExample).toContainText("translated via English");

  await visitWord(page, "zh", studyId);
  const chineseExample = tatoebaExample(page, "19");
  await expect(chineseExample).toBeVisible();
  await expect(chineseExample.locator('p[lang="vi"], p[lang="en"]')).toHaveCount(0);
  await expect(chineseExample).toContainText("Tatoeba");
});

test("keeps the Tatoeba sentence examples usable at 320px and preserves distinct readings", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await visitWord(page, "vi", studyId);
  await expect(tatoebaExample(page, "19")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.setViewportSize({ width: 390, height: 844 });
  await visitWord(page, "vi", studyId);
  const mobileExample = tatoebaExample(page, "19");
  await expect(mobileExample).toBeVisible();
  await mobileExample.scrollIntoViewIfNeeded();
  await capture(page, "learning-390x844.png");

  await page.setViewportSize({ width: 1440, height: 900 });
  await visitWord(page, "vi", longChangId);
  const changExample = tatoebaExample(page, "334431");
  await expect(changExample).toBeVisible();
  await changExample.scrollIntoViewIfNeeded();
  await capture(page, "long-chang-1440x900.png");
  await visitWord(page, "vi", longZhangId);
  await expect(tatoebaExample(page, "835344")).toBeVisible();
  await visitWord(page, "vi", leId);
  await expect(tatoebaExample(page, "2")).toBeVisible();
});
