import { PrismaClient } from "@prisma/client";
import { expect, test, type Locator, type Page } from "@playwright/test";
import path from "node:path";

const db = new PrismaClient();
const screenshotDir = process.env.TATOEBA_SCREENSHOT_DIR;
let studyId = "";
let helloId = "";
let catId = "";
let youngerBrotherId = "";
let longChangId = "";
let longZhangId = "";
let leId = "";
let viaEnglishWordId = "";

test.beforeAll(async () => {
  const findWordId = async (simplified: string, pinyinNumbered: string) =>
    (await db.word.findFirstOrThrow({
      where: { simplified, pinyinNumbered },
      select: { id: true },
    })).id;
  studyId = await findWordId("学习", "xue2 xi2");
  helloId = await findWordId("你好", "ni3 hao3");
  catId = await findWordId("猫", "mao1");
  youngerBrotherId = await findWordId("弟弟", "di4 di5");
  longChangId = await findWordId("长", "chang2");
  longZhangId = await findWordId("长", "zhang3");
  leId = await findWordId("了", "le5");
  const viaEnglish = await db.example.findFirstOrThrow({
    where: { source: "tatoeba-via-en" },
    orderBy: { id: "asc" },
    select: { wordId: true },
  });
  viaEnglishWordId = viaEnglish.wordId;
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

function tatoebaExample(page: Page, scope?: Locator) {
  return (scope ?? page.locator("body")).getByTestId("tatoeba-example").first();
}

function tatoebaViaEnglishExample(page: Page) {
  return page.locator('[data-testid="tatoeba-example"][data-source="tatoeba-via-en"]').first();
}

async function revealExample(page: Page, example: Locator) {
  const disclosures = page.locator('[data-example-toggle][aria-expanded="false"]:visible');
  while (!(await example.isVisible()) && await disclosures.count() > 0) {
    await disclosures.first().click();
  }
  const more = page.locator("[data-example-more]:visible");
  for (let index = 0; !(await example.isVisible()) && index < await more.count(); index++) {
    const button = more.nth(index);
    while (!(await example.isVisible()) && await button.isEnabled()) await button.click();
  }
  await expect(example).toBeVisible();
  const ids = await page.locator("[data-example-id]").evaluateAll((rows) =>
    rows.map((row) => row.getAttribute("data-example-id")),
  );
  expect(new Set(ids).size).toBe(ids.length);
}

async function expectNoAttribution(example: Locator) {
  await expect(example).not.toContainText(/Tatoeba|CC BY 2\.0 FR|#\d+|translated via English|dịch qua tiếng Anh/);
  await expect(example.locator("p.text-xs")).toHaveCount(0);
  await expect(example.locator("a")).toHaveCount(0);
}

async function capture(page: Page, filename: string) {
  if (screenshotDir) await page.screenshot({ path: path.join(screenshotDir, filename) });
}

test("学习 examples appear under a matching Vietnamese meaning with pinyin and no attribution", async ({ page }) => {
  await page.setViewportSize({ width: 1568, height: 880 });
  await visitWord(page, "vi", studyId);
  const example = page.locator(".word-meanings-card").getByTestId("tatoeba-example").filter({ hasText: "Tôi không thích học." });
  await expect(page.locator(".word-meanings-card li [data-example-id]:visible").first()).toBeVisible();
  await revealExample(page, example);
  await expect(example).toHaveCount(1);
  await expect(example.locator('p[lang="zh-Hans"]')).toContainText("学习");
  await expect(example).toContainText("xuéxí");
  await expect(example.locator('p[lang="vi"]')).toContainText("Tôi không thích học.");
  await expectNoAttribution(example);
  await example.scrollIntoViewIfNeeded();
  await capture(page, "learning-example-1568x880.png");
  await expect(page.locator('[data-testid="tatoeba-example"] p[lang="zh-Hant"]')).toHaveCount(0);
});

test("你好 examples use only simplified Chinese text", async ({ page }) => {
  await visitWord(page, "vi", helloId);
  await expect(tatoebaExample(page)).toBeVisible();
  await expect(page.locator('[data-testid="tatoeba-example"] p[lang="zh-Hans"]').first()).toBeVisible();
  await expect(page.locator('[data-testid="tatoeba-example"] p[lang="zh-Hant"]')).toHaveCount(0);
  await expect(page.getByTestId("tatoeba-example").filter({ hasText: "你好嗎？" })).toHaveCount(0);
});

test("excludes reviewed Tatoeba annotation errors and keeps the corrected twins", async ({ page }) => {
  const correctCat = await db.example.findFirst({
    where: { wordId: catId, sourceRef: { contains: "cmn#4869866" } },
    select: { textZh: true, pinyin: true, translationVi: true },
  });
  const excludedCat = await db.example.findFirst({
    where: { wordId: catId, sourceRef: { contains: "cmn#4878929" } },
    select: { id: true },
  });
  expect(correctCat).toMatchObject({
    textZh: "我有两只猫。",
    pinyin: "Wǒ yǒu liǎng zhī māo.",
    translationVi: "Tôi có hai con mèo.",
  });
  expect(excludedCat).toBeNull();

  await visitWord(page, "vi", catId);
  const catExample = page.getByTestId("tatoeba-example").filter({ hasText: "Tôi có hai con mèo." });
  await revealExample(page, catExample);
  await expect(catExample).toContainText("zhī māo");
  await expect(page.getByTestId("tatoeba-example").filter({ hasText: "zhǐ māo" })).toHaveCount(0);

  const correctBrother = await db.example.findFirst({
    where: { wordId: youngerBrotherId, sourceRef: { contains: "cmn#1178261" } },
    select: { textZh: true, translationVi: true },
  });
  const excludedBrother = await db.example.findFirst({
    where: { wordId: youngerBrotherId, sourceRef: { contains: "cmn#502869" } },
    select: { id: true },
  });
  expect(correctBrother).toMatchObject({
    textZh: "我弟弟在看电视。",
    translationVi: "Em trai của tôi đang xem ti vi",
  });
  expect(excludedBrother).toBeNull();

  await visitWord(page, "vi", youngerBrotherId);
  await revealExample(page, page.getByTestId("tatoeba-example").filter({ hasText: "Em trai của tôi đang xem ti vi" }));
});

test("examples use localized English and Chinese display behavior", async ({ page }) => {
  await visitWord(page, "en", studyId);
  const englishExample = page.getByTestId("tatoeba-example").filter({ hasText: "Everyone must learn on their own in the end." });
  await revealExample(page, englishExample);
  await expect(englishExample.locator('p[lang="en"]')).toContainText("Everyone must learn on their own in the end.");
  await expectNoAttribution(englishExample);

  await visitWord(page, "en", viaEnglishWordId);
  const viaEnglishExample = tatoebaViaEnglishExample(page);
  await revealExample(page, viaEnglishExample);
  await expectNoAttribution(viaEnglishExample);

  await visitWord(page, "zh", studyId);
  const chineseExample = tatoebaExample(page);
  await expect(chineseExample).toBeVisible();
  await expect(chineseExample.locator('p[lang="vi"]')).toHaveCount(0);
  // Chinese UI is a Chinese–English dictionary (Lam 2026-12-11 18:30):
  // the example translation is English.
  await expect(chineseExample.locator('p[lang="en"]')).toContainText("I don't like studying.");
  await expectNoAttribution(chineseExample);
});

test("keeps the Tatoeba sentence examples usable at 320px and preserves distinct readings", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await visitWord(page, "vi", studyId);
  await expect(tatoebaExample(page)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.setViewportSize({ width: 390, height: 844 });
  await visitWord(page, "vi", studyId);
  const mobileExample = tatoebaExample(page);
  await expect(mobileExample).toBeVisible();
  await mobileExample.scrollIntoViewIfNeeded();
  await capture(page, "learning-390x844.png");

  await page.setViewportSize({ width: 1440, height: 900 });
  await visitWord(page, "vi", longChangId);
  const changExample = tatoebaExample(page);
  await expect(changExample).toBeVisible();
  await changExample.scrollIntoViewIfNeeded();
  await capture(page, "long-chang-1440x900.png");
  await visitWord(page, "vi", longZhangId);
  await expect(tatoebaExample(page)).toBeVisible();
  await visitWord(page, "vi", leId);
  await expect(tatoebaExample(page)).toBeVisible();
});
