import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

const stamp = Date.now().toString(36);
let cardWordId = "";
let synonymId = "";
let antonymId = "";

test.beforeAll(async () => {
  const mk = (suffix: string, simplified: string, pinyinNumbered: string, pinyinMarks: string) =>
    db.word.create({
      data: {
        id: `card-${stamp}-${suffix}`, simplified, traditional: simplified,
        pinyinNumbered, pinyinMarks, pinyinPlain: pinyinNumbered.replace(/[0-9 ]/g, ""),
        pos: [], meaningEn: [], meaningVi: [], glossEn: [], glossVi: [],
        searchEn: "", searchVi: "", source: "test",
      },
    });
  const main = await mk("main", "测戊", "ce4 wu4", "cè wù");
  const syn = await mk("syn", "测辛", "ce4 xin1", "cè xīn");
  const ant = await mk("ant", "测壬", "ce4 ren2", "cè rén");
  synonymId = syn.id;
  antonymId = ant.id;
  const noun = await db.wordSense.create({
    data: { id: `card-${stamp}-noun`, wordId: main.id, ordinal: 1, pos: "noun", meaningVi: "sự kiểm tra", meaningEn: "test", source: "test", sourceRef: "noun-1" },
  });
  await db.wordSense.create({
    data: { id: `card-${stamp}-verb`, wordId: main.id, ordinal: 2, pos: "verb", meaningVi: "kiểm tra", meaningEn: "to test", source: "test", sourceRef: "verb-1" },
  });
  await db.example.create({
    data: {
      id: `card-${stamp}-ex-attached`, wordId: main.id, senseId: noun.id, textZh: "这是一个测戊。",
      pinyin: "zhè shì yí gè cè wù。", translationVi: "Đây là một bài kiểm tra.",
      translationEn: "This is a test.", source: "test", sourceRef: null,
    },
  });
  await db.example.create({
    data: {
      id: `card-${stamp}-ex-word`, wordId: main.id, senseId: null, textZh: "测戊很难。",
      pinyin: "cè wù hěn nán。", translationVi: "Bài kiểm tra rất khó.",
      translationEn: "The test is hard.", source: "test", sourceRef: null,
    },
  });
  await db.wordRelation.createMany({
    data: [
      { wordId: main.id, relatedWordId: syn.id, kind: "SYNONYM", source: "test", sourceRef: "syn-1" },
      { wordId: main.id, relatedWordId: ant.id, kind: "ANTONYM", source: "test", sourceRef: "ant-1" },
    ],
  });
  cardWordId = main.id;
});
test.afterAll(async () => {
  await db.word.deleteMany({ where: { id: { startsWith: `card-${stamp}-` } } });
});

/** Word detail cards (plan §4): section order, sense numbering, relation rows,
 *  highlighted examples, mobile overflow, copy. Needs a seeded database. */
test("detail cards render in order with numbered senses, relations and highlights", async ({ page }) => {
  await page.goto(`/dictionary/${cardWordId}`);

  // Card order: meanings, examples, synonyms, antonyms, characters.
  const order = await page.locator("section[id]").evaluateAll((els) => els.map((el) => el.id));
  expect(order.slice(0, 5)).toEqual(["meanings", "examples", "synonyms", "antonyms", "characters"]);

  // Senses are numbered within each POS group, with visible language labels.
  const meanings = page.locator("#meanings");
  const senseItems = meanings.locator("ol li");
  await expect(senseItems).toHaveCount(2);
  await expect(senseItems.nth(0).locator('p[lang="vi"]').first()).toContainText("sự kiểm tra");
  await expect(senseItems.nth(1).locator('p[lang="vi"]').first()).toContainText("kiểm tra");
  await expect(meanings.getByText("Nghĩa tiếng Việt", { exact: true })).toHaveCount(2);
  await expect(meanings.getByText("Nghĩa tiếng Anh", { exact: true })).toHaveCount(2);
  await expect(meanings.getByText("1.", { exact: true })).toHaveCount(2);

  // Synonym and antonym rows link to their words.
  await expect(page.locator("#synonyms").locator(`a[href="/dictionary/${synonymId}"]`)).toBeVisible();
  await expect(page.locator("#antonyms").locator(`a[href="/dictionary/${antonymId}"]`)).toBeVisible();

  // The word is highlighted inside its examples, once per example.
  await expect(page.locator("#examples mark")).toHaveCount(1);
  await expect(page.locator("#examples mark").first()).toHaveText("测戊");
  await expect(page.locator("#meanings mark")).toHaveCount(1);

  // Narrow viewport: no horizontal overflow.
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("copy button copies the word", async ({ browser }) => {
  const ctx = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const page = await ctx.newPage();
  await page.goto(`/dictionary/${cardWordId}`);
  await page.getByRole("button", { name: "Copy" }).click();
  await expect(page.getByRole("button", { name: "Đã copy" })).toBeVisible();
  await ctx.close();
});
