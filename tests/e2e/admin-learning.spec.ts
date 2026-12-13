import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { expect, test, type Page } from "@playwright/test";
import { Rating, State } from "ts-fsrs";

const db = new PrismaClient();
const id = randomUUID();
const unitId = `admin-learning-${id}`;
const lessonId = `${unitId}-l1`;
const editor = `/admin/learning/${lessonId}`;
const level = 4;
const adminEmail = `learning-admin-${id}@example.test`;
const learnerEmail = `learning-user-${id}@example.test`;
const password = "local-e2e-password";
let learnerId: string;
let attemptId: string;
let firstTermId: string;
let secondTermId: string;

test.beforeAll(async () => {
  const [last, terms, hash] = await Promise.all([
    db.lesson.aggregate({ _max: { pathOrder: true } }),
    db.hskTerm.findMany({ where: { level }, orderBy: { id: "asc" }, take: 4 }),
    bcrypt.hash(password, 10),
  ]);
  firstTermId = terms[0]!.id;
  secondTermId = terms[1]!.id;
  await db.unit.create({
    data: {
      id: unitId, level, index: 999,
      lessons: { create: {
        id: lessonId, index: 1, pathOrder: last._max.pathOrder! + 1,
        words: { createMany: { data: terms.map((term, position) => ({ hskTermId: term.id, position })) } },
      } },
    },
  });
  await db.user.create({ data: { email: adminEmail, passwordHash: hash, name: "Learning Admin", role: "ADMIN" } });
  const learner = await db.user.create({ data: { email: learnerEmail, passwordHash: hash, name: "Learning User" } });
  learnerId = learner.id;
  const attempt = await db.lessonAttempt.create({
    data: {
      userId: learnerId, lessonId, total: 1,
      exercises: { exercises: [{ index: 0, type: "mc_meaning", options: [], prompt: {} }], keys: [{ type: "mc_meaning", correct: terms[0]!.wordId, wordIds: [terms[0]!.wordId] }] },
      answers: { 0: { answer: terms[0]!.wordId, correct: true } },
    },
  });
  attemptId = attempt.id;
  await db.lessonProgress.create({ data: { userId: learnerId, lessonId, status: "unlocked", attempts: 1 } });
  const now = new Date();
  const card = await db.reviewCard.create({ data: {
    userId: learnerId, wordId: terms[0]!.wordId, state: State.Review, origin: "saved", due: now,
  } });
  await db.reviewLog.createMany({
    data: [Rating.Good, Rating.Again].map((rating) => ({
      userId: learnerId, cardId: card.id, rating, state: State.Review, due: now,
      stability: 1, difficulty: 1, elapsedDays: 1, scheduledDays: 1, reviewedAt: now,
    })),
  });
});

test.afterAll(async () => {
  await db.adminAuditLog.deleteMany({ where: { targetId: lessonId } });
  await db.user.deleteMany({ where: { email: { in: [adminEmail, learnerEmail] } } });
  await db.unit.deleteMany({ where: { id: unitId } });
  await db.$disconnect();
});

async function signIn(page: Page, baseURL: string, email: string, route: string) {
  await page.context().addCookies([{ name: "locale", value: "en", url: baseURL }]);
  await page.goto("/admin");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await page.goto(route);
}

