import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

const stamp = Date.now().toString(36);
let cardWordId = "";
let synonymId = "";
let antonymId = "";
let attachedOnlyId = "";
let bareId = "";
let usageId = "";
let multiPosWordId = "";
let nullPosMultiWordId = "";
let legacyMultiPosWordId = "";
let multiPosSenseIds: string[] = [];
const screenshotDir = process.env.WIDE_SCREENSHOT_DIR;

async function capture(page: Page, filename: string, fullPage = false) {
  if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/${filename}`, fullPage });
}

// Poll, not a one-shot read: right after setViewportSize the renderer can still report
// the pre-resize layout (scrollWidth 330 at a 320 viewport) for <100ms before the next
// layout pass settles it to 320. The property under test is the steady state, so wait
// for it; a genuine overflow still fails once the poll times out.
async function expectNoHorizontalOverflow(page: Page) {
  await expect.poll(async () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

async function expandHanziTree(page: Page) {
  const toggle = page.getByTestId("hanzi-tree-toggle");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}

function navSelector(page: Page) {
  return (page.viewportSize()?.width ?? 1280) >= 1024 ? ".word-detail-nav-sidebar" : ".word-detail-nav";
}

function navLink(page: Page, href: string) {
  return page.locator(`${navSelector(page)} a[href="${href}"]`);
}

test.beforeAll(async () => {
  const mk = (suffix: string, simplified: string, pinyinNumbered: string, pinyinMarks: string, pos: string[] = []) =>
    db.word.create({
      data: {
        id: `card-${stamp}-${suffix}`, simplified, traditional: simplified,
        pinyinNumbered, pinyinMarks, pinyinPlain: pinyinNumbered.replace(/[0-9 ]/g, ""),
        pos, meaningEn: [], meaningVi: [], glossEn: [], glossVi: [],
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
      id: `card-${stamp}-ex-attached-2`, wordId: main.id, senseId: noun.id, textZh: "这个测戊很简单。",
      pinyin: "zhè ge cè wù hěn jiǎn dān。", translationVi: "Bài kiểm tra này rất dễ.",
      translationEn: "This test is easy.", source: "test", sourceRef: null,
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

  // All examples sense-attached: no separate examples card.
  const attachedOnly = await mk("attached", "测癸", "ce4 gui3", "cè guǐ");
  const attachedNoun = await db.wordSense.create({
    data: { id: `card-${stamp}-attached-noun`, wordId: attachedOnly.id, ordinal: 1, pos: "noun", meaningVi: "sự đo lường", meaningEn: "measurement", grammarPattern: "测癸 + 的 + Danh từ（结果）", source: "test", sourceRef: "noun-1" },
  });
  await db.wordSense.create({
    data: { id: `card-${stamp}-attached-bare`, wordId: attachedOnly.id, ordinal: 2, pos: null, meaningVi: "thử", meaningEn: null, source: "test", sourceRef: "bare-1" },
  });
  await db.example.create({
    data: {
      id: `card-${stamp}-ex-attached-only`, wordId: attachedOnly.id, senseId: attachedNoun.id, textZh: "这是一个测癸。",
      pinyin: "zhè shì yí gè cè guǐ。", translationVi: "Đây là một phép đo.",
      translationEn: "This is a measurement.", source: "test", sourceRef: null,
    },
  });
  attachedOnlyId = attachedOnly.id;

  // No senses and no legacy meanings: the empty-meanings state.
  const bare = await mk("bare", "测子", "ce4 zi3", "cè zǐ");
  bareId = bare.id;

  const nullPosMulti = await mk("null-pos-multi", "测卯", "ce4 mao3", "cè mǎo", ["V", "N"]);
  const nullPosSenseIds = [`card-${stamp}-null-pos-sense-1`, `card-${stamp}-null-pos-sense-2`];
  await db.wordSense.createMany({
    data: nullPosSenseIds.map((id, index) => ({
      id,
      wordId: nullPosMulti.id,
      ordinal: index + 1,
      pos: null,
      meaningVi: `nghĩa thử ${index + 1}`,
      meaningEn: `test meaning ${index + 1}`,
      source: "detail-cards-e2e",
      sourceRef: `null-pos-${index + 1}`,
    })),
  });
  nullPosMultiWordId = nullPosMulti.id;
  multiPosSenseIds.push(...nullPosSenseIds);

  const legacyPosMulti = await db.word.create({
    data: {
      id: `card-${stamp}-legacy-pos-multi`,
      simplified: "测辰",
      traditional: "测辰",
      pinyinNumbered: "ce4 chen2",
      pinyinMarks: "cè chén",
      pinyinPlain: "cechen",
      pos: ["V", "N"],
      meaningEn: ["legacy test meaning"],
      meaningVi: ["nghĩa cũ"],
      glossEn: [],
      glossVi: [],
      searchEn: "",
      searchVi: "",
      source: "test",
    },
  });
  legacyMultiPosWordId = legacyPosMulti.id;

  // A classifier note in the legacy meanings: usage card, then related.
  const usage = await db.word.create({
    data: {
      id: `card-${stamp}-usage`, simplified: "测丑", traditional: "测丑",
      pinyinNumbered: "ce4 chou3", pinyinMarks: "cè chǒu", pinyinPlain: "cechou",
      pos: [], meaningEn: ["used as a noun"], meaningVi: ["lượng từ: 个"], glossEn: [], glossVi: [],
      searchEn: "", searchVi: "", source: "test",
    },
  });
  usageId = usage.id;

  const development = await db.word.findFirstOrThrow({
    where: { simplified: "发展", pos: { hasEvery: ["V", "N"] } },
    select: { id: true },
  });
  const lastSense = await db.wordSense.aggregate({
    where: { wordId: development.id },
    _max: { ordinal: true },
  });
  const firstOrdinal = (lastSense._max.ordinal ?? 0) + 1;
  const developmentSenses = [
    { id: `card-${stamp}-development-noun`, ordinal: firstOrdinal, pos: "noun", meaningVi: "sự phát triển", meaningEn: "development", sourceRef: "noun" },
    { id: `card-${stamp}-development-verb`, ordinal: firstOrdinal + 1, pos: "verb", meaningVi: "phát triển", meaningEn: "to develop", sourceRef: "verb" },
  ];
  await db.wordSense.createMany({
    data: developmentSenses.map((sense) => ({
      ...sense,
      wordId: development.id,
      source: "detail-cards-e2e",
    })),
  });
  multiPosWordId = development.id;
  multiPosSenseIds.push(...developmentSenses.map(({ id }) => id));
});
test.afterAll(async () => {
  await db.wordSense.deleteMany({ where: { id: { in: multiPosSenseIds } } });
  await db.word.deleteMany({ where: { id: { startsWith: `card-${stamp}-` } } });
});

/** Word detail cards (plan §4): section order, sense numbering, relation rows,
 *  highlighted examples, mobile overflow, copy. Needs a seeded database. */
test("detail cards render in order with numbered senses, relations and highlights", async ({ page }) => {
  await page.goto(`/dictionary/${cardWordId}`);

  await expect(page.locator(".word-detail-sections")).toHaveCount(1);
  await expect(page.locator(".word-detail-sections > section.card").first()).toHaveAttribute("id", "vocabulary");
  await expect(page.locator(".word-meanings-card.card")).toHaveCount(2);
  const order = await page.locator("section[id]").evaluateAll((els) => els.map((el) => el.id));
  expect(order.slice(0, 7)).toEqual(["vocabulary", "pos-noun", "pos-verb", "characters", "examples", "synonyms", "antonyms"]);
  await expect(page.locator("#characters")).toHaveCount(1);

  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const layoutOrder = await page.evaluate((selector) => {
      const nav = document.querySelector(selector)!;
      const tocSections = Array.from(nav.querySelectorAll<HTMLAnchorElement>("a[href]"))
        .filter((link) => document.querySelector(link.getAttribute("href") ?? "")?.tagName === "SECTION")
        .map((link) => link.getAttribute("href")!.slice(1));
      const visualSections = Array.from(document.querySelectorAll(".word-detail-main section[id], .word-detail-side[id], .word-detail-extras section[id]"))
        .map((section) => section.id);
      return { tocSections, visualSections };
    }, navSelector(page));
    expect(layoutOrder.tocSections).toEqual(layoutOrder.visualSections);
  }

  // Senses are numbered within each POS group and show only the selected language.
  const meanings = page.locator(".word-meanings-card");
  await expect(meanings).toHaveCount(2);
  const senseItems = page.locator(".word-meanings-card ol li");
  await expect(senseItems).toHaveCount(2);
  await expect(senseItems.nth(0).locator('p[lang="vi"]').first()).toContainText("sự kiểm tra");
  await expect(senseItems.nth(1).locator('p[lang="vi"]').first()).toContainText("kiểm tra");
  await expect(meanings.getByText("Nghĩa tiếng Việt", { exact: true })).toHaveCount(0);
  await expect(meanings.getByText("Nghĩa tiếng Anh", { exact: true })).toHaveCount(0);
  await expect(meanings.getByText("1.", { exact: true })).toHaveCount(0);

  await expect(page.locator("#pos-noun h2")).toContainText("Danh từ");
  await expect(page.locator("#pos-verb h2")).toContainText("Động từ");

  // Synonym and antonym rows link to their words.
  await expect(page.locator("#synonyms a[href^=\"/dictionary/\"]").first()).toBeVisible();
  await expect(page.locator("#antonyms a[href^=\"/dictionary/\"]").first()).toBeVisible();
  for (const section of ["#synonyms", "#antonyms"]) {
    const card = page.locator(`${section} .word-card-snap-item`).first();
    await expect(card.getByRole("button", { name: "Nghe", exact: true })).toBeVisible();
    await expect(card.locator("a button")).toHaveCount(0);
  }

  // The word is highlighted inside its examples, once per example.
  const exampleHighlights = page.locator("#examples [data-testid='example-word-highlight']");
  await expect(exampleHighlights).toHaveCount(1);
  await expect(exampleHighlights.first()).toHaveText("测戊");
  await expect(exampleHighlights.first()).toHaveClass(/text-brand/);
  await expect(exampleHighlights.first()).not.toHaveClass(/bg-/);
  await expect(page.locator(".word-meanings-card [data-testid='example-word-highlight']")).toHaveCount(2);
  // Only the first example per meaning shows; the rest collapse behind
  // the "Xem thêm" pill toggle (Lam).
  const secondExample = page.locator(".word-meanings-card [data-testid='dictionary-example']").filter({ hasText: "Bài kiểm tra này rất dễ." });
  await expect(secondExample).toBeHidden();
  const examplesToggle = page.locator("#pos-noun").getByTestId("examples-toggle");
  await expect(examplesToggle).toHaveAttribute("aria-expanded", "false");
  await expect(examplesToggle).toHaveText("Xem thêm");
  // Pill sits below the meaning line, left-aligned (Lam).
  const glossBox = await page.locator("#pos-noun [data-meaning-gloss]").first().boundingBox();
  const toggleBox = await examplesToggle.boundingBox();
  expect(glossBox).not.toBeNull();
  expect(toggleBox).not.toBeNull();
  expect(toggleBox!.y).toBeGreaterThan(glossBox!.y + glossBox!.height);
  expect(Math.abs(toggleBox!.x - glossBox!.x)).toBeLessThan(40);
  await examplesToggle.click();
  await expect(secondExample).toBeVisible();
  await expect(examplesToggle).toHaveAttribute("aria-expanded", "true");
  await expect(examplesToggle).toHaveText("Thu gọn");
  await examplesToggle.click();
  await expect(secondExample).toBeHidden();
  const generalExample = page.locator("#examples-content .example-block").first();
  await expect(generalExample).toBeVisible();
  await expect(generalExample.locator("p.text-xs")).toHaveCount(0);
  await expect(generalExample.locator("a")).toHaveCount(0);
  // No continuous line down the meanings table; each numbered sense has its own.
  await expect(page.locator("#pos-noun-content")).not.toHaveClass(/border-l-2/);
  // Vertical line sits under the meaning number, spanning its child lines.
  await expect(page.locator("#pos-noun-content ol > li").first()).not.toHaveClass(/border-l-2/);
  const children = page.locator("#pos-noun-content [data-meaning-children]").first();
  await expect(children).toHaveCSS("border-left-width", "2px");
  await expect(children).toHaveCSS("border-left-style", "solid");

  await page.setViewportSize({ width: 1440, height: 900 });
  await capture(page, "detail-1440x900.png", true);
  const wide = await page.evaluate(() => {
    const rect = (selector: string) => {
      const element = document.querySelector(selector)!;
      const { left, right, top, bottom, width } = element.getBoundingClientRect();
      return { left, right, top, bottom, width };
    };
    return {
      nav: rect(".word-detail-nav-sticky"),
      main: rect(".word-detail-main"),
      meanings: rect(".word-meanings-card"),
      characters: rect("#characters"),
      wrapper: rect("[data-dictionary-wide]"),
    };
  });
  expect(wide.nav.right).toBeLessThanOrEqual(wide.main.left);
  expect(wide.characters.left).toBeGreaterThanOrEqual(wide.meanings.right);
  expect(Math.abs(wide.wrapper.width - 1296)).toBeLessThanOrEqual(2);

  await page.setViewportSize({ width: 1100, height: 800 });
  await capture(page, "detail-1100x800.png", true);
  const medium = await page.evaluate(() => {
    const nav = document.querySelector(".word-detail-nav-sticky")!.getBoundingClientRect();
    const main = document.querySelector(".word-detail-main")!.getBoundingClientRect();
    const characters = document.querySelector("#characters")!.getBoundingClientRect();
    return { nav, main, characters };
  });
  expect(medium.nav.right).toBeLessThanOrEqual(medium.main.left);
  expect(medium.characters.top).toBeGreaterThanOrEqual(medium.main.bottom);

  await page.setViewportSize({ width: 390, height: 844 });
  await capture(page, "detail-390x844.png", true);
  const phone = await page.evaluate(() => {
    const nav = document.querySelector(".word-detail-nav-sticky")!.getBoundingClientRect();
    const header = document.querySelector(".word-detail-sections > section")!.getBoundingClientRect();
    const meanings = document.querySelector(".word-meanings-card")!.getBoundingClientRect();
    const characters = document.querySelector("#characters")!.getBoundingClientRect();
    return { navBottom: nav.bottom, headerTop: header.top, charactersTop: characters.top, meaningsBottom: meanings.bottom };
  });
  expect(phone.navBottom).toBeLessThanOrEqual(phone.headerTop);
  expect(phone.charactersTop).toBeGreaterThanOrEqual(phone.meaningsBottom);

  for (const size of [
    { width: 1024, height: 800 },
    { width: 1199, height: 800 },
    { width: 1200, height: 800 },
    { width: 1279, height: 800 },
    { width: 1280, height: 800 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(size);
    const boxes = await page.evaluate(() => {
      const box = (selector: string) => {
        const { left, right, top, bottom } = document.querySelector(selector)!.getBoundingClientRect();
        return { left, right, top, bottom };
      };
      return { nav: box(".word-detail-nav-sticky"), main: box(".word-detail-main"), header: box(".word-detail-sections > section"), meanings: box(".word-meanings-card"), characters: box("#characters") };
    });
    if (size.width < 1024) {
      expect(boxes.nav.bottom).toBeLessThanOrEqual(boxes.header.top);
      expect(boxes.characters.top).toBeGreaterThanOrEqual(boxes.meanings.bottom);
    } else if (size.width < 1280) {
      expect(boxes.nav.right).toBeLessThanOrEqual(boxes.main.left);
      expect(boxes.characters.top).toBeGreaterThanOrEqual(boxes.main.bottom);
    } else {
      expect(boxes.nav.right).toBeLessThanOrEqual(boxes.main.left);
      expect(boxes.characters.left).toBeGreaterThanOrEqual(boxes.meanings.right);
    }
  }

  for (const size of [
    { width: 360, height: 640 },
    { width: 844, height: 390 },
    { width: 720, height: 450 },
  ]) {
    await page.setViewportSize(size);
    await expectNoHorizontalOverflow(page);
  }

  await page.setViewportSize({ width: 320, height: 568 });
  await capture(page, "detail-320x568.png", true);
  await expectNoHorizontalOverflow(page);

  // Narrow viewport: no horizontal overflow (polled: same post-resize reflow race).
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("no-POS meanings follow the mobile TOC order and collapse with their content", async ({ page }) => {
  const hello = await db.word.findFirstOrThrow({ where: { simplified: "一心一意" }, select: { id: true } }); // no POS before or after the Wiktionary fill (你好 gains interjection)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/dictionary/${hello.id}`);

  const nav = page.locator(".word-detail-nav");
  const links = await nav.locator("a[href]").evaluateAll((anchors) => anchors.map((anchor) => ({
    href: anchor.getAttribute("href"),
    label: anchor.textContent?.trim(),
  })));
  expect(links[0]).toMatchObject({ href: "#vocabulary", label: "Từ vựng" });
  expect(links[1]).toMatchObject({ href: "#meanings", label: "Nghĩa" });
  const examplesIndex = links.findIndex(({ href }) => href === "#examples");
  if (examplesIndex >= 0) expect(examplesIndex).toBeGreaterThan(1);
  expect(links).toContainEqual({ href: "#characters", label: "Chữ Hán" });

  const toggle = page.locator('#meanings button[aria-controls="meanings-content"]');
  const content = page.locator("#meanings-content");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(content).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(content).toBeHidden();
});

