import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import type { ExerciseKey } from "../../src/server/types";

const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

const stamp = Date.now().toString(36);
let audioWordId = "";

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
});

async function stubSpeech(page: Page, voices: { lang: string; name: string }[] = [{ lang: "zh-CN", name: "Mandarin test voice" }]) {
  await page.addInitScript((vs) => {
    const played: { text: string; rate: number }[] = [];
    Object.assign(window, { __played: played });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: class {
        text: string;
        rate = 1;
        onstart: (() => void) | null = null;
        constructor(text: string) { this.text = text; }
      },
    });
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        getVoices: () => vs,
        speak: (u: { text: string; rate: number; onstart?: (() => void) | null }) => {
          played.push({ text: u.text, rate: u.rate });
          u.onstart?.();
        },
        cancel: () => undefined, addEventListener: () => undefined, removeEventListener: () => undefined,
      },
    });
  }, voices);
}

const played = (page: Page) =>
  page.evaluate(() => (window as unknown as { __played: { text: string; rate: number }[] }).__played);

test("detail audio surfaces: header, example, relation, keyboard, focus-leave", async ({ page }) => {
  await stubSpeech(page);
  await page.goto(`/dictionary/${audioWordId}`);
  const headerSection = page.locator("section", { has: page.getByRole("heading", { level: 1 }) });
  const headerListen = headerSection.getByRole("button", { name: "Nghe" });

  // Header listen: slow then normal.
  await headerListen.click();
  await page.getByRole("button", { name: "Nghe chậm 0.5x", exact: true }).click();
  expect((await played(page)).at(-1)?.rate).toBe(0.5);
  await headerListen.click();
  await page.getByRole("button", { name: "Nghe bình thường", exact: true }).click();
  expect((await played(page)).at(-1)?.rate).toBe(1);

  // Example listen.
  await page.locator("#examples").getByRole("button", { name: "Nghe" }).first().click();
  await page.getByRole("button", { name: "Nghe chậm 0.5x", exact: true }).click();
  expect((await played(page)).at(-1)?.rate).toBe(0.5);

  // Relation listen.
  await page.locator("#synonyms").getByRole("button", { name: "Nghe" }).first().click();
  await page.getByRole("button", { name: "Nghe bình thường", exact: true }).click();
  expect((await played(page)).at(-1)?.rate).toBe(1);

  // Keyboard: Enter opens, first action focused, Tab moves, Escape returns focus to the trigger.
  await headerListen.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Nghe bình thường", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Nghe chậm 0.5x", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(headerListen).toBeFocused();
  await expect(page.getByRole("button", { name: "Nghe chậm 0.5x", exact: true })).toHaveCount(0);

  // Focus-leave: tabbing past the last action closes the menu.
  await headerListen.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Nghe bình thường", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Nghe chậm 0.5x", exact: true })).toHaveCount(0);
});

test("missing Mandarin voice shows the no-voice status and plays nothing", async ({ page }) => {
  await stubSpeech(page, []);
  await page.goto(`/dictionary/${audioWordId}`);
  const headerSection = page.locator("section", { has: page.getByRole("heading", { level: 1 }) });
  await headerSection.getByRole("button", { name: "Nghe" }).click();
  await page.getByRole("button", { name: "Nghe chậm 0.5x", exact: true }).click();
  await expect(headerSection.getByRole("status")).toContainText("Trình duyệt này không có giọng đọc tiếng Trung.");
  expect(await played(page)).toHaveLength(0);
});

test("explanation replay and review listen use the listen menu", async ({ page }) => {
  await stubSpeech(page);
  const email = `audio-${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu").fill("password123");
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await page.waitForURL(/\/learn/);

  // Review: save a word, then listen from the review card.
  const hello = await db.word.findFirstOrThrow({ where: { simplified: "你好" } });
  await page.goto(`/dictionary/${hello.id}`);
  await page.getByRole("button", { name: "Lưu để ôn" }).click();
  await expect(page.getByRole("button", { name: "Đã lưu" })).toBeVisible();
  await page.goto("/review");
  await expect(page.getByTestId("review-card")).toBeVisible();
  await page.getByTestId("review-show").click();
  await expect(page.getByTestId("review-answer")).toBeVisible();
  await page.getByTestId("review-answer").getByRole("button", { name: "Nghe" }).click();
  await page.getByRole("button", { name: "Nghe bình thường", exact: true }).click();
  expect((await played(page)).at(-1)?.rate).toBe(1);

  // Lesson: answer the first question, then replay from the explanation — the feedback stays in place.
  await page.goto("/learn/lesson/hsk1-u1-l1");
  await expect(page.getByTestId("lesson-intro")).toBeVisible();
  await page.getByRole("button", { name: "Bỏ qua, luyện luôn" }).click();
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  const attempt = await db.lessonAttempt.findFirstOrThrow({ where: { userId: user.id }, orderBy: { startedAt: "desc" } });
  const keys = (attempt.exercises as unknown as { keys: ExerciseKey[] }).keys;
  const quiz = page.getByTestId("lesson-quiz");
  await expect(quiz).toBeVisible();
  const key = keys[0]!;
  if (key.type === "matching") {
    const left = Object.keys(key.pairs);
    for (let i = 0; i < left.length; i++) {
      await page.locator(`[data-left="${left[i]}"]`).click();
      await page.locator(`[data-right="${key.pairs[left[i]!]}"]`).click();
    }
  } else {
    await page.locator(`[data-option="${key.correct}"]`).click();
  }
  await page.getByTestId("check").click();
  await expect(page.getByTestId("feedback")).toBeVisible();
  const explanation = page.getByTestId("lesson-explanation");
  await expect(explanation).toBeVisible();
  await explanation.getByRole("button", { name: "Nghe" }).click();
  await page.getByRole("button", { name: "Nghe chậm 0.5x", exact: true }).click();
  expect((await played(page)).at(-1)?.rate).toBe(0.5);
  // The exercise is still in place after dismissing audio inside the feedback.
  await expect(page.getByTestId("feedback")).toBeVisible();
  await expect(page.getByTestId("lesson-quiz")).toBeVisible();
});
