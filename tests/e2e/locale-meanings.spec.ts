import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { createUser } from "../../src/server/users";

const db = new PrismaClient();

const stamp = Date.now().toString(36);
const codepoint = 0x20000 + (Date.now() % 0x6000);
const bmpOffset = Date.now() % 0x40;
const mainCodepoint = 0x4d80 + bmpOffset;
const mainHanzi = String.fromCodePoint(mainCodepoint, 0x4d80 + ((bmpOffset + 23) % 0x40));
const synonymHanzi = String.fromCodePoint(codepoint + 1);
const antonymHanzi = String.fromCodePoint(codepoint + 2);
const mainId = `locale-meanings-${stamp}-main`;
const synonymId = `locale-meanings-${stamp}-synonym`;
const antonymId = `locale-meanings-${stamp}-antonym`;
const relatedId = `locale-meanings-${stamp}-related`;
const alternateId = `locale-meanings-${stamp}-z-alternate`;
const sameSpellingId = `locale-meanings-${stamp}-zz-same-spelling`;
const relatedHanzi = `${String.fromCodePoint(mainCodepoint)}文`;
const authorEmail = `locale-meanings-${stamp}@example.com`;
const marker = stamp.toUpperCase();
const text = {
  legacyVi: `VI_LEGACY_${marker}`,
  legacyEn: `EN_LEGACY_${marker}`,
  curatedVi: `VI_CURATED_${marker}`,
  curatedEn: `EN_CURATED_${marker}`,
  englishOnly: `EN_ONLY_SENSE_${marker}`,
  usageVi: `VI_USAGE_${marker}`,
  usageEn: `EN_USAGE_${marker}`,
  attachedVi: `VI_ATTACHED_EXAMPLE_${marker}`,
  attachedEn: `EN_ATTACHED_EXAMPLE_${marker}`,
  wordExampleVi: `VI_WORD_EXAMPLE_${marker}`,
  wordExampleEn: `EN_WORD_EXAMPLE_${marker}`,
  relationVi: `VI_RELATION_${marker}`,
  relationEn: `EN_RELATION_${marker}`,
  relatedEn: `EN_RELATED_${marker}`,
  alternateEn: `EN_ALTERNATE_${marker}`,
  sameSpellingEn: `EN_SAME_SPELLING_${marker}`,
  contributionEn: `EN_CONTRIBUTION_${marker}`,
  contributionExampleVi: `VI_CONTRIBUTION_EXAMPLE_${marker}`,
  contributionExampleEn: `EN_CONTRIBUTION_EXAMPLE_${marker}`,
};
const viOnlyTexts = [
  text.legacyVi,
  text.curatedVi,
  text.usageVi,
  text.attachedVi,
  text.wordExampleVi,
  text.relationVi,
  text.contributionExampleVi,
];
const enOnlyTexts = [
  text.legacyEn,
  text.curatedEn,
  text.englishOnly,
  text.usageEn,
  text.attachedEn,
  text.wordExampleEn,
  text.relationEn,
  text.relatedEn,
  text.alternateEn,
  text.sameSpellingEn,
  text.contributionEn,
  text.contributionExampleEn,
];
const meaningContributionId = `locale-meanings-${stamp}-contribution-meaning`;
const exampleContributionId = `locale-meanings-${stamp}-contribution-example`;
const fixtureWordIds = [mainId, synonymId, antonymId, relatedId, alternateId, sameSpellingId];
let authorId = "";
let waId = "";
let waPinyin = "";

async function visitLocale(page: Page, locale: "vi" | "en" | "zh", path: string) {
  if (page.url() === "about:blank") await page.goto("/dictionary");
  const origin = new URL(page.url()).origin;
  await page.context().addCookies([{ name: "locale", value: locale, url: `${origin}/` }]);
  await page.goto(path);
}