test("section heading gaps stay compact on mobile and desktop", async ({ page }) => {
  const study = await db.word.findFirstOrThrow({ where: { simplified: "学习" }, select: { id: true } });
  const hello = await db.word.findFirstOrThrow({ where: { simplified: "一心一意" }, select: { id: true } }); // no POS before or after the Wiktionary fill (你好 gains interjection)

  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/dictionary/${study.id}`);
    const verbGap = await page.locator("#pos-verb").evaluate((section) => {
      const heading = section.querySelector("h2")!.getBoundingClientRect();
      const content = section.querySelector("#pos-verb-content")!.getBoundingClientRect();
      return content.top - heading.bottom;
    });
    expect(verbGap).toBeGreaterThanOrEqual(0);
    expect(verbGap).toBeLessThanOrEqual(24);

    await page.goto(`/dictionary/${hello.id}`);
    const meaningsGap = await page.locator("#meanings").evaluate((section) => {
      const heading = section.querySelector("h2")!.getBoundingClientRect();
      const content = section.querySelector("#meanings-content")!.getBoundingClientRect();
      return content.top - heading.bottom;
    });
    expect(meaningsGap).toBeGreaterThanOrEqual(0);
    expect(meaningsGap).toBeLessThanOrEqual(24);
  }
});

test("keyboard jump activates and focuses a detail section", async ({ page }) => {
  await page.goto("/dictionary");
  await page.goto(`/dictionary/${cardWordId}`);
  const wordUrl = page.url();
  const link = navLink(page, "#examples");
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#examples")).toBeFocused();
  await expect(page).toHaveURL(/#examples$/);
  await page.goBack();
  await expect(page).toHaveURL(wordUrl);
});

test("vocabulary is first on desktop and mobile and returns the page to the header", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dictionary/${cardWordId}`);
  const desktopLinks = page.locator(".word-detail-nav-sidebar a[href]");
  await expect(desktopLinks.first()).toHaveAttribute("href", "#vocabulary");
  await expect(desktopLinks.first()).toHaveText("Từ vựng");

  await page.evaluate(() => window.scrollTo({ top: 1500, behavior: "instant" }));
  const vocabularyLink = navLink(page, "#vocabulary");
  await vocabularyLink.click();
  await expect(page.locator("#vocabulary")).toBeFocused();
  await expect(page).toHaveURL(/#vocabulary$/);
  await expect.poll(async () => page.evaluate(() => {
    const vocabulary = document.querySelector("#vocabulary")!.getBoundingClientRect().top;
    const headerBottom = document.querySelector("header.sticky")!.getBoundingClientRect().bottom;
    return Math.abs(vocabulary - headerBottom);
  })).toBeLessThanOrEqual(4);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/dictionary/${cardWordId}`);
  const mobileLinks = page.locator(".word-detail-nav a[href]");
  await expect(mobileLinks.first()).toHaveAttribute("href", "#vocabulary");
  await expect(mobileLinks.first()).toHaveText("Từ vựng");
});

test("section navigation scrolls, tracks the active section, and restores the previous hash", async ({ page }) => {
  await page.goto(`/dictionary/${cardWordId}#pos-noun`);
  const examplesLink = navLink(page, "#examples");
  await expect(examplesLink).toHaveText("Ví dụ");
  await examplesLink.click();
  await expect(examplesLink).toHaveAttribute("aria-current", "true");
  await expect(page).toHaveURL(/#examples$/);
  await expect(page.locator("#examples")).toBeFocused();
  const examplesPosition = await page.evaluate(() => ({
    sectionTop: document.querySelector("#examples")!.getBoundingClientRect().top,
    headerBottom: document.querySelector("header.sticky")!.getBoundingClientRect().bottom,
  }));
  expect(examplesPosition.sectionTop).toBeGreaterThanOrEqual(examplesPosition.headerBottom - 1);

  await page.evaluate(() => { document.body.style.paddingBottom = "900px"; });
  for (let step = 0; step < 100; step += 1) {
    await page.mouse.wheel(0, 40);
    await page.waitForTimeout(25);
    const relatedPassed = await page.evaluate(() => {
      const related = document.querySelector("#related")!;
      const header = document.querySelector("header.sticky")!;
      return related.getBoundingClientRect().top <= header.getBoundingClientRect().bottom;
    });
    if (relatedPassed) break;
  }
  const relatedLink = navLink(page, "#related");
  await expect(relatedLink).toHaveAttribute("aria-current", "true");

  await page.goBack();
  await expect(page).toHaveURL(/#pos-noun$/);
  await expect(navLink(page, "#pos-noun")).toHaveAttribute("aria-current", "true");
});

test("multi-POS meanings have localized navigation anchors", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dictionary/${multiPosWordId}`);
  await expect(page.locator(".word-detail-nav-sidebar a[href]").first()).toHaveAttribute("href", "#vocabulary");
  await expect(page.locator('.word-meanings-card[id^="pos-"]')).toHaveCount(2);
  await expect(page.locator("#pos-noun h2")).toContainText("Danh từ");
  await expect(page.locator("#pos-verb h2")).toContainText("Động từ");
  await expect(page.getByRole("heading", { name: "Nghĩa", exact: true })).toHaveCount(0);
  await expect(page.locator(".word-meanings-card").getByText("Nghĩa tiếng Việt", { exact: true })).toHaveCount(0);
  const nounToggle = page.locator('#pos-noun button[aria-controls="pos-noun-content"]');
  const verbToggle = page.locator('#pos-verb button[aria-controls="pos-verb-content"]');
  await expect(page.locator("#pos-noun #meanings")).toHaveCount(1);
  await expect(page.locator("#meanings-extra")).toContainText("tăng trưởng");
  await expect(nounToggle).toHaveAttribute("aria-expanded", "true");
  await expect(verbToggle).toHaveAttribute("aria-expanded", "true");
  await nounToggle.click();
  await expect(nounToggle).toHaveAttribute("aria-expanded", "false");
  await expect(verbToggle).toHaveAttribute("aria-expanded", "true");
  await navLink(page, "#pos-noun").click();
  await expect(nounToggle).toHaveAttribute("aria-expanded", "true");

  const posLinks = page.locator('.word-detail-nav-sidebar a[href^="#pos-"]');
  await expect(posLinks).toHaveText(["Danh từ", "Động từ"]);
  await page.evaluate(() => { document.body.style.paddingBottom = "900px"; });
  await posLinks.nth(1).click();
  await expect(posLinks.nth(1)).toHaveAttribute("aria-current", "true");
  await expect(page).toHaveURL(/#pos-verb$/);
  await expect.poll(async () => page.evaluate(() => {
    const heading = document.querySelector("#pos-verb")!.getBoundingClientRect().top;
    const headerBottom = document.querySelector("header.sticky")!.getBoundingClientRect().bottom;
    return Math.abs(heading - headerBottom);
  })).toBeLessThanOrEqual(4);
});

test("null-POS multi-POS words link separately to one heading and share active state", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dictionary/${nullPosMultiWordId}`);
  const posLinks = page.locator('.word-detail-nav-sidebar a[href^="#pos-"]');
  await expect(posLinks).toHaveText(["Động từ", "Danh từ"]);
  await expect(posLinks.nth(0)).toHaveAttribute("href", "#pos-verb");
  await expect(posLinks.nth(1)).toHaveAttribute("href", "#pos-noun");
  await expect(page.locator("#pos-verb h2")).toContainText("Động từ · Danh từ");
  await expect(page.locator("#pos-noun")).toHaveCount(1);

  await page.evaluate(() => { document.body.style.paddingBottom = "900px"; });
  await posLinks.nth(1).click();
  await expect(page).toHaveURL(/#pos-noun$/);
  await expect(page.locator("#pos-verb")).toBeFocused();
  await expect(posLinks.nth(0)).toHaveAttribute("aria-current", "true");
  await expect(posLinks.nth(1)).toHaveAttribute("aria-current", "true");
});

test("legacy multi-POS headings provide aliases for each word type", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dictionary/${legacyMultiPosWordId}`);
  await expect(page.locator(".word-meanings-card")).toHaveCount(1);
  await expect(page.locator("#pos-verb h2")).toContainText("Động từ · Danh từ");
  await expect(page.locator("#pos-verb")).toContainText("nghĩa cũ");
  const posLinks = page.locator('.word-detail-nav-sidebar a[href^="#pos-"]');
  await expect(posLinks).toHaveText(["Động từ", "Danh từ"]);
  await posLinks.nth(1).click();
  await expect(page).toHaveURL(/#pos-noun$/);
  await expect(posLinks.nth(0)).toHaveAttribute("aria-current", "true");
  await expect(posLinks.nth(1)).toHaveAttribute("aria-current", "true");
});

test("word POS supplies a category when its senses have no POS", async ({ page }) => {
  const study = await db.word.findFirstOrThrow({ where: { simplified: "学习" }, select: { id: true } });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dictionary/${study.id}`);
  await expect(navLink(page, "#pos-verb")).toHaveText("Động từ");
  await expect(navLink(page, "#meanings")).toHaveCount(0);
  await expect(navLink(page, "#meanings-extra")).toHaveCount(0);
  await expect(page.locator(`${navSelector(page)} a`).filter({ hasText: "Nghĩa" })).toHaveCount(0);
  await expect(page.locator("#pos-verb h2")).toContainText("Động từ");
  await expect(page.locator("#pos-verb #meanings")).toHaveCount(1);
});

