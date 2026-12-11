import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";
import type { ExerciseKey } from "../../src/server/types";

const db = new PrismaClient();
const lessonId = "hsk1-u1-l1";
const lessonPath = `/learn/lesson/${lessonId}`;

test.afterAll(() => db.$disconnect());

test("source: restores a partial or all-answered attempt without starting again", async ({ page, browser }) => {
  const email = `${randomUUID()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu").fill(randomUUID());
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await page.waitForURL("/learn");
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  try {
    await page.goto(lessonPath);
    await expect(page.getByTestId("lesson-intro")).toBeVisible();
    const attempt = await db.lessonAttempt.findFirstOrThrow({ where: { userId: user.id } });
    const keys = (attempt.exercises as unknown as { keys: ExerciseKey[] }).keys;
    const answers = Object.fromEntries(keys.map((key, index) => [index, {
      answer: key.type === "matching" ? key.pairs : key.correct, correct: true,
    }]));
    const restoreUrl = `${lessonPath}?attempt=${attempt.id}`;
    await db.lessonAttempt.update({ where: { id: attempt.id }, data: { answers: { 0: answers[0]! } } });

    const fresh = await browser.newContext({ storageState: await page.context().storageState() });
    try {
      const restored = await fresh.newPage();
      const starts: string[] = [];
      restored.on("request", (request) => {
        if (request.url().endsWith("/start")) starts.push(request.url());
      });
      await restored.goto(restoreUrl);
      await expect(restored.getByTestId("lesson-quiz")).toHaveAttribute("data-index", "1");
      await restored.reload();
      await expect(restored.getByTestId("lesson-quiz")).toHaveAttribute("data-index", "1");
      await db.lessonAttempt.update({ where: { id: attempt.id }, data: { answers } });
      await restored.reload();
      await expect(restored.getByTestId("lesson-resume-submit")).toBeVisible();
      expect((await db.lessonAttempt.findUniqueOrThrow({ where: { id: attempt.id } })).completedAt).toBeNull();
      await restored.goto(lessonPath);
      await expect(restored.getByTestId("lesson-resume-submit")).toBeVisible();
      await restored.getByTestId("lesson-resume-submit").click();
      await expect(restored.getByTestId("lesson-result")).toHaveAttribute("data-passed", "true");
      await expect.poll(async () => (await db.lessonAttempt.findUniqueOrThrow({ where: { id: attempt.id } })).completedAt).not.toBeNull();
      await restored.goto(restoreUrl);
      await expect(restored.getByTestId("lesson-resume-stale")).toBeVisible();
      expect(starts).toEqual([]);
      expect(await db.lessonAttempt.count({ where: { userId: user.id } })).toBe(1);
    } finally {
      await fresh.close();
    }
  } finally {
    await db.user.delete({ where: { id: user.id } });
  }
});

test("Học ngay links to the same open attempt with confirmed progress", async ({ page }) => {
  const card = page.getByTestId("home-learn-card");
  await page.goto("/");
  await expect(card).toHaveAttribute("href", "/login?next=%2F%23home-utilities-title");
  await expect(page.getByRole("heading", { name: "Tiếp tục học", exact: true })).toHaveCount(0);
  const email = `${randomUUID()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu").fill(randomUUID());
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await page.waitForURL("/learn");
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  try {
    await page.goto("/");
    await expect(card).toHaveAttribute("data-home-state", "empty");
    await expect(card).toHaveAttribute("href", "/learn");
    await page.goto(lessonPath);
    await expect(page.getByTestId("lesson-intro")).toBeVisible();
    const attempt = await db.lessonAttempt.findFirstOrThrow({ where: { userId: user.id } });
    const key = (attempt.exercises as unknown as { keys: ExerciseKey[] }).keys[0]!;
    expect(await page.request.post(`/api/lessons/${lessonId}/answer`, { data: {
      attemptId: attempt.id, exerciseIndex: 0, answer: key.type === "matching" ? key.pairs : key.correct,
    } })).toBeOK();
    await page.goto("/");
    await expect(card).toHaveAttribute("data-home-state", "resume");
    await expect(card.getByTestId("home-learn-lesson")).toHaveText("HSK 1 · Chương 1 · Bài 1");
    await expect(card.getByTestId("home-learn-progress")).toHaveText("Đã trả lời 1/10 câu (10%)");
    await expect(card).toHaveAttribute("href", `${lessonPath}?attempt=${attempt.id}`);
    await card.click();
    await expect(page.getByTestId("lesson-quiz")).toHaveAttribute("data-index", "1");
    expect(await db.lessonAttempt.count({ where: { userId: user.id } })).toBe(1);
  } finally {
    await db.user.delete({ where: { id: user.id } });
  }
});

test("source: retries saved wrong answers and keeps their first-pass grade", async ({ page }) => {
  const email = `${randomUUID()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu").fill(randomUUID());
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await page.waitForURL("/learn");
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  try {
    await page.goto(lessonPath);
    await expect(page.getByTestId("lesson-intro")).toBeVisible();
    const attempt = await db.lessonAttempt.findFirstOrThrow({ where: { userId: user.id } });
    const keys = (attempt.exercises as unknown as { keys: ExerciseKey[] }).keys;
    const answers = Object.fromEntries(keys.map((key, index) => [index, {
      answer: index === 0 ? "wrong" : key.type === "matching" ? key.pairs : key.correct,
      correct: index !== 0,
    }]));
    await db.lessonAttempt.update({ where: { id: attempt.id }, data: { answers } });
    await page.goto(`${lessonPath}?attempt=${attempt.id}`);
    await expect(page.getByTestId("lesson-quiz")).toHaveAttribute("data-index", "0");
    const first = keys[0]!;
    if (first.type === "matching") {
      for (const [left, right] of Object.entries(first.pairs)) {
        await page.locator(`[data-left="${left}"]`).click();
        await page.locator(`[data-right="${right}"]`).click();
      }
    } else {
      await page.locator(`[data-option="${first.correct}"]`).click();
    }
    await page.getByTestId("check").click();
    await expect(page.getByTestId("feedback")).toHaveAttribute("data-correct", "true");
    await page.getByTestId("continue").click();
    await expect(page.getByTestId("lesson-result")).toContainText("9/10");
    await expect.poll(async () => (await db.lessonAttempt.findUniqueOrThrow({ where: { id: attempt.id } })).completedAt).not.toBeNull();
    expect((await db.lessonAttempt.findUniqueOrThrow({ where: { id: attempt.id } })).answers).toEqual(answers);
  } finally {
    await db.user.delete({ where: { id: user.id } });
  }
});
