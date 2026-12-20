import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";
import type { ExerciseKey } from "../../src/server/types";
import { answerLessonQuestion, answerVisibleLessonQuestion } from "./lesson-answers";

const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

test("dictionary and complete local demo lesson: audio, modal, explanations, timing and XP", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const played: { text: string; rate: number }[] = [];
    Object.assign(window, { __played: played });
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class {
      text: string;
      rate = 1;
      constructor(text: string) { this.text = text; }
    } });
    Object.defineProperty(window, "speechSynthesis", { value: {
      getVoices: () => [{ lang: "zh-CN", name: "Mandarin test voice" }],
      speak: (utterance: SpeechSynthesisUtterance) => { played.push({ text: utterance.text, rate: utterance.rate }); },
      cancel: () => undefined, addEventListener: () => undefined, removeEventListener: () => undefined,
    } });
  });

  await page.goto("/dictionary?q=学习");
  await expect(page).toHaveURL(`/dictionary/${encodeURIComponent("学习")}`);
  await expect(page.getByTestId("pinyin")).toHaveText("[xué xí]");
  await expect(page.locator("#pos-verb h2")).toContainText("Động từ");
  await expect(page.getByTestId("dictionary-example").first()).toBeVisible();
  const characterCard = page.locator("#characters");
  await expect(characterCard.locator("h2")).toContainText("Chữ Hán");
  const characterSwitcher = characterCard.getByRole("navigation", { name: "Chữ Hán" });
  await expect(characterSwitcher.getByRole("button")).toHaveText(["学", "习", "學", "習"]);
  const selectedCharacter = characterCard.getByTestId("selected-character");
  await expect(selectedCharacter.getByRole("link")).toHaveText("学");
  await expect(characterCard.locator("svg.hw")).toHaveCount(1);
  await expect(selectedCharacter.getByText(/^\d+ nét$/)).toBeVisible();
  await expect(selectedCharacter.getByText("Nét bộ thủ được tô đỏ", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Phồn thể", exact: true })).toHaveCount(0);
  const repeatedPhrase = await db.word.findFirstOrThrow({ where: { traditional: "板上釘釘", pinyinMarks: "bǎn shàng dìng dīng" } });
  await page.goto(`/dictionary/${repeatedPhrase.id}`);
  const nailButtons = characterCard.getByRole("navigation", { name: "Chữ Hán" }).getByRole("button", { name: "釘", exact: true });
  await expect(nailButtons).toHaveCount(2);
  for (const [i, pinyinMarks] of ["dìng", "dīng"].entries()) {
    const entry = await db.word.findFirstOrThrow({ where: { traditional: "釘", pinyinMarks } });
    await nailButtons.nth(i).click();
    await expect(characterCard.getByTestId("selected-character").getByRole("link", { name: "釘", exact: true })).toHaveAttribute("href", `/dictionary/${encodeURIComponent(entry.simplified)}?p=${entry.pinyinNumbered}&t=${encodeURIComponent(entry.traditional)}`);
    await expect(characterCard.getByTestId("selected-character").getByText(pinyinMarks, { exact: true })).toBeVisible();
  }
  const mama = await db.word.findFirstOrThrow({ where: { traditional: "媽媽", pinyinMarks: "mā ma" } });
  const mother = await db.word.findFirstOrThrow({ where: { traditional: "媽", pinyinMarks: "mā" } });
  await page.goto(`/dictionary/${mama.id}`);
  const mamaButtons = characterCard.getByRole("navigation", { name: "Chữ Hán" }).getByRole("button");
  await expect(mamaButtons).toHaveText(["妈", "妈", "媽", "媽"]);
  for (const [index, char] of ["妈", "妈", "媽", "媽"].entries()) {
    await mamaButtons.nth(index).click();
    await expect(characterCard.getByTestId("selected-character").getByRole("link", { name: char, exact: true })).toHaveAttribute("href", `/dictionary/${encodeURIComponent(mother.simplified)}?p=${mother.pinyinNumbered}&t=${encodeURIComponent(mother.traditional)}`);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("combobox", { name: "Nhập chữ Hán" }).fill("nihao");
  const suggestions = page.getByRole("listbox", { name: "Gợi ý" });
  const search = page.getByRole("combobox", { name: "Nhập chữ Hán" });
  await expect(suggestions.getByRole("option")).toHaveCount(1);
  await expect(suggestions.getByRole("option")).toContainText("你好");
  await search.fill("学");
  await expect(suggestions.getByRole("option")).toHaveCount(1);
  await expect(suggestions.getByRole("option")).toContainText("学");
  const suggestionId = await suggestions.getByRole("option").getAttribute("id");
  await search.press("ArrowUp");
  await expect(search).toHaveAttribute("aria-activedescendant", suggestionId!);
  await search.press("ArrowDown");
  await expect(search).toHaveAttribute("aria-activedescendant", suggestionId!);
  await search.fill("hao");
  await expect(suggestions.getByRole("option")).toContainText("好");
  await search.fill("zzzzqqqqxxxx");
  await expect(suggestions).toHaveCount(0);
  await page.goto(`/dictionary?q=${encodeURIComponent("学习你好")}`);
  await expect(page.getByRole("heading", { name: "Từ trong cụm" })).toBeVisible();
  await expect(page.getByText("Nghĩa từng từ")).toBeVisible();

  // Only the local, isolated database gets this demo account. No real account password is used.
  const email = `demo-fix-${randomUUID()}@example.com`;
  const password = randomUUID();
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu").fill(password);
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await page.waitForURL(/\/learn/);
  await page.goto("/learn/lesson/hsk1-u1-l1");
  await expect(page.getByTestId("lesson-intro")).toBeVisible();
  await expect(page.locator(".lesson-game > .learn-world-backdrop")).toHaveAttribute("data-level", "1");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __played: { rate: number }[] }).__played[0]?.rate)).toBe(0.5);
  await page.getByRole("button", { name: "Nghe bình thường", exact: true }).click();
  await page.getByRole("button", { name: "Nghe chậm 0.5x", exact: true }).click();
  expect(await page.evaluate(() => (window as unknown as { __played: { rate: number }[] }).__played.at(-1)?.rate)).toBe(0.5);
  await page.getByRole("button", { name: "Nghe bình thường", exact: true }).click();
  expect(await page.evaluate(() => (window as unknown as { __played: { rate: number }[] }).__played.at(-1)?.rate)).toBe(1);
  await page.reload();
  await page.getByRole("button", { name: "Bỏ qua, luyện luôn" }).click();
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  const attempt = await db.lessonAttempt.findFirstOrThrow({ where: { userId: user.id }, orderBy: { startedAt: "desc" } });
  const keys = (attempt.exercises as unknown as { keys: ExerciseKey[] }).keys;
  const times: { feedback: number[]; next: number[]; finish: number[] } = { feedback: [], next: [], finish: [] };
  let answerRequests = 0;
  page.on("request", (req) => { if (req.url().endsWith("/answer")) answerRequests++; });
  const seen = new Set<number>();
  for (let step = 0; step < 20; step++) {
    const quiz = page.getByTestId("lesson-quiz");
    if (await page.getByTestId("lesson-result").isVisible()) break;
    await expect(quiz).toBeVisible();
    const index = Number(await quiz.getAttribute("data-index"));
    const key = keys[index]!;
    if (key.type === "arrange_chars") await expect(page.getByTestId("arrange-bank").getByRole("button")).toHaveCount([...key.correct].length);
    if (key.type === "translate_zh") await expect(quiz.getByTestId("exercise-prompt")).not.toBeEmpty();
    await expect(quiz.getByRole("progressbar", { name: "Tiến độ" })).toBeVisible();
    const wrong = index === 0 && !seen.has(index);
    seen.add(index);
    if (key.type === "matching") {
      const [first, second, third] = Object.keys(key.pairs);
      const firstLeft = quiz.locator(`[data-left="${first}"]`);
      const secondLeft = quiz.locator(`[data-left="${second}"]`);
      const thirdLeft = quiz.locator(`[data-left="${third}"]`);
      await firstLeft.click();
      await quiz.locator(`[data-right="${key.pairs[first!]}"]`).click();
      await secondLeft.click();
      await quiz.locator(`[data-right="${key.pairs[second!]}"]`).click();
      await page.mouse.move(0, 0);
      await expect(secondLeft).toHaveAttribute("aria-pressed", "false");
      const fills = await quiz.evaluate((el) => {
        const style = getComputedStyle(el);
        const swatch = document.createElement("span").style;
        swatch.backgroundColor = style.getPropertyValue("--color-brand-soft");
        const matched = swatch.backgroundColor;
        swatch.backgroundColor = style.getPropertyValue("--color-brand-dark");
        return { matched, active: swatch.backgroundColor };
      });
      await expect(secondLeft).toHaveCSS("background-color", fills.matched);

      await thirdLeft.click();
      await page.mouse.move(0, 0);
      await expect(thirdLeft).toHaveAttribute("aria-pressed", "true");
      await expect(thirdLeft).toHaveCSS("background-color", fills.active);
      await expect(secondLeft).toHaveCSS("background-color", fills.matched);

      await secondLeft.click();
      await page.mouse.move(0, 0);
      await expect(thirdLeft).toHaveAttribute("aria-pressed", "false");
      await expect(secondLeft).toHaveAttribute("aria-pressed", "true");
      await expect(secondLeft).toHaveCSS("background-color", fills.active);
    }
    await answerLessonQuestion(page, key, wrong);
    const before = await page.evaluate(() => performance.now());
    await page.getByTestId("check").evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
    await expect(page.getByTestId("feedback")).toBeVisible();
    times.feedback.push(await page.evaluate(() => performance.now()) - before);
    await expect(page.getByTestId("feedback")).toHaveAttribute("data-correct", String(!wrong));
    await expect(page.getByTestId("continue")).toBeFocused();
    await expect(page.getByTestId("lesson-explanation")).toContainText("Đáp án của bạn");
    if (key.type === "matching") await expect(page.getByTestId("correct-pairs").locator("li")).toHaveCount(4);
    const progress = await page.getByRole("progressbar").boundingBox();
    const popup = await page.getByTestId("feedback").boundingBox();
    expect(progress!.y + progress!.height).toBeLessThan(popup!.y);
    if (step === 0 || step === 10) await page.screenshot({ path: testInfo.outputPath(`lesson-${step === 0 ? "wrong" : "right"}.png`) });
    const advance = await page.evaluate(() => performance.now());
    if (step === 0) await page.getByTestId("continue").press("Enter");
    else if (step === 1) await page.getByTestId("feedback").locator("..").click({ position: { x: 2, y: 2 } });
    else await page.getByTestId("continue").evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
    await expect(page.getByTestId("feedback")).toHaveCount(0);
    if (step < 10) {
      await expect(quiz).toHaveAttribute("data-index", String(step === 9 ? 0 : index + 1));
      times.next.push(await page.evaluate(() => performance.now()) - advance);
    } else {
      await expect(page.getByTestId("lesson-result")).toBeVisible();
      times.finish.push(await page.evaluate(() => performance.now()) - advance);
    }
    if (step === 4) {
      // A failed status check must preserve the draft and retry the same attempt at question six.
      const storageKey = `chinish-lesson:${user.id}:hsk1-u1-l1`;
      await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).queue[0], storageKey)).toBe(5);
      const draft = await page.evaluate((key) => localStorage.getItem(key), storageKey);
      const attemptCount = await db.lessonAttempt.count({ where: { userId: user.id } });
      let statusRequests = 0;
      let startRequests = 0;
      page.on("request", (request) => {
        if (request.url().endsWith(`/attempts/${attempt.id}`)) statusRequests++;
        if (request.url().endsWith("/lessons/hsk1-u1-l1/start")) startRequests++;
      });
      await page.route(`**/api/lessons/hsk1-u1-l1/attempts/${attempt.id}`, (route) => route.abort("failed"), { times: 1 });
      await page.reload();
      const loadError = page.getByRole("alert").filter({ hasText: "Không mở được bài học." });
      await expect(loadError).toBeVisible();
      expect(await page.evaluate((key) => localStorage.getItem(key), storageKey)).toBe(draft);
      await loadError.getByRole("button", { name: "Thử lại", exact: true }).click();
      await expect(quiz).toHaveAttribute("data-index", "5");
      const resumedDraft = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), storageKey);
      expect(resumedDraft.data.attemptId).toBe(attempt.id);
      expect(resumedDraft.answers).toEqual(JSON.parse(draft!).answers);
      expect(statusRequests).toBe(2);
      expect(startRequests).toBe(0);
      expect(await db.lessonAttempt.count({ where: { userId: user.id } })).toBe(attemptCount);
    }
  }
  await expect(page.getByTestId("lesson-result")).toContainText("90%");
  await expect(page.getByTestId("lesson-result").getByRole("img", { name: "2/3" })).toBeVisible();
  await expect(page.getByTestId("lesson-result")).toContainText("+90");
  await expect(page.getByRole("link", { name: "Bài tiếp theo" })).toBeVisible();
  expect(answerRequests).toBe(10);
  expect((await db.userProgress.findUniqueOrThrow({ where: { userId: user.id } })).xp).toBe(90);
  console.log("LESSON_TIMING_MS", JSON.stringify(times));
  await testInfo.attach("timing.json", { body: JSON.stringify(times, null, 2), contentType: "application/json" });
  // Timing is wall-clock UI latency, so slow shared CI runners can spike a
  // single step without any product regression (this failed twice on CI while
  // main stayed green). Keep the check meaningful: the typical case must stay
  // fast everywhere, and CI gets looser tail budgets instead of a max that
  // one slow runner can blow.
  const isCI = process.env.CI === "true";
  const percentile = (values: number[], p: number) => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]!;
  };
  const median = (values: number[]) => percentile(values, 50);
  expect(median(times.feedback)).toBeLessThanOrEqual(300);
  expect(percentile(times.feedback, 95)).toBeLessThanOrEqual(isCI ? 1000 : 300);
  expect(Math.max(...times.feedback)).toBeLessThanOrEqual(isCI ? 1000 : 300);
  expect(Math.max(...times.finish)).toBeLessThanOrEqual(isCI ? 3000 : 1000);
  // The next-question transition is collected too: it must stay fast as well.
  expect(median(times.next)).toBeLessThanOrEqual(300);
  expect(percentile(times.next, 95)).toBeLessThanOrEqual(isCI ? 1000 : 300);
  // Two tabs can retain the same draft after one tab submits it.
  await page.goto("/learn/lesson/hsk1-u1-l1");
  await expect(page.getByTestId("lesson-intro")).toBeVisible();
  const sibling = await page.context().newPage();
  try {
    await sibling.goto("/learn/lesson/hsk1-u1-l1");
    await expect(sibling.getByTestId("lesson-intro")).toBeVisible();
    const shared = await db.lessonAttempt.findFirstOrThrow({ where: { userId: user.id }, orderBy: { startedAt: "desc" } });
    const closed = await page.request.post("/api/lessons/hsk1-u1-l1/submit", { data: { attemptId: shared.id, answers: {} } });
    expect(closed.ok()).toBe(true);
    await sibling.getByRole("button", { name: "Bỏ qua, luyện luôn" }).click();
    const quiz = sibling.getByTestId("lesson-quiz");
    await answerVisibleLessonQuestion(sibling);
    await sibling.getByTestId("check").click();
    await expect(sibling.getByRole("alert").filter({ hasText: "đã được nộp" })).toContainText("đã được nộp");
    await sibling.getByRole("button", { name: "Bắt đầu bài làm mới" }).click();
    await expect(sibling.getByTestId("lesson-intro")).toBeVisible();
    const replacement = await db.lessonAttempt.findFirstOrThrow({ where: { userId: user.id }, orderBy: { startedAt: "desc" } });
    expect(replacement.id).not.toBe(shared.id);
    await sibling.request.post("/api/lessons/hsk1-u1-l1/submit", { data: { attemptId: replacement.id, answers: {} } });
    let failedChecks = 0;
    sibling.on("request", (request) => { if (request.url().endsWith("/answer")) failedChecks++; });
    await sibling.reload();
    await expect(sibling.getByTestId("lesson-intro")).toBeVisible();
    const resumed = await db.lessonAttempt.findFirstOrThrow({ where: { userId: user.id }, orderBy: { startedAt: "desc" } });
    expect(resumed.id).not.toBe(replacement.id);
    expect(failedChecks).toBe(0);

    // Deliver a real server grade, then close the attempt before the save acknowledgement.
    await sibling.route("**/api/lessons/*/answer", async (route) => {
      const response = await route.fetch();
      const grade = (await response.text()).split("\n").map((line) => line ? JSON.parse(line) : null)
        .find((event) => event?.type === "grade");
      expect(grade).toBeTruthy();
      const submitted = await sibling.request.post("/api/lessons/hsk1-u1-l1/submit", { data: { attemptId: resumed.id, answers: {} } });
      expect(submitted.ok()).toBe(true);
      await route.fulfill({ status: 200, contentType: "application/x-ndjson", body: `${JSON.stringify(grade)}\n${JSON.stringify({ type: "error", code: "attempt_closed" })}\n` });
    }, { times: 1 });
    await sibling.getByRole("button", { name: "Bỏ qua, luyện luôn" }).click();
    await answerVisibleLessonQuestion(sibling);
    await sibling.getByTestId("check").click();
    await expect(sibling.getByRole("alert").filter({ hasText: "đã được nộp" })).toBeVisible();
    await expect(sibling.getByTestId("feedback")).toHaveCount(0);
    await sibling.getByRole("button", { name: "Bắt đầu bài làm mới" }).click();
    await expect(sibling.getByTestId("lesson-intro")).toBeVisible();
  } finally { await sibling.close(); }
  expect(errors).toEqual([]);
});