test("legacy #meanings deep links target the first POS card and no-POS card", async ({ page }) => {
  const study = await db.word.findFirstOrThrow({ where: { simplified: "学习" }, select: { id: true } });
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto(`/dictionary/${study.id}#meanings`);
  await expect(page.locator("#pos-verb #meanings")).toHaveCount(1);
  await expect.poll(async () => page.evaluate(() => {
    const card = document.querySelector(".word-meanings-card")!.getBoundingClientRect();
    const headerBottom = document.querySelector("header.sticky")!.getBoundingClientRect().bottom;
    const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
    if (atBottom && card.top >= headerBottom && card.bottom <= window.innerHeight) return 0;
    return Math.abs(card.top - headerBottom);
  })).toBeLessThanOrEqual(4);

  // A word with no meanings has no meanings card to deep-link to.
  await page.goto(`/dictionary/${bareId}#meanings`);
  await expect(page.locator("#meanings")).toHaveCount(0);
  await expect(page.locator("#vocabulary")).toBeVisible();
});

test("history restoration expands a collapsed POS target", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dictionary/${multiPosWordId}#pos-noun`);
  const nounToggle = page.locator('#pos-noun button[aria-controls="pos-noun-content"]');
  await expect(nounToggle).toHaveAttribute("aria-expanded", "true");
  await nounToggle.click();
  await expect(nounToggle).toHaveAttribute("aria-expanded", "false");

  await navLink(page, "#pos-verb").click();
  await expect(page).toHaveURL(/#pos-verb$/);
  await page.goBack();
  await expect(page).toHaveURL(/#pos-noun$/);
  await expect(nounToggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#pos-noun-content")).toBeVisible();
  await expect.poll(async () => page.evaluate(() => {
    const card = document.querySelector("#pos-noun")!.getBoundingClientRect();
    const headerBottom = document.querySelector("header.sticky")!.getBoundingClientRect().bottom;
    return Math.abs(card.top - headerBottom);
  })).toBeLessThanOrEqual(4);
});

test("character panel switches between characters in one practice block", async ({ page }) => {
  const study = await db.word.findFirstOrThrow({ where: { simplified: "学习" }, select: { id: true } });
  await page.setViewportSize({ width: 1568, height: 880 });
  await page.goto(`/dictionary/${study.id}`);
  const characters = page.locator("#characters");
  const switcher = characters.getByRole("navigation", { name: "Chữ Hán" });
  await expect(switcher.getByRole("button")).toHaveText(["学", "习", "學", "習"]);
  const selected = characters.getByTestId("selected-character");
  await expect(selected.getByRole("link")).toHaveText("学");
  await expect(characters.locator("#characters-content .card")).toHaveCount(0);
  await expect(characters.locator("#characters-content")).not.toHaveClass(/border-l-2/);

  const secondCharacter = switcher.getByRole("button", { name: "习", exact: true });
  await secondCharacter.click();
  await expect(secondCharacter).toHaveAttribute("aria-current", "true");
  await expect(selected.getByRole("link")).toHaveText("习");
  await expect(selected.getByText("xí", { exact: true })).toBeVisible();
  await expect(selected.getByRole("img", { name: "习", exact: true })).toBeVisible();
  await expect(selected.getByText(/^\d+ nét$/)).toBeVisible();
  await expect(selected.getByText("Nét bộ thủ được tô đỏ", { exact: true })).toHaveCount(0);
  await selected.scrollIntoViewIfNeeded();
  await capture(page, "learning-character-1568x880.png");

  await page.setViewportSize({ width: 360, height: 800 });
  await characters.scrollIntoViewIfNeeded();
  await expectNoHorizontalOverflow(page);
  await capture(page, "learning-character-360x800.png");
  await page.setViewportSize({ width: 320, height: 800 });
  await expectNoHorizontalOverflow(page);
});

test("HanziWriter outline paths render and its actions do not raise page errors", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.setViewportSize({ width: 1568, height: 880 });
  await page.goto("/dictionary/3f81c8bb2ca3acd4");

  const selected = page.locator("#characters [data-testid='selected-character']");
  const writer = selected.locator("svg.hw");
  const outlineStroke = await page.evaluate(() => {
    const color = getComputedStyle(document.documentElement).getPropertyValue("--color-stroke-outline").trim();
    const probe = document.createElement("span");
    probe.style.color = color;
    document.body.append(probe);
    const computed = getComputedStyle(probe).color;
    probe.remove();
    const rgb = computed.match(/\d+/g)?.slice(0, 3);
    if (!rgb) throw new Error("The stroke outline theme color is invalid");
    return `rgba(${rgb.join(",")},1)`;
  });
  await expect(writer.locator(`path[stroke="${outlineStroke}"]`).first()).toBeAttached();

  const animate = selected.getByRole("button", { name: "Xem nét", exact: true });
  const practice = selected.getByRole("button", { name: "Luyện viết", exact: true });
  for (const width of [1568, 360, 320]) {
    await page.setViewportSize({ width, height: 880 });
    await selected.scrollIntoViewIfNeeded();
    await expect(animate).toHaveCSS("white-space", "nowrap");
    await expect(practice).toHaveCSS("white-space", "nowrap");
    const boxes = await page.evaluate(() => {
      const card = document.querySelector("#characters")!.getBoundingClientRect();
      const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("#characters-content [data-testid='selected-character'] button:not(.speak-button)"));
      return {
        card: { left: card.left, right: card.right },
        buttons: buttons.map((button) => {
          const rect = button.getBoundingClientRect();
          return { left: rect.left, right: rect.right, scrollWidth: button.scrollWidth, clientWidth: button.clientWidth };
        }),
      };
    });
    expect(boxes.buttons).toHaveLength(2);
    expect(boxes.buttons.every((button) => button.left >= boxes.card.left && button.right <= boxes.card.right && button.scrollWidth <= button.clientWidth)).toBe(true);
    await expectNoHorizontalOverflow(page);
  }

  await animate.click();
  await practice.click();
  await expect(selected.getByRole("status")).not.toBeEmpty();
  expect(pageErrors).toEqual([]);
});

