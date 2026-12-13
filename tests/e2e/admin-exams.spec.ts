import { randomUUID } from "node:crypto";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { expect, test, type Page } from "@playwright/test";

const db = new PrismaClient();
const runId = randomUUID();
const adminEmail = `exams-admin-${runId}@example.test`;
const learnerEmail = `exams-learner-${runId}@example.test`;
const password = "local-e2e-password";
const paperId = "hsk3-6";
const secretAnswer = "DO_NOT_SEND_ANSWER_KEY";
const captureDir = process.env.ADMIN_EXAMS_SCREENSHOT_DIR;
let adminId: string;
let attemptId: string;

test.beforeAll(async () => {
  const passwordHash = await bcrypt.hash(password, 10);
  const [admin, learner] = await db.$transaction([
    db.user.create({ data: { email: adminEmail, passwordHash, name: "Exam Support", role: "ADMIN" } }),
    db.user.create({ data: { email: learnerEmail, passwordHash, name: "Sample Learner" } }),
  ]);
  adminId = admin.id;
  const now = new Date();
  const paper = { sections: [{ kind: "listening", minutes: 120, items: [{ number: 1 }, { number: 2 }] }] };
  const base = { userId: learner.id, standard: "2.0", level: 6, paper, keys: { 1: secretAnswer, 2: "B" }, answers: { 1: "A" } };
  const [attempt] = await db.$transaction([
    db.examAttempt.create({ data: base }),
    db.examAttempt.create({ data: {
      ...base, startedAt: new Date(now.getTime() - 60_000), submittedAt: now,
      result: [{ kind: "listening", correct: 1, total: 2, ungraded: 0 }],
    } }),
    db.examAttempt.create({ data: { ...base, origin: "official" } }),
  ]);
  attemptId = attempt.id;
});

test.afterAll(async () => {
  await db.officialPaperOverride.deleteMany({ where: { paperId } });
  await db.adminAuditLog.deleteMany({ where: { actorId: adminId } });
  await db.user.deleteMany({ where: { email: { in: [adminEmail, learnerEmail] } } });
  await db.$disconnect();
});

async function login(page: Page, email: string, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
}

async function capture(page: Page, name: string) {
  if (captureDir) await page.screenshot({ path: path.join(captureDir, name), fullPage: true, animations: "disabled" });
}

test("learner cannot access exam support or receive keys before submission", async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "locale", value: "en", url: baseURL! }]);
  const detail = `/admin/exams/attempts/${attemptId}`;
  await page.goto(detail);
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin/);
  await login(page, learnerEmail, detail);
  await expect(page).toHaveURL(/\/admin\/access-denied$/);
  await page.goto("/admin/exams/official");
  await expect(page).toHaveURL(/\/admin\/access-denied$/);
  const result = await page.request.get(`/api/exams/${attemptId}`);
  expect(result.status()).toBe(200);
  expect(await result.text()).not.toContain(secretAnswer);
  expect((await page.request.get("/api/official/hsk3-1/after-01.png")).status()).toBe(403);
});

test("admin sees real generated statistics, support detail, and auditable paper controls", async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "locale", value: "en", url: baseURL! }]);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await login(page, adminEmail, "/admin/exams");
  await expect(page.getByRole("heading", { name: "Exams & official papers" })).toBeVisible();
  await page.getByRole("combobox", { name: "HSK version", exact: true }).selectOption("2.0");
  await page.getByRole("combobox", { name: "Level", exact: true }).selectOption("6");
  await page.getByRole("button", { name: "Apply filters" }).click();
  const attempts = page.getByRole("table", { name: "Generated attempts" });
  await expect(attempts.getByRole("row")).toHaveCount(3);
  await expect(page.getByText("1 scored submission. Percentages use graded questions only.")).toBeVisible();
  await expect(page.getByRole("table", { name: "Completion by HSK version and level" })).toContainText("50%");
  await expect(page.locator(".recharts-bar")).toBeVisible();
  await capture(page, "attempts-desktop.png");
  await page.setViewportSize({ width: 390, height: 844 });
  await capture(page, "attempts-390.png");
  await page.setViewportSize({ width: 1440, height: 1000 });

  await attempts.getByRole("link", { name: attemptId }).click();
  await expect(page.getByRole("heading", { name: "Attempt details" })).toBeVisible();
  await expect(page.getByText("1/2 answered")).toBeVisible();
  expect(await page.content()).not.toContain(secretAnswer);
  await capture(page, "attempt-detail-desktop.png");
  await page.setViewportSize({ width: 390, height: 844 });
  await capture(page, "attempt-detail-390.png");
  await page.setViewportSize({ width: 1440, height: 1000 });

  await page.getByRole("link", { name: "Back to exams" }).click();
  await page.getByRole("link", { name: "Official papers", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Official papers" })).toBeVisible();
  const paper = page.getByRole("button", { name: /^HSK 3\.0 · Level 6/ });
  await paper.click();
  await expect(page.getByText("Protected appendix", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Disable paper" }).click();
  await expect(paper).toContainText("Disabled");
  await expect(page.getByRole("button", { name: "Enable paper" })).toBeVisible();
  const logs = await db.adminAuditLog.findMany({ where: { actorId: adminId, targetId: paperId } });
  expect(logs.map(({ action }) => action)).toEqual(["exams.official.disable"]);
  await page.getByRole("button", { name: "Enable paper" }).click();
  await expect(paper).toContainText("Enabled");
  await paper.click();
  const sample = page.getByRole("button", { name: /^HSK 3\.0 · Level 1/ });
  await sample.click();
  await expect(page.getByText("audio.mp3", { exact: true })).toBeVisible();
  await capture(page, "official-desktop.png");
  await page.setViewportSize({ width: 390, height: 844 });
  await capture(page, "official-390.png");

  await page.goto(`/admin/audit?${new URLSearchParams({ actor: adminEmail, action: "exams.official" })}`);
  const audit = page.getByRole("table", { name: "Administrative actions" });
  for (const action of ["Disabled official paper", "Enabled official paper"]) {
    const row = audit.getByRole("row").filter({ has: page.getByText(action, { exact: true }) });
    await expect(row).toContainText(paperId);
  }
});