test.beforeAll(async () => {
  const createFixtureWord = (
    id: string,
    simplified: string,
    pinyinNumbered: string,
    pinyinMarks: string,
    meaningVi: string[] = [],
    meaningEn: string[] = [],
    pos: string[] = [],
  ) => db.word.create({
    data: {
      id,
      simplified,
      traditional: simplified,
      pinyinNumbered,
      pinyinMarks,
      pinyinPlain: pinyinNumbered.replace(/[0-9 ]/g, ""),
      pos,
      meaningEn,
      meaningVi,
      glossEn: [],
      glossVi: [],
      searchEn: "",
      searchVi: "",
      source: "locale-meanings-e2e",
    },
  });

  const main = await createFixtureWord(
    mainId,
    mainHanzi,
    "ce4 wen2",
    "cè wén",
    [text.legacyVi, `lượng từ: ${text.usageVi}`],
    [text.legacyEn, `used as ${text.usageEn}`],
    ["noun"],
  );
  const synonym = await createFixtureWord(synonymId, synonymHanzi, "ci2", "cí", [], [text.relationEn]);
  const antonym = await createFixtureWord(antonymId, antonymHanzi, "duan4", "duàn", [text.relationVi]);
  await createFixtureWord(relatedId, relatedHanzi, "ce4 wen2", "cè wén", [], [text.relatedEn]);
  await createFixtureWord(alternateId, mainHanzi, "zhi1-alt", "zhī", [], [text.alternateEn]);
  await createFixtureWord(sameSpellingId, mainHanzi, "ce4 wen2-same", "cè wén", [], [text.sameSpellingEn]);
  await db.wordSense.create({
    data: {
      id: `locale-meanings-${stamp}-sense-curated`,
      wordId: main.id,
      ordinal: 1,
      pos: "noun",
      meaningVi: text.curatedVi,
      meaningEn: text.curatedEn,
      source: "locale-meanings-e2e",
      sourceRef: "curated",
    },
  });
  const englishOnly = await db.wordSense.create({
    data: {
      id: `locale-meanings-${stamp}-sense-english-only`,
      wordId: main.id,
      ordinal: 2,
      pos: "verb",
      meaningVi: null,
      meaningEn: text.englishOnly,
      source: "locale-meanings-e2e",
      sourceRef: "english-only",
    },
  });
  await db.example.createMany({
    data: [
      {
        id: `locale-meanings-${stamp}-example-attached`,
        wordId: main.id,
        senseId: englishOnly.id,
        textZh: `${mainHanzi}例句甲。`,
        pinyin: "cè wén lì jù jiǎ",
        translationVi: text.attachedVi,
        translationEn: text.attachedEn,
        source: "locale-meanings-e2e",
        sourceRef: "attached",
      },
      {
        id: `locale-meanings-${stamp}-example-word`,
        wordId: main.id,
        senseId: null,
        textZh: `${mainHanzi}例句乙。`,
        pinyin: "cè wén lì jù yǐ",
        translationVi: text.wordExampleVi,
        translationEn: text.wordExampleEn,
        source: "locale-meanings-e2e",
        sourceRef: "word",
      },
    ],
  });
  await db.wordRelation.createMany({
    data: [
      { wordId: main.id, relatedWordId: synonym.id, kind: "SYNONYM", source: "locale-meanings-e2e", sourceRef: "synonym" },
      { wordId: main.id, relatedWordId: antonym.id, kind: "ANTONYM", source: "locale-meanings-e2e", sourceRef: "antonym" },
    ],
  });

  const author = await createUser({ email: authorEmail, password: "password123" });
  authorId = author.id;
  await db.wordContribution.createMany({
    data: [
      {
        id: meaningContributionId,
        wordId: main.id,
        authorId,
        requestId: randomUUID(),
        kind: "MEANING",
        status: "APPROVED",
        body: text.contributionEn,
        language: "en",
        sourceNote: "locale test",
        reviewedAt: new Date(),
      },
      {
        id: exampleContributionId,
        wordId: main.id,
        authorId,
        requestId: randomUUID(),
        kind: "EXAMPLE",
        status: "APPROVED",
        body: `${mainHanzi}社区例句。`,
        pinyin: "cè shè qū lì jù",
        translationVi: text.contributionExampleVi,
        translationEn: text.contributionExampleEn,
        sourceNote: "locale test",
        reviewedAt: new Date(),
      },
    ],
  });

  const wa = await db.word.findFirstOrThrow({
    where: { simplified: "佤", meaningVi: { isEmpty: true }, meaningEn: { isEmpty: false } },
    orderBy: { id: "asc" },
    select: { id: true, pinyinMarks: true },
  });
  waId = wa.id;
  waPinyin = wa.pinyinMarks;
});