test("lesson result at 80% shows one star", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const played: { text: string; rate: number }[] = [];
    Object.assign(window, { __played: played });
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class {
      text: string;
      rate = 1;
      constructor(text: string) { this.text = text; }
    } });
    Object.defineProperty(window, "speechSynthesis", { value: {
      getVoices: () => [{ lang: "zh-CN", name: "Mandarin test voice" }],
      speak: (utterance: SpeechSynthesisUtterance) => { played.push({ text: utterance.text, rate: utterance.rate }); },
      cancel: () => undefined, addEventListener: () => undefined, removeEventListener: () => undefined,
    } });
  });

  // Only the local, isolated database gets this demo account. No real account password is used.
  const email = `demo-80-${randomUUID()}@example.com`;
  const password = randomUUID();
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu").fill(password);
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await page.waitForURL(/\/learn/);
  await page.goto("/learn/lesson/hsk1-u1-l1");
  await expect(page.getByTestId("lesson-intro")).toBeVisible();
  await page.getByRole("button", { name: "Bỏ qua, luyện luôn" }).click();
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  try {
    const attempt = await db.lessonAttempt.findFirstOrThrow({ where: { userId: user.id }, orderBy: { startedAt: "desc" } });
    const keys = (attempt.exercises as unknown as { keys: ExerciseKey[] }).keys;
    const seen = new Set<number>();
    for (let step = 0; step < 20; step++) {
      // Wait for either the next quiz or the result: after the last question
      // the finish submit can land between a bare isVisible() check on the
      // result and the quiz assertion, leaving the quiz gone and the result
      // up — the old check raced that transition and failed the test.
      await expect(page.getByTestId("lesson-quiz").or(page.getByTestId("lesson-result"))).toBeVisible();
      if (await page.getByTestId("lesson-result").isVisible()) break;
      const quiz = page.getByTestId("lesson-quiz");
      const index = Number(await quiz.getAttribute("data-index"));
      const key = keys[index]!;
      // Two wrong first attempts: 8/10 correct is exactly the 80% pass line, one star.
      const wrong = (index === 0 || index === 1) && !seen.has(index);
      seen.add(index);
      await answerLessonQuestion(page, key, wrong);
      await page.getByTestId("check").evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
      await expect(page.getByTestId("feedback")).toBeVisible();
      await expect(page.getByTestId("feedback")).toHaveAttribute("data-correct", String(!wrong));
      await page.getByTestId("continue").evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
      await expect(page.getByTestId("feedback")).toHaveCount(0);
    }
    await expect(page.getByTestId("lesson-result")).toContainText("80%");
    await expect(page.getByTestId("lesson-result").getByRole("img", { name: "1/3" })).toBeVisible();
    await expect(page.getByTestId("lesson-result")).toContainText("+80");
  } finally {
    // A mid-test failure must not leave the demo user in the shared test DB.
    await db.user.delete({ where: { id: user.id } });
  }
});