test("traditional practice cards retain repeated characters with distinct readings", async ({ page }) => {
  const word = await db.word.findFirstOrThrow({ where: { simplified: "板上钉钉" }, select: { id: true } });
  await page.goto(`/dictionary/${word.id}`);
  const characters = page.locator("#characters");
  const buttons = characters.getByRole("navigation", { name: "Chữ Hán" }).getByRole("button");
  await expect(buttons).toHaveText(["板", "上", "钉", "钉", "釘", "釘"]);
  const selected = characters.getByTestId("selected-character");
  await buttons.nth(4).click();
  await expect(selected.getByText("dìng", { exact: true })).toBeVisible();
  await buttons.nth(5).click();
  await expect(selected.getByText("dīng", { exact: true })).toBeVisible();
});

test("single-character details do not render a character switcher", async ({ page }) => {
  const word = await db.word.findFirstOrThrow({ where: { simplified: "博" }, select: { id: true } });
  await page.goto(`/dictionary/${word.id}`);
  const characters = page.locator("#characters");
  await expect(characters.getByRole("navigation", { name: "Chữ Hán" })).toHaveCount(0);
  await expect(characters.getByTestId("selected-character")).toContainText("博");
});

test("desktop Block TOC remains sticky and shares active state with mobile Gooey navigation", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dictionary/${cardWordId}`);
  const sidebar = page.locator(".word-detail-nav-sidebar");
  await expect(sidebar).toBeVisible();
  await expect(page.locator(".word-detail-nav")).toBeHidden();
  await page.evaluate(() => {
    document.body.style.paddingBottom = "1600px";
    window.scrollTo({ top: 1500, behavior: "instant" });
  });
  await expect.poll(async () => page.evaluate(() => {
    const navTop = document.querySelector(".word-detail-nav-sidebar")!.getBoundingClientRect().top;
    const headerBottom = document.querySelector("header.sticky")!.getBoundingClientRect().bottom;
    return Math.abs(navTop - headerBottom - 16);
  })).toBeLessThanOrEqual(2);

  const relatedLink = navLink(page, "#related");
  await relatedLink.click();
  await expect(relatedLink).toHaveAttribute("aria-current", "true");
  await expect(page).toHaveURL(/#related$/);
  await page.evaluate(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  });
  await expect.poll(async () => navLink(page, "#vocabulary").getAttribute("aria-current")).toBe("true");
  await page.evaluate(() => document.querySelector("#related")!.scrollIntoView({ block: "start", behavior: "instant" }));
  await expect.poll(async () => relatedLink.getAttribute("aria-current")).toBe("true");

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".word-detail-nav")).toBeVisible();
  await expect(sidebar).toBeHidden();
});

test("history restores the active Characters selection beside the main column", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dictionary/${cardWordId}`);
  const charactersLink = navLink(page, "#characters");
  await charactersLink.click();
  await expect(charactersLink).toHaveAttribute("aria-current", "true");
  const examplesLink = navLink(page, "#examples");
  await examplesLink.click();
  await expect(examplesLink).toHaveAttribute("aria-current", "true");
  await page.goBack();
  await expect(page).toHaveURL(/#characters$/);
  await expect(charactersLink).toHaveAttribute("aria-current", "true");
});