test.afterAll(async () => {
  await db.wordContribution.deleteMany({ where: { id: { in: [meaningContributionId, exampleContributionId] } } });
  await db.wordRelation.deleteMany({
    where: { OR: [{ wordId: { in: fixtureWordIds } }, { relatedWordId: { in: fixtureWordIds } }] },
  });
  await db.user.deleteMany({ where: { email: authorEmail } });
  await db.word.deleteMany({ where: { id: { in: fixtureWordIds } } });
  await db.$disconnect();
});

test("dictionary meanings, sentence glosses, suggestions, and contributions follow the UI locale", async ({ page }) => {
  for (const locale of ["vi", "en", "zh"] as const) {
    await visitLocale(page, locale, `/dictionary/${mainId}`);
    const header = page.locator("section").filter({ has: page.getByRole("heading", { level: 1 }) }).first();
    const meanings = page.locator(".word-meanings-card");
    await expect(header).toContainText(mainHanzi);
    await expect(header).toContainText("cè");

    if (locale === "vi") {
      await expect(page.locator("#pos-noun h2")).toContainText("Danh từ");
      await expect(page.locator("#pos-verb h2")).toContainText("Động từ");
      await expect(page.locator("#pos-noun")).toContainText(text.curatedVi);
      await expect(page.locator("#meanings-extra")).toContainText(text.legacyVi);
      await expect(page.locator("#pos-verb")).toContainText(text.attachedVi);
      await expect(meanings.getByText("Nghĩa tiếng Việt", { exact: true })).toHaveCount(0);
      await expect(meanings.getByText("Nghĩa tiếng Anh", { exact: true })).toHaveCount(0);
      await expect(page.locator("#meanings-extra h3")).toHaveText("Nghĩa gốc");
      await expect(page.locator("#meanings-extra ol")).toHaveAttribute("lang", "vi");
      await expect(page.locator("#usage")).toContainText(text.usageVi);
      await expect(page.locator("#synonyms")).not.toContainText(text.relationEn);
      await expect(page.locator("#antonyms")).toContainText(text.relationVi);
      await expect(page.locator("#related")).not.toContainText(text.relatedEn);
      await expect(page.locator("#alternates")).not.toContainText(text.alternateEn);
      await expect(page.locator("#same-spelling")).not.toContainText(text.sameSpellingEn);
      await expect(page.locator("#examples")).toContainText(text.wordExampleVi);
      await expect(page.locator("#examples")).not.toContainText(text.wordExampleEn);
      await expect(page.locator("#contributions")).not.toContainText(text.contributionEn);
      await expect(page.locator("#contributions")).toContainText(text.contributionExampleVi);
      await expect(page.locator("#contributions")).not.toContainText(text.contributionExampleEn);
    } else if (locale === "en") {
      await expect(page.locator("#pos-noun h2")).toContainText("Noun");
      await expect(page.locator("#pos-verb h2")).toContainText("Verb");
      await expect(page.locator("#pos-noun")).toContainText(text.curatedEn);
      await expect(page.locator("#meanings-extra")).toContainText(text.legacyEn);
      await expect(page.locator("#pos-verb")).toContainText(text.englishOnly);
      await expect(meanings.getByText("English", { exact: true })).toHaveCount(0);
      await expect(meanings.getByText("Vietnamese", { exact: true })).toHaveCount(0);
      await expect(page.locator("#meanings-extra ol")).toHaveAttribute("lang", "en");
      await expect(page.locator("#usage")).toContainText(text.usageEn);
      await expect(page.locator("#synonyms")).toContainText(text.relationEn);
      await expect(page.locator("#antonyms")).not.toContainText(text.relationVi);
      await expect(page.locator("#related")).toContainText(text.relatedEn);
      await expect(page.locator("#alternates")).toContainText(text.alternateEn);
      await expect(page.locator("#same-spelling")).toContainText(text.sameSpellingEn);
      await expect(page.locator("#examples")).toContainText(text.wordExampleEn);
      await expect(page.locator("#examples")).not.toContainText(text.wordExampleVi);
      await expect(page.locator("#contributions")).toContainText(text.contributionEn);
      await expect(page.locator("#contributions")).toContainText("English");
      await expect(page.locator("#contributions")).toContainText(text.contributionExampleEn);
      await expect(page.locator("#contributions")).not.toContainText(text.contributionExampleVi);
    } else {
      // Chinese UI is a Chinese–English dictionary (Lam 2026-12-11 18:30):
      // headwords stay Chinese, meanings/explanations are English.
      await expect(page.locator("#pos-noun h2")).toContainText("名词");
      await expect(page.locator("#pos-verb h2")).toContainText("动词");
      await expect(page.locator("#pos-noun")).toContainText(text.curatedEn);
      await expect(page.locator("#meanings-extra")).toContainText(text.legacyEn);
      await expect(page.locator("#pos-verb")).toContainText(text.englishOnly);
      await expect(meanings.getByText("暂无释义。", { exact: true })).toHaveCount(0);
      await expect(meanings.getByText("英语释义", { exact: true })).toHaveCount(0);
      await expect(meanings.getByText("越南语释义", { exact: true })).toHaveCount(0);
      await expect(page.locator("#meanings-extra ol")).toHaveAttribute("lang", "en");
      await expect(page.locator('.word-detail-nav-sidebar a[href="#pos-verb"]')).toBeVisible();
      await expect(page.locator("#usage")).toContainText(text.usageEn);
      await expect(page.locator("#synonyms")).toContainText(text.relationEn);
      await expect(page.locator("#antonyms")).not.toContainText(text.relationVi);
      await expect(page.locator("#related")).toContainText(text.relatedEn);
      await expect(page.locator("#alternates")).toContainText(text.alternateEn);
      await expect(page.locator("#same-spelling")).toContainText(text.sameSpellingEn);
      await expect(page.locator("#examples")).toContainText(text.wordExampleEn);
      await expect(page.locator("#examples")).not.toContainText(text.wordExampleVi);
      await expect(page.locator("#contributions")).toContainText(text.contributionEn);
      await expect(page.locator("#contributions")).toContainText("English");
      await expect(page.locator("#contributions")).toContainText(text.contributionExampleEn);
      await expect(page.locator("#contributions")).not.toContainText(text.contributionExampleVi);
    }

    const hiddenTexts = locale === "vi" ? enOnlyTexts : viOnlyTexts;
    for (const hiddenText of hiddenTexts) await expect(page.locator("body")).not.toContainText(hiddenText);

    const response = await page.request.get(`/api/words/${mainId}/contributions`);
    expect(response.ok()).toBe(true);
    const contributionData = await response.json() as {
      items: { id: string; translationVi: string | null; translationEn: string | null }[];
    };
    const meaningContribution = contributionData.items.find((item) => item.id === meaningContributionId);
    expect(Boolean(meaningContribution)).toBe(locale !== "vi");
    const exampleContribution = contributionData.items.find((item) => item.id === exampleContributionId);
    expect(exampleContribution?.translationVi).toBe(locale === "vi" ? text.contributionExampleVi : null);
    expect(exampleContribution?.translationEn).toBe(locale !== "vi" ? text.contributionExampleEn : null);
  }

  const wa = await db.word.findUniqueOrThrow({ where: { id: waId }, select: { simplified: true } });
  for (const locale of ["vi", "en", "zh"] as const) {
    await visitLocale(page, locale, `/dictionary/${waId}`);
    const header = page.locator("section").filter({ has: page.getByRole("heading", { level: 1 }) }).first();
    await expect(header).toContainText(wa.simplified);
    await expect(header).toContainText(waPinyin);
    const meanings = page.locator("#meanings");
    if (locale !== "vi") {
      await expect(meanings).toContainText("Wa ethnic group");
      await expect(meanings.getByText("English", { exact: true })).toHaveCount(0);
    } else {
      await expect(meanings).not.toContainText("Wa ethnic group");
      await expect(meanings.getByText("English", { exact: true })).toHaveCount(0);
    }
  }

  for (const locale of ["vi", "en", "zh"] as const) {
    await visitLocale(page, locale, "/dictionary");
    const search = page.locator('input[name="q"]');
    await search.fill(mainHanzi);
    const option = page.getByRole("listbox").getByRole("option");
    await expect(option).toContainText(mainHanzi);
    await expect(option).toContainText("cè");
    if (locale === "vi") {
      await expect(option).toContainText(text.legacyVi);
      await expect(option).not.toContainText(text.legacyEn);
    } else if (locale === "en") {
      await expect(option).toContainText(text.legacyEn);
      await expect(option).not.toContainText(text.legacyVi);
    } else {
      await expect(option).toContainText(text.legacyEn);
      await expect(option).not.toContainText(text.legacyVi);
    }
  }

  const sentence = `${mainHanzi}。`;
  for (const locale of ["vi", "en", "zh"] as const) {
    await visitLocale(page, locale, `/dictionary?q=${encodeURIComponent(sentence)}`);
    const sourceCard = page.locator("section.card").first();
    await expect(sourceCard.locator("p.hanzi")).toHaveText(sentence);
    await expect(sourceCard).toContainText("cè");
    // The header locale pill always shows VI/EN/中文; only the page content must follow the locale.
    await expect(page.locator("main").getByText("EN", { exact: true })).toHaveCount(0);
    await expect(page.locator("main").getByText("VI", { exact: true })).toHaveCount(0);
    if (locale === "vi") {
      await expect(page.locator("body")).toContainText(text.legacyVi);
      await expect(page.locator("body")).not.toContainText(text.legacyEn);
    } else if (locale === "en") {
      await expect(page.locator("body")).toContainText(text.legacyEn);
      await expect(page.locator("body")).not.toContainText(text.legacyVi);
    } else {
      await expect(page.locator("body")).toContainText(text.legacyEn);
      await expect(page.locator("body")).not.toContainText(text.legacyVi);
    }
  }
});

