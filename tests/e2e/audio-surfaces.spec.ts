import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import type { ExerciseKey } from "../../src/server/types";

const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

const stamp = Date.now().toString(36);
let audioWordId = "";
const createdEmails: string[] = [];

test.beforeAll(async () => {
  const mk = (suffix: string, simplified: string, pinyinNumbered: string, pinyinMarks: string) =>
    db.word.create({
      data: {
        id: `audio-${stamp}-${suffix}`, simplified, traditional: simplified,
        pinyinNumbered, pinyinMarks, pinyinPlain: pinyinNumbered.replace(/[0-9 ]/g, ""),
        pos: [], meaningEn: [], meaningVi: [], glossEn: [], glossVi: [],
        searchEn: "", searchVi: "", source: "test",
      },
    });
  const main = await mk("main", "测己", "ce4 ji3", "cè jǐ");
  const syn = await mk("syn", "测庚", "ce4 geng1", "cè gēng");
  await db.example.create({
    data: {
      id: `audio-${stamp}-ex`, wordId: main.id, senseId: null, textZh: "这是一个测己。",
      pinyin: "zhè shì yí gè cè jǐ。", translationVi: "Đây là một bài kiểm tra.",
      translationEn: "This is a test.", source: "test", sourceRef: null,
    },
  });
  await db.wordRelation.create({ data: { wordId: main.id, relatedWordId: syn.id, kind: "SYNONYM", source: "test", sourceRef: "syn-1" } });
  audioWordId = main.id;
});
test.afterAll(async () => {
  await db.word.deleteMany({ where: { id: { startsWith: `audio-${stamp}-` } } });
  if (createdEmails.length) await db.user.deleteMany({ where: { email: { in: createdEmails } } });
});

async function stubSpeech(page: Page, voices: { lang: string; name: string }[] = [{ lang: "zh-CN", name: "Mandarin test voice" }]) {
  await page.addInitScript((vs) => {
    const played: { text: string; rate: number }[] = [];
    const utterances: {
      text: string; rate: number;
      onstart: (() => void) | null;
      onboundary: ((event: { charIndex: number; charLength: number }) => void) | null;
      onend: (() => void) | null;
      onerror: (() => void) | null;
    }[] = [];
    Object.assign(window, { __played: played, __utterances: utterances });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: class {
        text: string;
        rate = 1;
        onstart: (() => void) | null = null;
        onboundary: ((event: { charIndex: number; charLength: number }) => void) | null = null;
        onend: (() => void) | null = null;
        onerror: (() => void) | null = null;
        constructor(text: string) { this.text = text; }
      },
    });
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        getVoices: () => vs,
        speak: (u: (typeof utterances)[number]) => {
          played.push({ text: u.text, rate: u.rate });
          utterances.push(u);
          u.onstart?.();
        },
        cancel: () => undefined, addEventListener: () => undefined, removeEventListener: () => undefined,
      },
    });
  }, voices);
}

const played = (page: Page) =>
  page.evaluate(() => (window as unknown as { __played: { text: string; rate: number }[] }).__played);

async function signup(page: Page, prefix: string) {
  const email = `audio-${prefix}-${Date.now()}@example.com`;
  createdEmails.push(email);
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu").fill("password123");
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await page.waitForURL(/\/learn/);
  return db.user.findUniqueOrThrow({ where: { email } });
}