test("scroll spy uses the passed main section instead of the sticky Characters rail", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dictionary/${cardWordId}`);
  await navLink(page, "#examples").waitFor();
  const positions = await page.evaluate(() => {
    const noun = document.querySelector("#pos-noun")!;
    const examples = document.querySelector("#examples")!;
    const header = document.querySelector("header.sticky")!;
    const offset = header.getBoundingClientRect().height;
    const top = noun.getBoundingClientRect().top + window.scrollY - (offset - 60);
    window.scrollTo({ top, behavior: "instant" });
    return {
      nounTop: noun.getBoundingClientRect().top,
      examplesTop: examples.getBoundingClientRect().top,
      headerBottom: header.getBoundingClientRect().bottom,
    };
  });
  expect(positions.nounTop).toBeLessThan(positions.headerBottom);
  expect(positions.examplesTop).toBeGreaterThan(positions.headerBottom);
  await expect(navLink(page, "#pos-noun")).toHaveAttribute("aria-current", "true");
});

test("scroll spy includes Characters below the main column at 1100px", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto(`/dictionary/${cardWordId}`);
  const charactersLink = navLink(page, "#characters");
  await page.evaluate(() => {
    const spacer = document.createElement("div");
    spacer.setAttribute("aria-hidden", "true");
    spacer.style.height = "900px";
    document.body.append(spacer);
    const characters = document.querySelector<HTMLElement>("#characters")!;
    const header = document.querySelector<HTMLElement>("header.sticky")!;
    const top = characters.getBoundingClientRect().top + window.scrollY - header.getBoundingClientRect().height - 1;
    window.scrollTo({ top, behavior: "instant" });
  });
  await expect.poll(async () => charactersLink.getAttribute("aria-current")).toBe("true");
});

test("mobile scroll spy follows Characters after its top passes the nav", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/dictionary/${cardWordId}`);
  const charactersLink = navLink(page, "#characters");
  await charactersLink.waitFor();
  await page.evaluate(async () => {
    document.body.style.paddingBottom = "900px";
    const nav = document.querySelector(".word-detail-nav-sticky")!;
    const characters = document.querySelector<HTMLElement>("#characters")!;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      characters.scrollIntoView({ block: "start", behavior: "instant" });
      await new Promise(requestAnimationFrame);
      if (characters.getBoundingClientRect().top <= nav.getBoundingClientRect().bottom + 1) break;
    }
  });
  await expect.poll(async () => charactersLink.getAttribute("aria-current")).toBe("true");
  const positions = await page.evaluate(() => ({
    charactersTop: document.querySelector("#characters")!.getBoundingClientRect().top,
    navBottom: document.querySelector(".word-detail-nav-sticky")!.getBoundingClientRect().bottom,
    atBottom: window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2,
  }));
  expect(positions.charactersTop).toBeLessThanOrEqual(positions.navBottom + 1);
  expect(positions.atBottom).toBe(false);
});

test("clicking the final section keeps it active when scrolling reaches the page bottom", async ({ page }) => {
  await page.goto(`/dictionary/${cardWordId}`);
  const lastLink = page.locator(`${navSelector(page)} a[href]`).last();
  const href = await lastLink.getAttribute("href");
  expect(href).toBeTruthy();
  await lastLink.click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await page.waitForTimeout(1100);
  await expect(lastLink).toHaveAttribute("aria-current", "true");
});

test("mobile section navigation keeps the last active link inside its scroll area", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(`/dictionary/${cardWordId}`);
  const lastLink = page.locator(".word-detail-nav a[href]").last();
  await lastLink.click();
  await expect(lastLink).toHaveAttribute("aria-current", "true");
  const bounds = await lastLink.evaluate((element) => {
    const link = element.getBoundingClientRect();
    const scrollArea = element.closest(".word-detail-nav")!.getBoundingClientRect();
    return { linkLeft: link.left, linkRight: link.right, navLeft: scrollArea.left, navRight: scrollArea.right, height: link.height };
  });
  expect(bounds.linkLeft).toBeGreaterThanOrEqual(bounds.navLeft - 1);
  expect(bounds.linkRight).toBeLessThanOrEqual(bounds.navRight + 1);
  expect(bounds.height).toBeGreaterThanOrEqual(44);
  await expectNoHorizontalOverflow(page);
  await capture(page, "nav-last-360.png");
});

test("small wheel scrolls activate examples and related sections", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dictionary/${cardWordId}`);
  await navLink(page, "#related").waitFor();
  await page.evaluate(() => { document.body.style.paddingBottom = "900px"; });
  const activeSections = new Set<string>();

  for (let step = 0; step < 100; step += 1) {
    await page.mouse.wheel(0, 40);
    await page.waitForTimeout(25);
    const activeHref = await page.locator(`${navSelector(page)} a[aria-current="true"]`).getAttribute("href");
    if (activeHref) activeSections.add(activeHref);
    const relatedPassed = await page.evaluate(() => {
      const related = document.querySelector("#related")!;
      const header = document.querySelector("header.sticky")!;
      return related.getBoundingClientRect().top <= header.getBoundingClientRect().bottom;
    });
    if (relatedPassed) break;
  }

  expect(activeSections.has("#examples")).toBe(true);
  await expect(navLink(page, "#related")).toHaveAttribute("aria-current", "true");
});

test("word glyphs are unboxed and Gooey navigation has no page overflow at 320px", async ({ page }) => {
  const learning = await db.word.findFirstOrThrow({ where: { simplified: "学习" }, select: { id: true } });
  await page.goto(`/dictionary/${learning.id}`);
  const borderWidths = await page.locator("h1 .speech-glyph").evaluateAll((glyphs) =>
    glyphs.map((glyph) => getComputedStyle(glyph).borderTopWidth),
  );
  expect(borderWidths).toEqual(["0px", "0px"]);

  await page.setViewportSize({ width: 320, height: 568 });
  await expectNoHorizontalOverflow(page);
  await navLink(page, "#characters").click();
  await expect(navLink(page, "#characters")).toHaveAttribute("aria-current", "true");
  await expectNoHorizontalOverflow(page);
  const activeLinkIsVisible = await page.evaluate(() => {
    const scroller = document.querySelector(".word-detail-nav")!.getBoundingClientRect();
    const link = document.querySelector('.word-detail-nav a[aria-current="true"]')!.getBoundingClientRect();
    return link.left >= scroller.left && link.right <= scroller.right;
  });
  expect(activeLinkIsVisible).toBe(true);
});

test("word detail header aligns actions and displays both scripts with its radical tree", async ({ page }) => {
  const learning = await db.word.findFirstOrThrow({ where: { simplified: "学习" }, select: { id: true } });
  for (const viewport of [{ width: 1440, height: 900 }, { width: 360, height: 780 }]) {
    await page.setViewportSize(viewport);
    await page.goto(`/dictionary/${learning.id}`);
    await expandHanziTree(page);
    const heading = page.locator("h1").first();
    await expect(heading).toContainText("学习");
    await expect(page.locator('[data-testid="traditional-word"]')).toHaveText("【學習】");
    await expect(page.getByRole("button", { name: "Phồn thể" })).toHaveCount(0);
    await expect(page.locator('[data-testid="hanviet"]')).toHaveText("[HỌC TẬP]");
    await expect(page.locator(".word-meanings-card")).not.toContainText("Chưa phân loại");
    await expect(page.locator(".word-detail-sections > section").first().getByText("Động từ", { exact: true })).toHaveCount(0);
    await expect(page.locator(".word-detail-sections > section").first()).toContainText("HSK 1");
    await expect(page.locator('.hanzi-tree-node a[href="/dictionary?q=%E5%AD%90"]')).toHaveClass(/ring-2 ring-brand/);
    await expect(page.locator('[data-testid="hanzi-tree-radical"]').first()).toHaveText("Bộ");
    const tops = await page.evaluate(() => ({
      word: document.querySelector("h1")!.getBoundingClientRect().top,
      speak: document.querySelector('h1')!.closest("section")!.querySelector(".speak-button")!.getBoundingClientRect().top,
      save: document.querySelector('h1')!.closest("section")!.querySelector("button[aria-pressed]")!.getBoundingClientRect().top,
    }));
    expect(tops.speak).toBeLessThanOrEqual(tops.word + 2);
    expect(Math.abs(tops.save - tops.speak)).toBeLessThanOrEqual(2);
    if (viewport.width === 360) {
      const glyphTops = await page.locator("h1 .speech-glyph").evaluateAll((glyphs) =>
        glyphs.map((glyph) => glyph.getBoundingClientRect().top),
      );
      expect(glyphTops).toEqual([glyphTops[0], glyphTops[0]]);
    }
  }
});

test("Hanzi tree starts collapsed and toggles with click and Enter", async ({ page }) => {
  const learning = await db.word.findFirstOrThrow({ where: { simplified: "学习" }, select: { id: true } });
  await page.goto(`/dictionary/${learning.id}`);

  const toggle = page.getByTestId("hanzi-tree-toggle");
  const panel = page.locator("#hanzi-tree-panel");
  const tree = page.locator('#hanzi-tree-panel .hanzi-tree-node[data-char="学习"]');
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(panel).toHaveCSS("opacity", "0");
  await expect.poll(() => panel.evaluate((element) => (element as HTMLElement).inert)).toBe(true);
  await expect(page.getByTestId("hanzi-tree-radicals")).toContainText("Bộ");

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(tree).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(panel).toHaveCSS("opacity", "0");
  await expect.poll(() => panel.evaluate((element) => (element as HTMLElement).inert)).toBe(true);

  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(tree).toBeVisible();
});

test("long headwords wrap without overlapping header actions at narrow widths and doubled text size", async ({ page }) => {
  const words = await Promise.all([
    db.word.findFirstOrThrow({ where: { simplified: "一分耕耘，一分收获" }, select: { id: true } }),
    db.word.findFirstOrThrow({ where: { simplified: "中华人民共和国" }, select: { id: true } }),
  ]);
  for (const word of words) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/dictionary/${word.id}`);
    for (const doubled of [false, true]) {
      if (doubled) await page.addStyleTag({ content: "html { font-size: 200%; }" });
      await expectNoHorizontalOverflow(page);
      const boxes = await page.locator("#vocabulary").evaluate((card) => {
        const title = card.querySelector("h1")!.getBoundingClientRect();
        const reading = card.querySelector('[data-testid="pinyin"]')!.getBoundingClientRect();
        const bounds = card.getBoundingClientRect();
        const buttons = Array.from(card.querySelectorAll("[data-headword-actions] button"), (button) => button.getBoundingClientRect());
        return { title, reading, bounds, buttons };
      });
      expect(boxes.buttons).toHaveLength(4);
      for (const [index, button] of boxes.buttons.entries()) {
        expect(button.width).toBeGreaterThanOrEqual(24);
        expect(button.height).toBeGreaterThanOrEqual(24);
        expect(button.right).toBeLessThan(boxes.bounds.right);
        expect(button.bottom).toBeLessThanOrEqual(boxes.reading.top);
        if (index > 0) expect(boxes.buttons[index - 1]!.right).toBeLessThan(button.left);
        if (doubled) expect(button.bottom).toBeLessThanOrEqual(boxes.title.top);
        else expect(boxes.title.right).toBeLessThan(button.left);
      }
    }
  }
});