test("usage notes follow the selected locale for 上衣", async ({ page }) => {
  const upperGarment = await db.word.findFirstOrThrow({
    where: { simplified: "上衣" },
    orderBy: { id: "asc" },
    select: { id: true },
  });

  await visitLocale(page, "vi", `/dictionary/${upperGarment.id}`);
  const viUsageJump = page.locator('.word-detail-nav-sidebar a[href="#usage"]');
  await expect(viUsageJump).toBeVisible();
  await expect(page.locator("#usage")).toContainText("lượng từ: 件");

  await visitLocale(page, "en", `/dictionary/${upperGarment.id}`);
  const enUsageJump = page.locator('.word-detail-nav-sidebar a[href="#usage"]');
  await expect(enUsageJump).toBeVisible();
  await expect(page.locator("#usage")).toContainText("CL:");
});

test("shows Hán-Việt readings and attribution in every locale only when unambiguous", async ({ page }) => {
  const study = await db.word.findFirstOrThrow({ where: { simplified: "学习" }, select: { id: true } });
  const bank = await db.word.findFirstOrThrow({ where: { simplified: "银行" }, select: { id: true } });

  for (const locale of ["vi", "en", "zh"] as const) {
    await visitLocale(page, locale, `/dictionary/${study.id}`);
    const reading = page.getByTestId("hanviet");
    await expect(reading).toHaveText("[HỌC TẬP]");
    await expect(reading).toHaveAttribute("lang", "vi");
    const styles = await reading.evaluate((element) => ({
      color: getComputedStyle(element).color,
      parentColor: getComputedStyle(element.parentElement!).color,
      backgroundColor: getComputedStyle(element).backgroundColor,
    }));
    expect(styles.color).toBe(styles.parentColor);
    expect(styles.backgroundColor).toBe("rgba(0, 0, 0, 0)");
    await expect(page.getByText("ph0ngp/hanviet-pinyin-wordlist (MIT)", { exact: false })).toBeVisible();
  }

  await visitLocale(page, "vi", `/dictionary/${bank.id}`);
  await expect(page.getByTestId("hanviet")).toHaveCount(0);
});