test("dictionary title, example, and relation use one-click normal playback", async ({ page }) => {
  await stubSpeech(page);
  await page.goto(`/dictionary/${audioWordId}`);
  await expect(page.getByRole("button", { name: "Nghe chậm 0.5x", exact: true })).toHaveCount(0);
  const header = page.locator("section", { has: page.getByRole("heading", { level: 1 }) });
  await header.getByRole("button", { name: "Nghe" }).click();
  expect((await played(page)).at(-1)?.rate).toBe(1);
  await page.evaluate(() => {
    const u = (window as unknown as { __utterances: { onboundary: ((e: { charIndex: number; charLength: number }) => void) | null }[] }).__utterances.at(-1)!;
    u.onboundary?.({ charIndex: 0, charLength: 1 });
  });
  await expect(header.locator("h1 .speech-glyph[data-active='true']")).toHaveCount(1);
  await page.locator("#examples").getByRole("button", { name: "Nghe" }).click();
  expect((await played(page)).at(-1)?.rate).toBe(1);
  const exampleHan = page.locator("#examples .hanzi").first();
  await page.evaluate(() => {
    const u = (window as unknown as { __utterances: { onboundary: ((e: { charIndex: number; charLength: number }) => void) | null }[] }).__utterances.at(-1)!;
    u.onboundary?.({ charIndex: 4, charLength: 1 });
  });
  await expect(exampleHan.locator("[data-testid='example-word-highlight'] .speech-glyph[data-active='true']")).toHaveCount(1);
  await page.evaluate(() => {
    const u = (window as unknown as { __utterances: { onboundary: ((e: { charIndex: number; charLength: number }) => void) | null }[] }).__utterances.at(-1)!;
    u.onboundary?.({ charIndex: 2, charLength: 1 });
  });
  await expect(exampleHan.locator("> span .speech-glyph[data-active='true']")).toHaveCount(1);
  const synonymCard = page.locator("#synonyms .word-card-snap-item").first();
  await expect(synonymCard.locator("a button")).toHaveCount(0);
  await expect(synonymCard.getByRole("button", { name: "Nghe", exact: true })).toBeVisible();
  await synonymCard.getByRole("button", { name: "Nghe", exact: true }).click();
  await expect(page).toHaveURL(`/dictionary/${audioWordId}`);
  expect((await played(page)).at(-1)?.rate).toBe(1);
  await page.evaluate(() => {
    const u = (window as unknown as { __utterances: { onboundary: ((e: { charIndex: number; charLength: number }) => void) | null }[] }).__utterances.at(-1)!;
    u.onboundary?.({ charIndex: 0, charLength: 1 });
  });
  await expect(page.locator("#synonyms a .speech-glyph[data-active='true']")).toHaveCount(1);
});

test("missing Mandarin voice shows the no-voice status and plays nothing", async ({ page }) => {
  await stubSpeech(page, []);
  await page.goto(`/dictionary/${audioWordId}`);
  const header = page.locator("section", { has: page.getByRole("heading", { level: 1 }) });
  await header.getByRole("button", { name: "Nghe" }).click();
  const warning = "Trình duyệt này không có giọng đọc tiếng Trung.";
  await expect(header.getByRole("status")).toContainText(warning);
  expect(await played(page)).toHaveLength(0);

  const card = page.locator("#synonyms .word-card-snap-item").first();
  const button = card.getByRole("button", { name: "Nghe", exact: true });
  await button.click();
  await expect(button).toHaveAttribute("title", warning);
  await expect(button).toHaveAttribute("aria-disabled", "true");
  const status = card.getByRole("status");
  await expect(status).toContainText(warning);
  await expect(status).toHaveClass(/sr-only/);
  const visibleWarning = card.getByTestId("word-card-no-voice");
  await expect(visibleWarning).toBeVisible();
  const overlapsHanzi = await card.evaluate((element) => {
    const message = element.querySelector<HTMLElement>("[data-testid='word-card-no-voice']");
    const hanzi = element.querySelector<HTMLElement>(".hanzi");
    if (!message || !hanzi) return null;
    const messageBox = message.getBoundingClientRect();
    const hanziBox = hanzi.getBoundingClientRect();
    return messageBox.left < hanziBox.right && messageBox.right > hanziBox.left
      && messageBox.top < hanziBox.bottom && messageBox.bottom > hanziBox.top;
  });
  expect(overlapsHanzi).toBe(false);

  const link = card.locator("a");
  const targetUrl = new URL((await link.getAttribute("href"))!, page.url()).href;
  await link.scrollIntoViewIfNeeded();
  const center = await link.locator(".hanzi").evaluate((hanzi) => {
    const rect = hanzi.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    const anchor = hanzi.closest("a");
    return { x, y, hitsLink: Boolean(hit && anchor?.contains(hit)) };
  });
  expect(center.hitsLink).toBe(true);
  await page.mouse.click(center.x, center.y);
  await expect(page).toHaveURL(targetUrl);
});

