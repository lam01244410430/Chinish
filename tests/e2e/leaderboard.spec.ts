import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { expect, test, type Page } from "@playwright/test";
import vi from "../../messages/vi.json";

const db = new PrismaClient();
const prefix = `e2e-leaderboard-${Date.now()}-`;
const demoId = `${prefix}demo`;
const observerId = `${prefix}observer`;
const demoName = `${prefix}Demo`;
const observerEmail = `${prefix}observer@example.com`;
const password = randomBytes(18).toString("base64url");

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL!);
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("Leaderboard browser fixtures require a local test database");
  }
  const passwordHash = await bcrypt.hash(password, 10);
  await db.user.createMany({ data: [
    { id: demoId, email: "demo@chinish.app", name: demoName, passwordHash, showOnLeaderboard: true },
    { id: observerId, email: observerEmail, name: "Leaderboard observer", passwordHash },
    ...Array.from({ length: 55 }, (_, i) => ({ id: `${prefix}${i}`, email: `${prefix}${i}@example.com`, name: `Learner ${i}`, showOnLeaderboard: true })),
  ] });
  const now = new Date();
  await db.userProgress.createMany({ data: [
    { userId: demoId, xp: 100000, streakCurrent: 3, lastActiveUtcDate: now },
    ...Array.from({ length: 55 }, (_, i) => ({ userId: `${prefix}${i}`, xp: 100 + i, streakCurrent: 1, lastActiveUtcDate: now })),
  ] });
  await db.lessonAttempt.create({ data: { userId: demoId, lessonId: "hsk1-u1-l1", exercises: {}, total: 10, xpEarned: 30, completedAt: now } });
});

test.afterAll(async () => {
  await db.user.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.$disconnect();
});

async function login(page: Page, email: string) {
  await page.goto("/login?next=/leaderboard");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  // The login URL itself (/login?next=/leaderboard) ends with "/leaderboard",
  // so a plain /\/leaderboard$/ match passes before auth completes and the
  // next goto races the in-flight sign-in POST (no session cookie yet).
  // Wait for the real leaderboard page instead.
  await expect(page).toHaveURL((url) => url.pathname === "/leaderboard");
  await expect(page.getByRole("heading", { name: "Xếp hạng" })).toBeVisible();
}

for (const mobile of [false, true]) {
  test(`leaderboard commits 12 consecutive tab transitions on ${mobile ? "mobile" : "desktop"}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL,
      locale: "vi-VN",
      viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 768 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    try {
      const page = await context.newPage();
      await login(page, "demo@chinish.app");
      const tabs = page.getByRole("navigation", { name: vi.leaderboard.tabs });
      const documentRequests: string[] = [];
      page.on("request", (request) => {
        if (request.isNavigationRequest() && request.resourceType() === "document") documentRequests.push(request.url());
      });
      for (let i = 0; i < 4; i++) {
        for (const metric of ["today", "streak", "total"] as const) {
          const link = tabs.getByRole("link", { name: vi.leaderboard[metric], exact: true });
          if (mobile) await link.tap();
          else await link.click();
          await expect(page).toHaveURL((url) => url.pathname === "/leaderboard" && url.searchParams.get("tab") === metric);
          await expect(link).toHaveAttribute("aria-current", "page");
          await expect(page.getByTestId("leaderboard-table").locator("caption")).toHaveText(vi.leaderboard.top50.replace("{metric}", vi.leaderboard[metric]));
        }
      }
      expect(documentRequests).toEqual([]);
    } finally {
      await context.close();
    }
  });
}

test("local demo: three tabs, highlighted self, warm-cache privacy and mobile", async ({ page, browser }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await login(page, "demo@chinish.app");
  await expect(page.getByRole("navigation", { name: vi.nav.main }).getByRole("link", { name: "Xếp hạng" })).toBeVisible();
  for (const label of ["XP tổng", "XP hôm nay", "Chuỗi ngày"]) {
    await page.getByRole("link", { name: label, exact: true }).click();
    await expect(page.getByTestId("leaderboard-self")).toContainText(demoName);
    const selfRow = page.locator('tr[data-self="true"]');
    await expect(selfRow).toContainText(demoName);
    const rank = (await selfRow.locator("td").first().innerText()).trim();
    await expect(page.getByTestId("leaderboard-self")).toHaveAttribute("aria-label", `Hạng của bạn: #${rank}`);
    await expect(page.getByTestId("leaderboard-table").locator("tbody tr")).toHaveCount(50);
  }
  await expect(page.getByLabel("Huy hiệu hạng 1", { exact: true })).toBeVisible();
  await page.goto("/dashboard");
  await page.getByRole("main").getByRole("link", { name: "Xếp hạng" }).click();

  const context = await browser.newContext({ baseURL: new URL(page.url()).origin, locale: "vi-VN" });
  const observer = await context.newPage();
  try {
    await login(observer, observerEmail);
    // Warm every shared board before changing privacy.
    for (const metric of ["total", "today", "streak"]) {
      await observer.goto(`/leaderboard?tab=${metric}`);
      await expect(observer.getByTestId("leaderboard-table")).toContainText(demoName);
    }
    await observer.goto("/leaderboard?tab=total");
    const ownRank = await observer.getByTestId("leaderboard-self").textContent();
    expect(Number(ownRank?.match(/#(\d+)/)?.[1])).toBeGreaterThan(50);
    await expect(observer.locator('tr[data-self="true"]')).toHaveCount(0);

    await page.goto("/profile");
    const checkbox = page.getByRole("checkbox", { name: "Hiện tên tôi trên bảng xếp hạng" });
    await expect(checkbox).toBeChecked();
    await checkbox.uncheck();
    await expect(checkbox).toBeEnabled();
    await page.reload();
    await expect(checkbox).not.toBeChecked();
    for (const metric of ["total", "today", "streak"]) {
      await page.goto(`/leaderboard?tab=${metric}`);
      await expect(page.getByTestId("leaderboard-self")).toContainText(demoName);
      await expect(page.getByTestId("leaderboard-self")).toContainText("Bạn đang ẩn tên");
      await observer.goto(`/leaderboard?tab=${metric}`);
      await expect(observer.getByTestId("leaderboard-table")).not.toContainText(demoName);
      await expect(observer.getByTestId("leaderboard-table")).not.toContainText("@example.com");
      await expect(observer.getByTestId("leaderboard-table").locator("tbody tr")).toHaveCount(50);
    }
    await page.goto("/profile");
    await checkbox.check();
    await expect(checkbox).toBeEnabled();
    await observer.goto("/leaderboard?tab=total");
    await expect(observer.getByTestId("leaderboard-table")).toContainText(demoName);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/leaderboard");
    await expect(page.getByTestId("leaderboard-self")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: "test-results/leaderboard-mobile.png", fullPage: true });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.screenshot({ path: "test-results/leaderboard-desktop.png", fullPage: true });
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
