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
      await restored.getByTestId("lesson-resume-submit").click();
      await expect(restored.getByTestId("lesson-result")).toHaveAttribute("data-passed", "true");
      await expect.poll(async () => (await db.lessonAttempt.findUniqueOrThrow({ where: { id: attempt.id } })).completedAt).not.toBeNull();
      await restored.reload();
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