test("example no-voice status sits below the sentence on mobile", async ({ page }) => {
  await stubSpeech(page, []);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/dictionary/${audioWordId}`);

  const example = page.locator("#examples .example-block").first();
  const sentence = example.locator(".example-sentence");
  await example.getByRole("button", { name: "Nghe", exact: true }).click();
  const warning = example.getByRole("status");
  await expect(warning).toContainText("Trình duyệt này không có giọng đọc tiếng Trung.");

  const layout = await example.evaluate((block) => {
    const sentenceBox = block.querySelector(".example-sentence")!.getBoundingClientRect();
    const warningBox = block.querySelector<HTMLElement>("[role='status']")!.getBoundingClientRect();
    const blockBox = block.getBoundingClientRect();
    return {
      belowSentence: warningBox.top >= sentenceBox.bottom,
      alignedWithSentence: Math.abs(warningBox.left - sentenceBox.left) <= 1,
      withinExample: warningBox.right <= blockBox.right + 1,
    };
  });
  expect(layout).toEqual({ belowSentence: true, alignedWithSentence: true, withinExample: true });
  await expect(sentence).toBeVisible();
});

test("mini-card no-voice message clears when playback succeeds", async ({ page }) => {
  await stubSpeech(page, []);
  await page.goto(`/dictionary/${audioWordId}`);
  const card = page.locator("#synonyms .word-card-snap-item").first();
  const button = card.getByRole("button", { name: "Nghe", exact: true });
  await button.click();
  const warning = card.getByTestId("word-card-no-voice");
  await expect(warning).toBeVisible();

  await page.evaluate(() => {
    const synthesis = window.speechSynthesis as unknown as { getVoices: () => { lang: string; name: string }[] };
    synthesis.getVoices = () => [{ lang: "zh-CN", name: "Mandarin test voice" }];
  });
  const buttonBox = await button.boundingBox();
  expect(buttonBox).not.toBeNull();
  await page.mouse.click(buttonBox!.x + buttonBox!.width / 2, buttonBox!.y + buttonBox!.height / 2);
  await expect(warning).toHaveCount(0);
  await expect(button).not.toHaveAttribute("aria-disabled", "true");
});

test("sentence source uses direct normal playback only", async ({ page }) => {
  await stubSpeech(page);
  await page.goto(`/dictionary?q=${encodeURIComponent("你好𠀀")}`);
  const source = page.locator("section", { has: page.getByRole("heading", { name: "Câu gốc" }) });
  await source.getByRole("button", { name: "Nghe" }).click();
  expect((await played(page)).at(-1)?.rate).toBe(1);
  await expect(page.getByRole("button", { name: "Nghe chậm 0.5x" })).toHaveCount(0);
  await page.evaluate(() => {
    const u = (window as unknown as { __utterances: { onboundary: ((e: { charIndex: number; charLength: number }) => void) | null }[] }).__utterances.at(-1)!;
    u.onboundary?.({ charIndex: 0, charLength: 2 });
  });
  await expect(source.locator(".speech-glyph[data-active='true']")).toHaveCount(2);
});

test("lesson intro and listening replay expose direct normal and slow actions without revealing audio text", async ({ page }) => {
  await stubSpeech(page);
  const user = await signup(page, "listen");
  await page.goto("/learn/lesson/hsk1-u1-l1");
  await expect(page.getByTestId("lesson-intro")).toBeVisible();
  await page.evaluate(() => {
    const u = (window as unknown as { __utterances: { onboundary: ((e: { charIndex: number; charLength: number }) => void) | null }[] }).__utterances.at(-1)!;
    u.onboundary?.({ charIndex: 0, charLength: 1 });
  });
  await expect(page.getByTestId("lesson-intro").locator(".speech-glyph[data-active='true']")).toHaveCount(1);
  const introGroup = page.getByTestId("lesson-intro").getByRole("group", { name: "Nghe lại" });
  await introGroup.getByRole("button", { name: "Nghe bình thường" }).click();
  expect((await played(page)).at(-1)?.rate).toBe(1);
  await introGroup.getByRole("button", { name: "Nghe chậm 0.5x" }).click();
  expect((await played(page)).at(-1)?.rate).toBe(0.5);

  await page.getByRole("button", { name: "Bỏ qua, luyện luôn" }).click();
  const attempt = await db.lessonAttempt.findFirstOrThrow({ where: { userId: user.id }, orderBy: { startedAt: "desc" } });
  const keys = (attempt.exercises as unknown as { keys: ExerciseKey[] }).keys;
  for (let step = 0; step < 12; step++) {
    const quiz = page.getByTestId("lesson-quiz");
    await expect(quiz).toBeVisible();
    const index = Number(await quiz.getAttribute("data-index"));
    const key = keys[index]!;
    if (key.type === "listening") {
      const prompt = quiz.locator(".card.mb-5");
      await expect(prompt).not.toContainText(/\p{Script=Han}/u);
      const group = quiz.getByRole("group", { name: "Nghe lại" });
      await group.getByRole("button", { name: "Nghe chậm 0.5x" }).click();
      expect((await played(page)).at(-1)?.rate).toBe(0.5);
      await group.getByRole("button", { name: "Nghe bình thường" }).click();
      expect((await played(page)).at(-1)?.rate).toBe(1);
      await expect(quiz.locator("button[data-playing='true']")).toHaveCount(1);
      return;
    }
    if (key.type === "matching") {
      const left = Object.keys(key.pairs);
      for (const id of left) {
        await page.locator(`[data-left="${id}"]`).click();
        await page.locator(`[data-right="${key.pairs[id]}"]`).click();
      }
    } else {
      await page.locator(`[data-option="${key.correct}"]`).click();
    }
    await page.getByTestId("check").click();
    await expect(page.getByTestId("feedback")).toBeVisible();
    await page.getByTestId("continue").click();
    await expect(page.getByTestId("feedback")).toHaveCount(0);
  }
  throw new Error("no listening question found in hsk1-u1-l1");
});

test("lesson without a Mandarin voice shows the pinyin fallback", async ({ page }) => {
  await stubSpeech(page, []);
  await signup(page, "novoice");
  await page.goto("/learn/lesson/hsk1-u1-l1");
  await expect(page.getByTestId("lesson-intro")).toBeVisible();
  await expect(page.getByTestId("lesson-intro").getByText("Không có giọng đọc, hãy đọc pinyin:")).toBeVisible();
  expect(await played(page)).toHaveLength(0);
});

test("explanation replay is slow-capable while review stays normal-only", async ({ page }) => {
  await stubSpeech(page);
  const user = await signup(page, "explanation");
  const hello = await db.word.findFirstOrThrow({ where: { simplified: "你好" } });
  await page.goto(`/dictionary/${hello.id}`);
  await page.getByRole("button", { name: "Lưu để ôn" }).click();
  await page.goto("/review");
  await expect(page.getByTestId("review-card")).toBeVisible();
  await page.getByTestId("review-show").click();
  const review = page.getByTestId("review-answer");
  await review.getByRole("button", { name: "Nghe" }).click();
  expect((await played(page)).at(-1)?.rate).toBe(1);
  await page.evaluate(() => {
    const u = (window as unknown as { __utterances: { onboundary: ((e: { charIndex: number; charLength: number }) => void) | null }[] }).__utterances.at(-1)!;
    u.onboundary?.({ charIndex: 0, charLength: 1 });
  });
  await expect(page.getByTestId("review-card").locator(".speech-glyph[data-active='true']")).toHaveCount(1);
  await expect(review.getByRole("button", { name: "Nghe chậm 0.5x" })).toHaveCount(0);

  await page.goto("/learn/lesson/hsk1-u1-l1");
  await expect(page.getByTestId("lesson-intro")).toBeVisible();
  await page.getByRole("button", { name: "Bỏ qua, luyện luôn" }).click();
  const attempt = await db.lessonAttempt.findFirstOrThrow({ where: { userId: user.id }, orderBy: { startedAt: "desc" } });
  const keys = (attempt.exercises as unknown as { keys: ExerciseKey[] }).keys;
  const key = keys[0]!;
  if (key.type === "matching") {
    for (const id of Object.keys(key.pairs)) {
      await page.locator(`[data-left="${id}"]`).click();
      await page.locator(`[data-right="${key.pairs[id]}"]`).click();
    }
  } else {
    await page.locator(`[data-option="${key.correct}"]`).click();
  }
  await page.getByTestId("check").click();
  const feedback = page.getByTestId("feedback");
  await expect(feedback).toBeVisible();
  await expect(page.getByTestId("continue")).toBeFocused();
  const explanation = page.getByTestId("lesson-explanation");
  const slow = explanation.getByRole("button", { name: "Nghe chậm 0.5x" });
  await slow.click();
  expect((await played(page)).at(-1)?.rate).toBe(0.5);
  await page.evaluate(() => {
    const u = (window as unknown as { __utterances: { onboundary: ((e: { charIndex: number; charLength: number }) => void) | null }[] }).__utterances.at(-1)!;
    u.onboundary?.({ charIndex: 0, charLength: 1 });
  });
  await expect(explanation.locator(".speech-glyph[data-active='true']")).toHaveCount(1);
  await explanation.getByRole("button", { name: "Nghe bình thường" }).click();
  expect((await played(page)).at(-1)?.rate).toBe(1);
});

test("Learn Path has a separate practice row with direct controls and boundary highlighting", async ({ page }) => {
  await stubSpeech(page);
  await signup(page, "path");
  await page.goto("/learn");
  const row = page.locator("li").filter({ hasText: "Luyện phát âm" });
  await expect(row).toBeVisible();
  await expect(row.getByText("Luyện phát âm")).toBeVisible();
  await expect(row.getByTestId("lesson-node")).toHaveCount(0);
  expect(await played(page)).toHaveLength(0);
  const normal = row.getByRole("button", { name: "Nghe bình thường" });
  const slow = row.getByRole("button", { name: "Nghe chậm 0.5x" });
  await normal.click();
  expect((await played(page)).at(-1)?.rate).toBe(1);
  await page.evaluate(() => {
    const u = (window as unknown as { __utterances: { onboundary: ((e: { charIndex: number; charLength: number }) => void) | null }[] }).__utterances.at(-1)!;
    u.onboundary?.({ charIndex: 0, charLength: 1 });
  });
  await expect(row.locator(".speech-glyph[data-active='true']")).toHaveCount(1);
  await page.evaluate(() => {
    const u = (window as unknown as { __utterances: { onboundary: ((e: { charIndex: number; charLength: number }) => void) | null }[] }).__utterances.at(-1)!;
    u.onboundary?.({ charIndex: 99, charLength: 1 });
  });
  await expect(row.locator(".speech-glyph[data-active='true']")).toHaveCount(await row.locator(".speech-glyph").count());
  await page.evaluate(() => {
    const u = (window as unknown as { __utterances: { onboundary: ((e: { charIndex: number; charLength: number }) => void) | null }[] }).__utterances.at(-1)!;
    u.onboundary?.({ charIndex: 0, charLength: 0 });
  });
  await expect(row.locator(".speech-glyph[data-active='true']")).toHaveCount(await row.locator(".speech-glyph").count());
  await page.evaluate(() => {
    const u = (window as unknown as { __utterances: { onend: (() => void) | null }[] }).__utterances.at(-1)!;
    u.onend?.();
  });
  await expect(row.locator(".speech-glyph[data-active='true']")).toHaveCount(0);
  await slow.click();
  expect((await played(page)).at(-1)?.rate).toBe(0.5);
  await page.evaluate(() => {
    const us = (window as unknown as { __utterances: { onboundary: ((e: { charIndex: number; charLength: number }) => void) | null }[] }).__utterances;
    us[0]!.onboundary?.({ charIndex: 0, charLength: 1 });
  });
  await expect(row.locator(".speech-glyph[data-active='true']")).toHaveCount(await row.locator(".speech-glyph").count());
  await page.evaluate(() => {
    const u = (window as unknown as { __utterances: { onerror: (() => void) | null }[] }).__utterances.at(-1)!;
    u.onerror?.();
  });
  await expect(row.locator(".speech-glyph[data-active='true']")).toHaveCount(0);
});
