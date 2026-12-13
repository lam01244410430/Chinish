import { randomUUID } from "node:crypto";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { expect, test } from "@playwright/test";

const db = new PrismaClient();
const prefix = randomUUID();
const adminId = `admin-${prefix}`;
const learnerId = `learner-${prefix}`;
const adminEmail = `${adminId}@example.test`;
const learnerEmail = `${learnerId}@example.test`;
const learnerName = "Leaderboard test learner";
const password = "local-e2e-password";
const visibility = "/api/admin/leaderboard/visibility";

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL!);
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Fixtures require a local test database");
  const passwordHash = await bcrypt.hash(password, 10);
  await db.$transaction([
    db.user.create({ data: { id: adminId, email: adminEmail, passwordHash, role: "ADMIN", name: "Test Admin" } }),
    db.user.create({
      data: {
        id: learnerId, email: learnerEmail, passwordHash, name: learnerName, showOnLeaderboard: true,
        progress: { create: { xp: 125, streakCurrent: 2, streakLongest: 2, lastActiveUtcDate: new Date() } },
        examAttempts: { create: { standard: "3.0", level: 3, submittedAt: new Date(), paper: {}, keys: {}, result: [{ correct: 2, total: 3 }] } },
      },
    }),
  ]);
});

test.afterAll(async () => {
  await db.adminAuditLog.deleteMany({ where: { actorId: adminId } });
  await db.user.deleteMany({ where: { id: { in: [adminId, learnerId] } } });
  await db.$disconnect();
});

test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: "locale", value: "en", url: baseURL! }]);
});

test("guests cannot access either section or mutate visibility; learners get forbidden", async ({ page }) => {
  await page.goto("/admin/android");
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin(?:%2Fandroid)?$/);
  await page.goto("/admin/leaderboard");
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin(?:%2Fleaderboard)?$/);
  expect((await page.request.post(visibility, { data: { userId: learnerId, hidden: true } })).status()).toBe(401);
  await page.getByLabel("Email", { exact: true }).fill(learnerEmail);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/access-denied$/);
  expect((await page.request.post(visibility, { data: { userId: learnerId, hidden: true } })).status()).toBe(403);
});

test("an admin can inspect release data, switch boards, and hide/unhide with an audit trail", async ({ page }) => {
  const captureDir = process.env.ADMIN_SCREENSHOT_DIR;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin");
  await page.getByLabel("Email", { exact: true }).fill(adminEmail);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/android");
  await expect(page.getByRole("heading", { name: "Android releases" })).toBeVisible();
  await expect(page.getByText("OTA manifest checks", { exact: true })).toBeVisible();
  await expect(page.getByText("Offline pack manifest", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Android APK workflow" })).toHaveAttribute("href", /github\.com\/.+\/actions\/workflows\/android-apk\.yml$/);
  await expect(page.getByRole("table", { name: "GitHub releases" })).toBeVisible();
  if (captureDir) await page.screenshot({ path: path.join(captureDir, "android-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { name: "Android releases" })).toBeVisible();
  expect(await page.locator("html").evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(390);
  if (captureDir) await page.screenshot({ path: path.join(captureDir, "android-mobile.png"), fullPage: true });

  await page.goto("/admin/leaderboard");
  await expect(page.getByRole("heading", { name: "Leaderboard", exact: true })).toBeVisible();
  await expect(page.getByRole("table", { name: "Total XP" })).toContainText(learnerName);
  expect(await page.locator("html").evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(390);
  if (captureDir) await page.screenshot({ path: path.join(captureDir, "leaderboard-mobile.png"), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  if (captureDir) await page.screenshot({ path: path.join(captureDir, "leaderboard-desktop.png"), fullPage: true });

  for (const tab of ["XP today (UTC)", "Streak", "HSK exam", "Anomalies"]) {
    await page.getByRole("tab", { name: tab, exact: true }).click();
    await expect(page.getByRole("tab", { name: tab, exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel")).toContainText(learnerName);
  }
  expect((await page.request.post(visibility, { data: { userId: learnerId, hidden: "true" } })).status()).toBe(400);
  expect((await page.request.post(visibility, { data: { userId: "missing", hidden: true } })).status()).toBe(404);
  await page.getByRole("button", { name: `Hide ${learnerName} from leaderboards` }).click();
  await expect(page.getByRole("status")).toHaveText("Visibility updated.");
  await page.getByRole("tab", { name: "Hidden users" }).click();
  await expect(page.getByRole("table", { name: "Hidden users" })).toContainText(learnerName);
  await page.getByRole("tab", { name: "Total XP" }).click();
  await expect(page.getByRole("table", { name: "Total XP" })).not.toContainText(learnerName);
  await page.getByRole("tab", { name: "HSK exam" }).click();
  await expect(page.getByRole("table", { name: "Public HSK podium" })).not.toContainText(learnerName);
  await page.getByRole("tab", { name: "Hidden users" }).click();
  await page.getByRole("button", { name: `Unhide ${learnerName} on leaderboards` }).click();
  await expect(page.getByRole("table", { name: "Hidden users" })).not.toContainText(learnerName);
  await page.getByRole("tab", { name: "Total XP" }).click();
  await expect(page.getByRole("table", { name: "Total XP" })).toContainText(learnerName);

  await page.goto("/admin/audit?action=leaderboard.user");
  const audit = page.getByRole("table", { name: "Administrative actions" });
  await expect(audit.getByRole("row").filter({ hasText: learnerId }).filter({ hasText: "Hid user from leaderboards" })).toBeVisible();
  await expect(audit.getByRole("row").filter({ hasText: learnerId }).filter({ hasText: "Unhid user on leaderboards" })).toBeVisible();
});
