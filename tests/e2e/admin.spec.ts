import { randomUUID } from "node:crypto";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { expect, test, type Page } from "@playwright/test";

const db = new PrismaClient();
const runId = randomUUID();
const adminEmail = `admin-${runId}@example.test`;
const learnerEmail = `learner-${runId}@example.test`;
const password = "local-e2e-password";
const captureDir = process.env.ADMIN_SCREENSHOT_DIR;
let adminId: string;

test.beforeAll(async () => {
  const passwordHash = await bcrypt.hash(password, 10);
  const [admin] = await db.$transaction([
    db.user.create({ data: { email: adminEmail, passwordHash, name: "Test Admin", role: "ADMIN" } }),
    db.user.create({ data: { email: learnerEmail, passwordHash, name: "Test Learner" } }),
  ]);
  adminId = admin.id;
  await db.adminAuditLog.create({ data: { actorId: adminId, action: "community.moderate", targetType: "contribution", targetId: runId, metadata: { decision: "REJECTED", internal: "not exposed" } } });
});

test.afterAll(async () => {
  await db.adminAuditLog.deleteMany({ where: { targetId: runId } });
  await db.user.deleteMany({ where: { email: { in: [adminEmail, learnerEmail] } } });
  await db.$disconnect();
});

async function enableEnglish(page: Page, baseURL: string) {
  await page.context().addCookies([{ name: "locale", value: "en", url: baseURL }]);
}

async function signIn(page: Page, email: string) {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
}

async function capture(page: Page, file: string, fullPage = true) {
  if (captureDir) await page.screenshot({ path: path.join(captureDir, file), fullPage, animations: "disabled" });
}

test("guests and ordinary accounts cannot access admin data", async ({ page, baseURL }) => {
  await enableEnglish(page, baseURL!);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin/);
  expect((await page.request.get("/api/admin/audit")).status()).toBe(401);
  await signIn(page, learnerEmail);
  await expect(page).toHaveURL(/\/admin\/access-denied$/);
  await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();
  expect((await page.request.get("/api/admin/audit")).status()).toBe(403);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("an admin sees real overview data, navigation, audit filters, and the desktop paid placeholder", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await enableEnglish(page, baseURL!);
  await page.goto("/admin");
  await signIn(page, adminEmail);
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await expect(page.getByTestId("admin-kpi-words")).toContainText(/[1-9]/);
  await expect(page.locator(".recharts-area")).toBeVisible();
  await capture(page, "admin-overview-desktop.png");
  const nav = page.getByRole("navigation", { name: "Admin navigation" });
  await expect(nav.getByRole("link")).toHaveCount(13);
  await page.getByRole("button", { name: "Toggle sidebar" }).click();
  await expect(page.locator('[data-slot="sidebar"][data-state="collapsed"]')).toBeVisible();
  await page.getByRole("button", { name: "Toggle sidebar" }).click();
  await nav.getByRole("link", { name: "Dictionary", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Dictionary", exact: true })).toBeVisible();
  await expect(page.getByRole("table", { name: "Dictionary entries" })).toBeVisible();
  await nav.getByRole("link", { name: "Audit log", exact: true }).click();
  await page.getByLabel("Actor", { exact: true }).fill(adminEmail);
  await page.getByLabel("Action", { exact: true }).fill("community.moderate");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByRole("table", { name: "Administrative actions" })).toContainText(runId);
  await expect(page.getByRole("row").filter({ hasText: runId }).getByText("Rejected", { exact: true })).toBeVisible();
  await page.getByLabel("From date").fill("2000-01-01");
  await page.getByLabel("To date").fill("2000-12-31");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByRole("table")).toContainText("No matching actions.");
  const result = await page.request.get("/api/admin/audit", { params: { actor: adminEmail, action: "community.moderate" } });
  expect(result.status()).toBe(200);
  const audit = await result.json();
  expect(audit).toMatchObject({ rows: [{ targetId: runId, moderationDecision: "REJECTED" }], hasNext: false });
  expect(audit.rows[0]).not.toHaveProperty("metadata");
  await nav.getByRole("link", { name: "Paid Coming soon" }).click();
  await expect(page.getByRole("heading", { name: "Payments are not available yet" })).toBeVisible();
  await expect(page.getByRole("button", { name: /buy|checkout/i })).toHaveCount(0);
  await capture(page, "admin-paid-desktop.png");
});

test("390px layout shows the mobile menu and paid placeholder with admin-only theme", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enableEnglish(page, baseURL!);
  await page.goto("/admin");
  await signIn(page, adminEmail);
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await expect(page.locator(".recharts-area")).toBeVisible();
  await capture(page, "admin-overview-390.png");
  await page.getByRole("button", { name: "Toggle sidebar" }).click();
  const nav = page.getByRole("navigation", { name: "Admin navigation" });
  await expect(nav).toBeVisible();
  await capture(page, "admin-sidebar-390.png", false);
  await nav.getByRole("link", { name: "Paid Coming soon" }).click();
  await expect(nav).toBeHidden();
  await expect(page.getByRole("heading", { name: "Payments are not available yet" })).toBeVisible();
  await capture(page, "admin-paid-390.png");
  await page.getByRole("button", { name: "Use dark theme" }).click();
  await expect(page.locator("[data-admin]")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("[data-admin]")).toHaveAttribute("data-theme", "dark");
  await page.goto("/dashboard");
  await expect(page.locator("[data-admin]")).toHaveCount(0);
});
