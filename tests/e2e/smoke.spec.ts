import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

/** Smoke flow: search -> word -> sign up -> lesson -> review. Needs a seeded database. */
const db = new PrismaClient();
test.afterAll(() => db.$disconnect());
const screenshotDir = process.env.WIDE_SCREENSHOT_DIR;

async function capture(page: Page, filename: string) {
  if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/${filename}` });
}

async function captureHeader(page: Page, filename: string) {
  if (screenshotDir) await page.locator("header").screenshot({ path: `${screenshotDir}/${filename}` });
}

async function expectMobileHeader(page: Page) {
  const header = page.locator("header");
  const box = await header.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeLessThanOrEqual(112);
  const links = await header.getByRole("link").all();
  expect(links.length).toBeGreaterThan(0);
  for (const link of links) {
    await expect(link).toBeVisible();
    await expect(link).toBeEnabled();
    const linkBox = await link.boundingBox();
    expect(linkBox).not.toBeNull();
    expect(linkBox!.x).toBeGreaterThanOrEqual(0);
    expect(linkBox!.x + linkBox!.width).toBeLessThanOrEqual(320);
    expect(linkBox!.y + linkBox!.height).toBeLessThanOrEqual(112);
    await link.click({ trial: true });
  }
}

test("Android profile sign-out waits for the offline sync attempt before submitting", async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { Capacitor: {
      getPlatform: () => "android",
      Plugins: { ChinishReview: { prepareSignOut: async () => {
        sessionStorage.setItem("offline-review-sync-started", "yes");
        await new Promise<void>((resolve) => window.addEventListener("offline-review-sync-finished", () => resolve(), { once: true }));
        sessionStorage.setItem("offline-review-sync-attempted", "yes");
      } } },
    } });
  });
  const email = `e2e-signout-${Date.now()}@example.com`;
  try {
    await page.goto("/signup");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Mật khẩu").fill("password123");
    await page.getByRole("button", { name: "Tạo tài khoản" }).click();
    await expect(page).not.toHaveURL(/\/signup/);
    await page.goto("/profile");
    await page.getByRole("button", { name: "Đăng xuất" }).click();
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("offline-review-sync-started"))).toBe("yes");
    await expect(page).toHaveURL(/\/profile$/);
    await page.evaluate(() => window.dispatchEvent(new Event("offline-review-sync-finished")));
    await expect(page).toHaveURL((url) => url.pathname === "/");
    expect(await page.evaluate(() => sessionStorage.getItem("offline-review-sync-attempted"))).toBe("yes");
    await page.goto("/profile");
    await expect(page).toHaveURL(/\/login/);
  } finally {
    await db.user.deleteMany({ where: { email } });
  }
});

test("search, word detail, lesson and review", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));

  // Dictionary: each query form finds 你好 in browse mode; the default
  // resolver redirects exact matches straight to the detail page.
  for (const q of ["你好", "nihao", "hello", "xin chào"]) {
    await page.goto(`/dictionary?q=${encodeURIComponent(q)}&mode=results`);
    await expect(page.getByTestId("search-results").getByText("你好", { exact: true }).first()).toBeVisible();
  }
  await page.goto(`/dictionary?q=${encodeURIComponent("你好")}`);
  await expect(page).toHaveURL(/\/dictionary\/[a-z0-9]+$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("你好");
  await page.goto("/dictionary?q=zzzzqqqqxxxx&mode=results");
  await expect(page.getByTestId("search-empty")).toBeVisible();
  await page.goto("/dictionary?q=zzzzqqqqxxxx");
  await expect(page.getByText("Chưa có bản dịch cho câu này")).toBeVisible();

  // Search from the landing page, open the word.
  await page.goto("/");
  await page.getByRole("combobox", { name: "Nhập chữ Hán" }).fill("你好");
  await page.getByRole("combobox", { name: "Nhập chữ Hán" }).press("Enter");
  // A click that lands before hydration finishes can be dropped, so wait for the page to settle.
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/\/dictionary\/[a-z0-9]+$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("你好");
  await expect(page.getByTestId("pinyin")).toHaveText("[nǐ hǎo]");
  await expect(page.getByText("xin chào").first()).toBeVisible();
  await expect(page.locator("svg.hw")).toHaveCount(1);

  // Saving needs an account.
  await page.getByRole("button", { name: "Lưu để ôn" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.getByRole("link", { name: "Tạo tài khoản" }).click();
  await expect(page).toHaveURL(/\/signup/);
  const email = `e2e-${Date.now()}@example.com`;
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu").fill("password123");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("你好");
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  await page.getByRole("button", { name: "Lưu để ôn" }).click();
  await expect(page.getByRole("button", { name: "Đã lưu" })).toBeVisible();

  // Path: only the first lesson is unlocked, with the car on that stop.
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/learn");
  const nodes = page.getByTestId("lesson-node");
  await expect(nodes).toHaveCount(50);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expectMobileHeader(page);
  await capture(page, "learn-signed-in-320x568.png");
  await captureHeader(page, "header-signed-in-320x568.png");
  await expect(page.locator('[data-testid="lesson-node"][data-status="unlocked"]')).toHaveCount(1);
  await expect(nodes.nth(1)).toHaveAttribute("data-status", "locked");
  await expect(page.getByTestId("learn-car")).toHaveCount(1);
  await expect(nodes.first().getByTestId("learn-car")).toHaveCount(1);
  await expect(nodes.nth(1).getByRole("link")).toHaveCount(0);
  await expect(nodes.first().getByRole("link", { name: "Bài 1" })).toHaveAttribute("aria-current", "step");

  // Fail the lesson: next stays locked, car stays on the first stop.
  await nodes.first().getByRole("link").click();
  await page.setViewportSize({ width: 320, height: 568 });
  await page.getByRole("button", { name: "Bỏ qua, luyện luôn" }).click();
  await expect(page.getByTestId("lesson-quiz")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const checkBox = await page.getByTestId("check").boundingBox();
  expect(checkBox).not.toBeNull();
  expect(checkBox!.y + checkBox!.height).toBeLessThanOrEqual(568);
  await capture(page, "lesson-quiz-320x568.png");
  await playLesson(page, 4, user.id, false);
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.getByTestId("lesson-result")).toHaveAttribute("data-passed", "false");
  await page.getByRole("link", { name: "Về lộ trình" }).click();
  await expect(nodes.nth(1)).toHaveAttribute("data-status", "locked");
  await expect(nodes.first().getByTestId("learn-car")).toHaveCount(1);

  // Pass it: next unlocks, car moves to the second stop, first is completed with 3 stars.
  await nodes.first().getByRole("link").click();
  await playLesson(page, 0, user.id);
  await expect(page.getByTestId("lesson-result")).toHaveAttribute("data-passed", "true");
  await page.getByRole("link", { name: "Về lộ trình" }).click();
  await expect(nodes.first()).toHaveAttribute("data-status", "completed");
  await expect(nodes.nth(1)).toHaveAttribute("data-status", "unlocked");
  await expect(nodes.nth(1).getByTestId("learn-car")).toHaveCount(1);
  await expect(page.getByTestId("learn-car")).toHaveCount(1);
  await expect(nodes.first().getByRole("img", { name: "3/3" })).toBeVisible();
  // The completed stop is jade (plan §6); only its stars are gold.
  await expect(nodes.first().getByRole("link")).toHaveClass(/bg-jade/);

  // The completed stop can be replayed.
  await nodes.first().getByRole("link").click();
  await expect(page.getByText("Từ mới")).toBeVisible();
  await page.goto("/learn");

  // The route guard rejects a direct locked start.
  await page.goto("/learn/lesson/hsk1-u1-l3");
  await expect(page.getByText("Không mở được bài học.")).toBeVisible();
  await expect(page.getByTestId("lesson-quiz")).toHaveCount(0);
  await page.goto("/learn");

  // A coming-soon level has no road or linked stops.
  await page.goto("/learn?level=7");
  await expect(page.getByText("Sắp ra mắt")).toBeVisible();
  await expect(page.getByTestId("lesson-node")).toHaveCount(0);
  await expect(page.getByTestId("learn-car")).toHaveCount(0);

  // Guests are redirected to login.
  const guestCtx = await page.context().browser()!.newContext({ viewport: { width: 320, height: 568 } });
  const guest = await guestCtx.newPage();
  await guest.goto("/dictionary");
  await expectMobileHeader(guest);
  await captureHeader(guest, "header-signed-out-320x568.png");
  expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await guest.goto("/learn");
  await expect(guest).toHaveURL(/\/login/);
  await guestCtx.close();

  // Review: saved word + missed words are due; rate until done.
  await page.goto("/review");
  await expect(page.getByTestId("review-card")).toBeVisible();
  for (let i = 0; i < 30 && !(await page.getByTestId("review-done").isVisible()); i++) {
    await page.getByTestId("review-show").click();
    await expect(page.getByTestId("review-answer")).toBeVisible();
    const card = await page.getByTestId("review-card").locator("p").first().textContent();
    await page.locator('[data-rating="3"]').click();
    await expect(page.getByTestId("review-card").locator("p").first()).not.toHaveText(card ?? "", { timeout: 5000 }).catch(() => undefined);
  }
  await expect(page.getByTestId("review-done")).toBeVisible();

  await page.goto("/dashboard");
  await expect(page.getByTestId("stat-streak")).toContainText("1");
  await expect(page.getByTestId("stat-due")).toContainText("0");

  // The locked-lesson guard intentionally answers 403 to a direct locked start.
  expect(errors.filter((e) => !e.includes("403 (Forbidden)"))).toEqual([]);
});

/** Answers every question; the first `wrongCount` first-pass questions get a wrong answer. */
async function playLesson(page: Page, wrongCount: number, userId: string, skipIntro = true) {
  if (skipIntro) await page.getByRole("button", { name: "Bỏ qua, luyện luôn" }).click();
  const seen = new Set<string>();
  let wrong = 0;
  for (let step = 0; step < 60; step++) {
    const quiz = page.getByTestId("lesson-quiz");
    const result = page.getByTestId("lesson-result");
    await expect(quiz.or(result)).toBeVisible();
    if (await result.isVisible()) return;
    const index = (await quiz.getAttribute("data-index"))!;
    const type = await quiz.getAttribute("data-type");
    const firstPass = !seen.has(index);
    seen.add(index);
    const answerWrong = firstPass && wrong < wrongCount;
    if (answerWrong) wrong++;
    const key = await correctAnswer(page, index, userId);
    if (type === "matching") {
      const pairs = key as Record<string, string>;
      const lefts = Object.keys(pairs);
      const rights = answerWrong ? [...lefts.slice(1).map((l) => pairs[l]!), pairs[lefts[0]!]!] : lefts.map((l) => pairs[l]!);
      for (let i = 0; i < lefts.length; i++) {
        await page.locator(`[data-left="${lefts[i]}"]`).click();
        await page.locator(`[data-right="${rights[i]}"]`).click();
      }
    } else {
      const options = await quiz.locator("[data-option]").evaluateAll((els) => els.map((e) => e.getAttribute("data-option")!));
      const pick = answerWrong ? options.find((o) => o !== key)! : (key as string);
      await page.locator(`[data-option="${pick}"]`).click();
    }
    await page.getByTestId("check").click();
    await expect(page.getByTestId("feedback")).toHaveAttribute("data-correct", String(!answerWrong));
    if (await page.evaluate(() => innerWidth <= 360)) {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const continueBox = await page.getByTestId("continue").boundingBox();
      expect(continueBox).not.toBeNull();
      expect(continueBox!.y + continueBox!.height).toBeLessThanOrEqual(await page.evaluate(() => innerHeight));
    }
    await page.getByTestId("continue").click();
  }
  throw new Error("lesson did not finish");
}

/** The answer key never reaches the browser, so the test reads it from the database. */
async function correctAnswer(page: Page, index: string, userId: string): Promise<string | Record<string, string>> {
  const url = new URL(page.url());
  const lessonId = url.pathname.split("/").pop()!;
  const attempt = await db.lessonAttempt.findFirstOrThrow({ where: { lessonId, userId }, orderBy: { startedAt: "desc" } });
  const key = (attempt.exercises as { keys: ({ correct?: string; pairs?: Record<string, string> })[] }).keys[Number(index)]!;
  return key.correct ?? key.pairs!;
}