test("edits ordered terms, previews the saved lesson, and preserves learner records on rebuild", async ({ page, baseURL }) => {
  await signIn(page, baseURL!, adminEmail, "/admin/learning");
  await expect(page.getByRole("heading", { name: "Learning path & lessons" })).toBeVisible();
  expect(await (await page.request.get("/api/path")).text()).toContain(lessonId);
  const unit = page.locator("details").filter({ hasText: "HSK 4 · Unit 999" });
  await unit.locator("summary").click();
  await unit.getByRole("link", { name: "Edit lesson" }).click();
  await expect(page.getByText("Exercise preview", { exact: true })).toBeVisible();
  await page.getByLabel("Editorial title").fill("Reviewed lessons");
  await page.getByRole("button", { name: /^Move .* down$/ }).first().click();
  await page.getByRole("button", { name: /^Remove / }).last().click();
  await page.getByLabel("Find a term in this level").fill(firstTermId);
  await expect(page.getByText("No more matching terms.")).toBeVisible();
  const added = await db.hskTerm.findFirstOrThrow({ where: { level, lessonWords: { none: { lessonId } } }, orderBy: { id: "asc" } });
  await page.getByLabel("Find a term in this level").fill(added.id);
  await page.getByLabel("Find a term in this level").press("Enter");
  await page.getByRole("button", { name: /^Add / }).first().click();
  await page.getByRole("combobox", { name: "Publication status" }).click();
  await page.getByRole("option", { name: "Unpublished", exact: true }).click();
  await page.getByRole("button", { name: "Save lesson" }).click();
  await expect(page.getByRole("status")).toContainText("Saved.");
  const snapshot = await db.lesson.findUniqueOrThrow({
    where: { id: lessonId }, include: { words: { orderBy: { position: "asc" } }, attempts: true, progress: true },
  });
  expect(snapshot).toMatchObject({ title: "Reviewed lessons", published: false });
  expect(snapshot.words.map((word) => word.hskTermId)).toMatchObject([secondTermId, firstTermId, expect.any(String), added.id]);
  expect(snapshot.attempts).toMatchObject([{ id: attemptId }]);
  expect(snapshot.progress).toHaveLength(1);
  expect(execFileSync("pnpm", ["db:path"], { encoding: "utf8" })).toContain("Existing path preserved; no changes made.");
  expect(await db.lesson.findUnique({
    where: { id: lessonId }, include: { words: { orderBy: { position: "asc" } }, attempts: true, progress: true },
  })).toEqual(snapshot);
  expect(await db.adminAuditLog.count({ where: { targetId: lessonId } })).toBe(1);
  expect(await db.adminAuditLog.findFirst({ where: { targetId: lessonId } })).toMatchObject({
    action: "learning.lesson.update", metadata: { changedFields: ["title", "published", "words"], published: false },
  });
  const learner = await page.context().browser()!.newContext({ baseURL });
  try {
    const tab = await learner.newPage();
    await signIn(tab, baseURL!, learnerEmail, editor);
    await expect(tab).toHaveURL(/\/admin\/access-denied$/);
    await tab.goto("/admin/games");
    await expect(tab).toHaveURL(/\/admin\/access-denied$/);
    const publicPath = await tab.request.get("/api/path");
    expect(publicPath.status()).toBe(200);
    expect(await publicPath.text()).not.toContain(lessonId);
    expect((await tab.request.post(`/api/lessons/${lessonId}/start`)).status()).toBe(404);
    expect((await tab.request.get(`/api/lessons/${lessonId}/attempts/${attemptId}`)).status()).toBe(200);
  } finally {
    await learner.close();
  }
  await page.getByRole("combobox", { name: "Publication status" }).click();
  await page.getByRole("option", { name: "Published", exact: true }).click();
  await page.getByRole("button", { name: "Save lesson" }).click();
  await expect(page.getByRole("status")).toContainText("Saved.");
  expect((await db.lesson.findUnique({ where: { id: lessonId } }))?.published).toBe(true);
  await page.goto("/admin/audit?action=learning.lesson.update");
  const auditRow = page.getByRole("row").filter({ hasText: lessonId }).first();
  await expect(auditRow.getByText("Updated lesson", { exact: true })).toBeVisible();
  await expect(auditRow.getByText("Lesson", { exact: true })).toBeVisible();
});

test("renders recorded game and SRS usage and captures all three module pages at desktop and 390px", async ({ page, baseURL }) => {
  await signIn(page, baseURL!, adminEmail, "/admin/games");
  await expect(page.getByRole("heading", { name: "Games & SRS" })).toBeVisible();
  const row = page.getByRole("row", { name: /^Choose a meaning / });
  for (const index of [1, 2, 3]) await expect(row.getByRole("cell").nth(index)).toHaveText(/[1-9]/);
  const reviews = page.getByText(/reviews logged all time/);
  await expect(reviews).toBeVisible();
  expect(Number((await reviews.innerText()).match(/^[\d,]+/)?.[0].replaceAll(",", ""))).toBeGreaterThanOrEqual(2);
  await expect(page.locator(".recharts-line-dot")).toBeVisible();
  for (const [width, height, suffix] of [[1440, 1000, "desktop"], [390, 844, "390"]] as const) {
    await page.setViewportSize({ width, height });
    for (const [route, heading, name] of [
      ["/admin/games", "Games & SRS", "games"],
      ["/admin/learning", "Learning path & lessons", "learning"],
      ["/admin/learning/hsk1-u1-l1", "Edit lesson 1", "learning-editor"],
    ]) {
      await page.goto(route!);
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
      if (name === "games") await expect(page.locator(".recharts-line-dot").first()).toBeVisible();
      expect(await page.locator("body").evaluate((body) => body.scrollWidth)).toBeLessThanOrEqual(width);
      const dir = process.env.ADMIN_SCREENSHOT_DIR;
      if (dir) await page.screenshot({ path: path.join(dir, `admin-${name}-${suffix}.png`), fullPage: true, animations: "disabled" });
    }
  }
});