test("section collapse toggles keep their triangles visible at mobile and desktop widths", async ({ page }) => {
  const learning = await db.word.findFirstOrThrow({ where: { simplified: "学习" }, select: { id: true } });
  for (const viewport of [{ width: 360, height: 780 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    await page.goto(`/dictionary/${learning.id}`);
    const widths = await page.locator('button[aria-controls$="-content"][aria-expanded]').evaluateAll((buttons) =>
      buttons.map((button) => button.querySelector("svg")?.getBoundingClientRect().width ?? 0),
    );
    expect(widths.length).toBeGreaterThan(0);
    expect(widths.every((width) => width >= 12)).toBe(true);
    const contributionToggle = page.locator('#contributions button[aria-controls="contributions-content"]');
    await expect(contributionToggle).toBeVisible();
    await expect(page.locator("#contributions-label")).toHaveText("Đóng góp cộng đồng");
    await expect(page.locator("#contributions-count")).toHaveText(/^\d+$/);
    await contributionToggle.scrollIntoViewIfNeeded();
    await contributionToggle.click();
    await expect(contributionToggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#contributions-content")).toBeHidden();
    await contributionToggle.click();
    await expect(contributionToggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#contributions-content")).toBeVisible();
    await capture(page, `section-toggles-${viewport.width}.png`);
  }
});

test("decomposition trees connect all components of a three-part character", async ({ page }) => {
  const thanks = await db.word.findFirstOrThrow({ where: { simplified: "谢谢" }, select: { id: true } });
  await page.goto(`/dictionary/${thanks.id}`);
  await expandHanziTree(page);
  const xie = page.locator('.hanzi-tree-node[data-char="谢谢"] .hanzi-tree-node[data-char="谢"]').first();
  const children = xie.locator(":scope > .hanzi-tree-children > .hanzi-tree-child");
  await expect(children).toHaveCount(2);
  await expect(children.nth(1).locator(".hanzi-tree-node > .hanzi-tree-children > .hanzi-tree-child")).toHaveCount(2);
});

test("Ext-B components render with the local subset font", async ({ page }) => {
  const [jing, ze] = await Promise.all([
    db.word.findFirstOrThrow({ where: { simplified: "经" }, select: { id: true } }),
    db.word.findFirstOrThrow({ where: { simplified: "泽" }, select: { id: true } }),
  ]);
  for (const [wordId, character] of [[jing.id, "𢀖"], [ze.id, "𠬤"]] as const) {
    await page.goto(`/dictionary/${wordId}`);
    await expandHanziTree(page);
    const glyph = page.locator(`.hanzi-tree-node[data-char="${character}"] > .hanzi-tree-value > .hanzi-tree-glyph`);
    await expect(glyph).toBeVisible();
    await expect(glyph).not.toHaveAttribute("href");
    const font = await page.evaluate(async (char) => {
      const loaded = await document.fonts.load('28px "Chinish Han Ext"', char);
      return {
        available: document.fonts.check('28px "Chinish Han Ext"', char),
        loadedFaces: loaded.length,
      };
    }, character);
    expect(font.available).toBe(true);
    expect(font.loadedFaces).toBeGreaterThan(0);
    expect(await glyph.evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThan(10);
  }
});

test("the Ext-B font is not requested for ordinary Hanzi pages", async ({ page }) => {
  const learning = await db.word.findFirstOrThrow({ where: { simplified: "学习" }, select: { id: true } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/dictionary/${learning.id}`);
  const report = await page.evaluate(async () => {
    await document.fonts.ready;
    const resources = performance.getEntriesByType("resource")
      .filter((entry): entry is PerformanceResourceTiming => entry instanceof PerformanceResourceTiming)
      .filter((entry) => /\.woff2?(?:$|[?#])/i.test(entry.name))
      .map((entry) => ({
        url: entry.name,
        encodedBodySize: entry.encodedBodySize,
        transferSize: entry.transferSize,
      }));
    const fontFace = Array.from(document.styleSheets)
      .flatMap((sheet) => {
        try { return Array.from(sheet.cssRules); } catch { return []; }
      })
      .find((rule): rule is CSSFontFaceRule =>
        rule instanceof CSSFontFaceRule
        && rule.style.fontFamily.replace(/["']/g, "") === "Chinish Han Ext",
      );
    const fontUrl = fontFace?.style.getPropertyValue("src").match(/url\(["']?([^"')]+)["']?\)/)?.[1];
    const absoluteFontUrl = fontUrl ? new URL(fontUrl, document.baseURI).href : null;
    return {
      resources,
      extFontRequested: absoluteFontUrl !== null && resources.some((resource) => resource.url === absoluteFontUrl),
    };
  });
  expect(report.resources.length).toBeGreaterThan(0);
  expect(report.extFontRequested).toBe(false);
  console.log(`Font network resources on 学习: ${JSON.stringify(report.resources)}`);
});

test("compounds and related cards show Hán-Việt, and collapsed content reopens from navigation", async ({ page }) => {
  const [learning, compound] = await Promise.all([
    db.word.findFirstOrThrow({ where: { simplified: "学习" }, select: { id: true } }),
    db.word.findFirstOrThrow({ where: { simplified: "学习强国" }, select: { id: true } }),
  ]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dictionary/${learning.id}`);
  const compounds = page.locator("#compounds");
  await expect(compounds).toBeVisible();
  await expect(compounds.locator(`a[href^="/dictionary/${encodeURIComponent("学习强国")}"]`)).toContainText("学习强国");
  await expect(compounds.locator(`a[href^="/dictionary/${encodeURIComponent("学习强国")}"] .hanzi .text-ink`)).toHaveText("学习");
  await expect(page.locator("#related [data-testid='word-card-hanviet']").first()).not.toBeEmpty();
  for (const section of [compounds, page.locator("#related")]) {
    const card = section.locator("ul > li").first();
    await expect(card.getByRole("button", { name: "Nghe", exact: true })).toBeVisible();
    await expect(card.locator("a button")).toHaveCount(0);
  }

  const toggle = compounds.locator('button[aria-controls="compounds-content"]');
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(compounds.locator("#compounds-content")).toBeHidden();
  await page.getByRole("navigation", { name: "Chuyển tới mục" }).getByRole("link", { name: "Từ ghép", exact: true }).click();
  await expect(compounds.getByRole("button", { name: "Thu gọn phần" })).toHaveAttribute("aria-expanded", "true");
  await expect(compounds.locator("#compounds-content")).toBeVisible();

  await page.setViewportSize({ width: 320, height: 568 });
  // Polled: same post-resize reflow race as expectNoHorizontalOverflow (see above).
  await expect.poll(async () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator("#related").scrollIntoViewIfNeeded();
  await capture(page, "word-detail-lower-1440x900.png");
  await page.setViewportSize({ width: 360, height: 780 });
  await page.locator("#related").scrollIntoViewIfNeeded();
  await capture(page, "word-detail-lower-360x780.png");
});

test("word card and character speakers and inline radical links have 44px touch targets", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/dictionary/${encodeURIComponent("学习")}`);

  const groups = [
    page.locator("#compounds, #related").getByRole("button", { name: "Nghe", exact: true }),
    page.locator("#characters").getByRole("button", { name: "Nghe", exact: true }),
    page.getByTestId("hanzi-tree-radicals").getByRole("link"),
  ];
  for (const group of groups) {
    await expect(group.first()).toBeVisible();
    for (const target of await group.all()) {
      const box = await target.boundingBox();
      expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44);
    }
  }
  await expectNoHorizontalOverflow(page);
});

test("clicking a section link flashes its target card", async ({ page }) => {
  const learning = await db.word.findFirstOrThrow({ where: { simplified: "学习" }, select: { id: true } });
  await page.goto(`/dictionary/${learning.id}`);
  const examples = page.locator("#examples");
  await page.getByRole("link", { name: "Ví dụ", exact: true }).click();
  await expect(examples).not.toHaveAttribute("data-flash", "true");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.getByRole("link", { name: "Ví dụ", exact: true }).click();
  await expect(examples).toHaveAttribute("data-flash", "true");
});

test("search input remains clickable beneath the Gooey navigation padding", async ({ page }) => {
  const learning = await db.word.findFirstOrThrow({ where: { simplified: "学习" }, select: { id: true } });
  await page.goto(`/dictionary/${learning.id}`);
  const search = page.locator('input[type="search"]').first();

  for (const { width, height } of [{ width: 1440, height: 900 }, { width: 320, height: 568 }]) {
    await page.setViewportSize({ width, height });
    await search.click();
    await expect(search).toBeFocused();
    expect(await search.evaluate((input) => document.activeElement === input)).toBe(true);
  }
});

test("atomic character trees show a localized label and no children", async ({ page }) => {
  const year = await db.word.findFirstOrThrow({ where: { simplified: "年" }, select: { id: true } });
  await page.goto(`/dictionary/${year.id}`);
  await expandHanziTree(page);
  const tree = page.locator('.hanzi-tree-node[data-char="年"]').first();
  await expect(tree.getByTestId("hanzi-tree-atomic")).toHaveText("chữ đơn");
  await expect(tree.locator(".hanzi-tree-children")).toHaveCount(0);
});

test("multi-character word trees share one root and keep atomic characters as leaves", async ({ page }) => {
  const study = await db.word.findFirstOrThrow({ where: { simplified: "学习" }, select: { id: true } });
  await page.goto(`/dictionary/${study.id}`);
  await expandHanziTree(page);
  const root = page.locator('.hanzi-tree-node[data-char="学习"]').first();
  const characterBranches = root.locator(":scope > .hanzi-tree-children > .hanzi-tree-child");
  await expect(characterBranches).toHaveCount(2);

  const xue = root.locator('.hanzi-tree-node[data-char="学"]').first();
  const xi = root.locator('.hanzi-tree-node[data-char="习"]').first();
  await expect(root.getByTestId("hanzi-tree-atomic")).toHaveCount(1);
  await expect(xue.locator(":scope > .hanzi-tree-value > .hanzi-tree-reading")).toHaveText("HỌC");
  await expect(xue.locator(":scope > .hanzi-tree-children")).toBeVisible();
  await expect(xue.locator('.hanzi-tree-node[data-char="⺍"]').getByTestId("hanzi-tree-atomic")).toHaveCount(0);
  await expect(xue.locator('.hanzi-tree-node[data-char="冖"]').getByTestId("hanzi-tree-atomic")).toHaveCount(0);
  await expect(xi.locator(":scope > .hanzi-tree-value > .hanzi-tree-reading")).toHaveText("TẬP");
  await expect(xi.getByTestId("hanzi-tree-atomic")).toHaveText("chữ đơn");
  await expect(xi.locator(":scope > .hanzi-tree-children")).toHaveCount(0);
});

test("four-character word decomposition scrolls inside the tree at 360px", async ({ page }) => {
  const word = await db.word.findFirstOrThrow({ where: { simplified: "高速公路" }, select: { id: true } });
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(`/dictionary/${word.id}`);
  await expandHanziTree(page);
  await expectNoHorizontalOverflow(page);
  const scroller = page.getByTestId("hanzi-tree-scroller");
  await expect(scroller).toHaveCSS("overflow-x", "auto");
  await expect(scroller.locator(":scope > .hanzi-tree-node > .hanzi-tree-children > .hanzi-tree-child")).toHaveCount(4);
  const dimensions = await scroller.evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth,
  }));
  expect(dimensions.scrollWidth).toBeGreaterThan(dimensions.clientWidth);
  await expect.poll(() => scroller.evaluate((element) => {
    const root = element.querySelector(":scope > .hanzi-tree-node > .hanzi-tree-value");
    if (!root) return Number.POSITIVE_INFINITY;
    const rootRect = root.getBoundingClientRect();
    const scrollerRect = element.getBoundingClientRect();
    return Math.abs(rootRect.left + rootRect.width / 2 - (scrollerRect.left + element.clientWidth / 2));
  })).toBeLessThanOrEqual(2);
});

test("detail card states: all-attached examples, empty meanings, null POS last, usage then related", async ({ page }) => {
  // All examples sense-attached: the POS card shows the example, and no separate examples card exists.
  await page.goto(`/dictionary/${attachedOnlyId}`);
  await expect(page.locator("#pos-noun")).toBeVisible();
  await expect(page.locator("#meanings-extra")).toBeVisible();
  await expect(navLink(page, "#meanings-extra")).toHaveText("Nghĩa");
  await expect(page.locator("#meanings-extra h2")).toContainText("Nghĩa");
  await expect(page.locator("#examples")).toHaveCount(0);
  await expect(page.locator("#pos-noun [data-testid='example-word-highlight']")).toHaveCount(1);
  await expect(page.locator("#pos-noun [data-testid='example-word-highlight']").first()).toHaveText("测癸");
  // Examples are never gated behind a toggle or lock.
  await expect(page.locator("[data-example-toggle], [data-example-more]")).toHaveCount(0);
  await expect(page.locator("#pos-noun [data-meaning-children]")).toBeVisible();
  // Grammar structure bar sits directly under the meaning line.
  const structure = page.locator("#pos-noun [data-grammar-structure]");
  await expect(structure).toBeVisible();
  await expect(structure).toContainText("测癸 + 的 + Danh từ（结果）");
  const glossBox = await page.locator("#pos-noun [data-meaning-gloss]").first().boundingBox();
  const structureBox = await structure.boundingBox();
  expect(structureBox!.y).toBeGreaterThan(glossBox!.y);
  await expect(page.locator("#pos-noun")).not.toContainText("Chưa có nội dung mở rộng");
  // Null-POS senses stay in an untitled card.
  await expect(page.locator("#pos-noun h2")).toContainText("Danh từ");
  await expect(page.locator("#meanings-extra")).not.toContainText("Chưa phân loại");

  // No senses and no legacy meanings: no meanings card and no note at all.
  await page.goto(`/dictionary/${bareId}`);
  await expect(page.locator("#meanings")).toHaveCount(0);
  await expect(page.getByText("Chưa có nghĩa.", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Chưa có ví dụ", { exact: true })).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator('.word-detail-nav-sidebar a[href="#meanings"]')).toHaveCount(0);
  await expect(page.locator('.word-detail-nav-sidebar a[href="#examples"]')).toHaveCount(0);
  await expect(page.locator('.word-detail-nav-sidebar a[href="#vocabulary"]').first()).toHaveText("Từ vựng");
  await expect(page.locator(`${navSelector(page)} a[href^="#pos-"]`)).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.word-detail-nav a[href="#meanings"]')).toHaveCount(0);
  await expect(page.locator('.word-detail-nav a[href="#vocabulary"]').first()).toHaveText("Từ vựng");

  // Legacy usage notes are not structures: no usage card at page bottom.
  await page.goto(`/dictionary/${usageId}`);
  await expect(page.locator("section#usage")).toHaveCount(0);
  await expect(page.locator("#related")).toBeVisible();
});

test("capture requested word-detail layouts", async ({ page }) => {
  test.skip(!screenshotDir);
  const learning = await db.word.findFirstOrThrow({ where: { simplified: "学习" }, select: { id: true } });
  const jing = await db.word.findFirstOrThrow({ where: { simplified: "经" }, select: { id: true } });
  const ze = await db.word.findFirstOrThrow({ where: { simplified: "泽" }, select: { id: true } });
  const idiom = await db.word.findFirstOrThrow({ where: { simplified: "一分耕耘，一分收获" }, select: { id: true } });
  const longWord = await db.word.findFirstOrThrow({ where: { simplified: "中华人民共和国" }, select: { id: true } });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dictionary/${learning.id}`);
  await expect(page.locator("#pos-verb h2")).toContainText("Động từ");
  await page.evaluate(async () => { await document.fonts.ready; });
  await page.screenshot({ path: `${screenshotDir}/learning-1440x900.png` });

  await page.goto(`/dictionary/${multiPosWordId}`);
  await expect(page.locator(".word-detail-nav-sidebar")).toBeVisible();
  await expect(page.locator(".word-detail-nav")).toBeHidden();
  await expect(page.locator("#pos-noun h2")).toContainText("Danh từ");
  await expect(page.locator("#pos-verb h2")).toContainText("Động từ");
  await page.evaluate(async () => { await document.fonts.ready; });
  await page.screenshot({ path: `${screenshotDir}/development-1440x900.png` });
  const developmentPosLinks = page.locator('.word-detail-nav-sidebar a[href^="#pos-"]');
  await developmentPosLinks.nth(1).click();
  await expect(developmentPosLinks.nth(1)).toHaveAttribute("aria-current", "true");
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${screenshotDir}/development-second-pos-1440x900.png` });

  await page.goto(`/dictionary/${nullPosMultiWordId}`);
  const nullPosLinks = page.locator('.word-detail-nav-sidebar a[href^="#pos-"]');
  await nullPosLinks.nth(1).click();
  await expect(nullPosLinks.nth(0)).toHaveAttribute("aria-current", "true");
  await expect(nullPosLinks.nth(1)).toHaveAttribute("aria-current", "true");
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${screenshotDir}/null-pos-multi-1440x900.png` });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dictionary/${learning.id}`);
  await expect(page.locator(".word-detail-nav-sidebar a[href]").first()).toHaveAttribute("href", "#vocabulary");
  await expect(page.locator(".word-detail-nav-sidebar a[href]").first()).toHaveText("Từ vựng");
  await page.evaluate(async () => { await document.fonts.ready; });
  await page.screenshot({ path: `${screenshotDir}/learning-1440x900-collapsed.png` });
  await expandHanziTree(page);
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${screenshotDir}/learning-1440x900-expanded.png` });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/dictionary/${learning.id}`);
  await expect(page.locator(".word-detail-nav a[href]").first()).toHaveAttribute("href", "#vocabulary");
  await expect(page.locator(".word-detail-nav a[href]").first()).toHaveText("Từ vựng");
  await page.evaluate(async () => { await document.fonts.ready; });
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: `${screenshotDir}/learning-390x844.png` });
  await page.screenshot({ path: `${screenshotDir}/learning-390x844-collapsed.png` });
  await expandHanziTree(page);
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${screenshotDir}/learning-390x844-expanded.png` });

  for (const viewport of [
    { width: 1280, height: 800, name: "learning-1280x800.png" },
    { width: 1024, height: 768, name: "learning-1024x768.png" },
    { width: 320, height: 568, name: "learning-320x568.png" },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto(`/dictionary/${learning.id}`);
    await page.evaluate(async () => { await document.fonts.ready; });
    if (viewport.width >= 1024) {
      await expect(page.locator(".word-detail-nav-sidebar")).toBeVisible();
      await expect(page.locator(".word-detail-nav")).toBeHidden();
    } else {
      await expect(page.locator(".word-detail-nav")).toBeVisible();
      await expect(page.locator(".word-detail-nav-sidebar")).toBeHidden();
    }
    await page.screenshot({ path: `${screenshotDir}/${viewport.name}` });
  }

  const fourCharacterWord = await db.word.findFirstOrThrow({ where: { simplified: "高速公路" }, select: { id: true } });
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(`/dictionary/${fourCharacterWord.id}`);
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: `${screenshotDir}/four-character-360x780.png` });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dictionary/${jing.id}`);
  await expandHanziTree(page);
  await expect(page.locator('.hanzi-tree-node[data-char="𢀖"] > .hanzi-tree-value > .hanzi-tree-glyph')).toBeVisible();
  await page.evaluate(async () => { await document.fonts.ready; });
  await page.screenshot({ path: `${screenshotDir}/jing-extb-1440x900.png` });

  await page.goto(`/dictionary/${ze.id}`);
  await expandHanziTree(page);
  await expect(page.locator('.hanzi-tree-node[data-char="𠬤"] > .hanzi-tree-value > .hanzi-tree-glyph')).toBeVisible();
  await page.evaluate(async () => { await document.fonts.ready; });
  await page.screenshot({ path: `${screenshotDir}/ze-extb-1440x900.png` });

  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(`/dictionary/${idiom.id}`);
  await expandHanziTree(page);
  await expectNoHorizontalOverflow(page);
  const idiomScroller = page.getByTestId("hanzi-tree-scroller");
  await expect(idiomScroller.locator('.hanzi-tree-node[data-char="，"]')).toHaveCount(0);
  await expect.poll(() => idiomScroller.evaluate((element) => {
    const root = element.querySelector(":scope > .hanzi-tree-node > .hanzi-tree-value");
    if (!root) return Number.POSITIVE_INFINITY;
    const rootRect = root.getBoundingClientRect();
    const scrollerRect = element.getBoundingClientRect();
    return Math.abs(rootRect.left + rootRect.width / 2 - (scrollerRect.left + element.clientWidth / 2));
  })).toBeLessThanOrEqual(2);
  await page.screenshot({ path: `${screenshotDir}/idiom-360x780.png` });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/dictionary/${longWord.id}`);
  await expandHanziTree(page);
  await expectNoHorizontalOverflow(page);
  await expect.poll(() => page.getByTestId("hanzi-tree-scroller").evaluate((element) => {
    const root = element.querySelector(":scope > .hanzi-tree-node > .hanzi-tree-value");
    if (!root) return Number.POSITIVE_INFINITY;
    const rootRect = root.getBoundingClientRect();
    const scrollerRect = element.getBoundingClientRect();
    return Math.abs(rootRect.left + rootRect.width / 2 - (scrollerRect.left + element.clientWidth / 2));
  })).toBeLessThanOrEqual(2);
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${screenshotDir}/zhonghua-renmin-gongheguo-390x844-expanded.png` });
});

test("copy button copies the word", async ({ browser }) => {
  const ctx = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const page = await ctx.newPage();
  await page.goto(`/dictionary/${cardWordId}`);
  await page.getByRole("button", { name: "Sao chép" }).click();
  await expect(page.locator("#vocabulary").getByText("Đã sao chép", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("测戊");
  await ctx.close();
});

test("shows alternate readings of the same spelling", async ({ page }) => {
  const hao = await db.word.findMany({ where: { simplified: "好" }, orderBy: { pinyinNumbered: "asc" } });
  expect(hao).toHaveLength(2);
  const hao3 = hao.find((w) => w.pinyinNumbered === "hao3")!;
  const hao4 = hao.find((w) => w.pinyinNumbered === "hao4")!;
  await page.goto(`/dictionary/${hao3.id}`);
  const altLink = page.locator(`#alternates a[href="/dictionary/${encodeURIComponent("好")}?p=hao4&t=${encodeURIComponent("好")}"]`);
  await expect(altLink).toBeVisible();
  await altLink.click();
  await expect(page).toHaveURL(new RegExp(`/dictionary/${encodeURIComponent("好")}\\?p=hao4`));
  // Form submission takes the same exact-match flow and still shows the link back.
  await page.goto(`/dictionary?q=${encodeURIComponent("好")}`);
  await expect(page).toHaveURL(new RegExp(`/dictionary/${encodeURIComponent("好")}$`));
  await expect(page.locator(`#alternates a[href="/dictionary/${encodeURIComponent("好")}?p=hao4&t=${encodeURIComponent("好")}"]`)).toBeVisible();
  // Same reading, distinct words stay reachable: 後 'after' lists 后
  // 'empress' under same-spelling, not under other readings.
  const hou = await db.word.findMany({ where: { simplified: "后" }, orderBy: { pinyinNumbered: "asc" } });
  const houAfter = hou.find((w) => w.traditional === "後")!;
  const houEmpress = hou.find((w) => w.traditional === "后" && w.pinyinMarks === "hòu")!;
  await page.goto(`/dictionary/${houAfter.id}`);
  await expect(page.locator(`#same-spelling a[href="/dictionary/${encodeURIComponent("后")}?p=hou4&t=${encodeURIComponent("后")}"]`)).toBeVisible();
  await expect(page.locator("#alternates")).toHaveCount(0);
  // Variant written forms are distinguishable: 碗 lists 㼝, 椀 and 盌 with
  // their traditional form visible, each linking to its own entry.
  const wan = await db.word.findMany({ where: { simplified: "碗" }, orderBy: { pinyinNumbered: "asc" } });
  const wanBowl = wan.find((w) => w.traditional === "碗")!;
  await page.goto(`/dictionary/${wanBowl.id}`);
  for (const traditional of ["㼝", "椀", "盌"]) {
    const variant = wan.find((w) => w.traditional === traditional)!;
    const link = page.locator(`#same-spelling a[href*="t=${encodeURIComponent(traditional)}"]`);
    await expect(link).toContainText(traditional);
    await expect(link).toBeVisible();
  }
  const wanVariant = wan.find((w) => w.traditional === "椀")!;
  await page.locator(`#same-spelling a[href*="t=${encodeURIComponent("椀")}"]`).click();
  await expect(page).toHaveURL(new RegExp(`t=${encodeURIComponent("椀")}`));
});
