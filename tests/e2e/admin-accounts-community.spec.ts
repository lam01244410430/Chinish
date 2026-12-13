import { randomUUID } from "node:crypto";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { expect, test, type Page } from "@playwright/test";

const db = new PrismaClient();
const stamp = randomUUID().slice(0, 8);
const adminEmail = `accounts-admin-${stamp}@example.test`;
const learnerEmail = `accounts-learner-${stamp}@example.test`;
const captureDir = process.env.ADMIN_SCREENSHOT_DIR;
const password = "local-e2e-password";
const batch = "Vocabulary feedback";
let adminId: string;
let learnerId: string;
let items: { id: string; body: string }[];
let wordId: string;

test.beforeAll(async () => {
  const passwordHash = await bcrypt.hash(password, 10);
  const [admin, learner] = await db.$transaction([
    db.user.create({ data: { email: adminEmail, passwordHash, name: "Accounts Administrator", role: "ADMIN" } }),
    db.user.create({ data: { email: learnerEmail, passwordHash, name: "Mei Tran", showOnLeaderboard: false } }),
  ]);
  adminId = admin.id;
  learnerId = learner.id;
  wordId = (await db.word.findFirstOrThrow({ where: { simplified: "学习" }, select: { id: true } })).id;
  await db.user.createMany({ data: Array.from({ length: 26 }, (_, i) => ({
    email: `page-${stamp}-${String(i).padStart(2, "0")}@example.test`,
    name: `Pagination account ${i}`,
  })) });
  items = await db.wordContribution.createManyAndReturn({
    data: ["我每天学习汉语。", "她正在学习新的词语。"].map((body) => ({
      wordId, authorId: learnerId, requestId: randomUUID(), kind: "EXAMPLE", body, sourceNote: batch,
    })),
    select: { id: true, body: true },
  });
  await db.wordContributionReaction.create({ data: { userId: adminId, contributionId: items[0]!.id, kind: "LIKE" } });
});

test.afterAll(async () => {
  await db.adminAuditLog.deleteMany({
    where: { OR: [{ actorId: adminId }, { targetId: { in: [learnerId, ...(items ?? []).map(({ id }) => id)].filter(Boolean) } }] },
  });
  await db.user.deleteMany({
    where: { OR: [{ email: { in: [adminEmail, learnerEmail] } }, { email: { startsWith: `page-${stamp}-` } }] },
  });
  await db.$disconnect();
});

async function english(page: Page, baseURL: string) {
  await page.context().addCookies([{ name: "locale", value: "en", url: baseURL }]);
}

async function signIn(page: Page, email: string, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
}

async function screenshot(page: Page, name: string) {
  if (!captureDir) return;
  await page.screenshot({ path: path.join(captureDir, `accounts-${name}-desktop.png`), fullPage: true, animations: "disabled" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("h1")).toBeVisible();
  expect(await page.locator("body").evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: path.join(captureDir, `accounts-${name}-390.png`), fullPage: true, animations: "disabled" });
  await page.setViewportSize({ width: 1440, height: 900 });
}

test("find users and manage role, suspension, reactivation, and all sessions", async ({ page, browser, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await english(page, baseURL!);
  const learner = await browser.newPage({ baseURL });
  try {
    await english(learner, baseURL!);
    await signIn(learner, learnerEmail, "/admin/users");
    await expect(learner).toHaveURL(/\/admin\/access-denied$/);
    expect((await learner.request.get("/api/progress")).status()).toBe(200);
    const resume = await learner.context().storageState();

    await signIn(page, adminEmail, "/admin/users");
    await expect(page.getByRole("heading", { name: "Users & roles" })).toBeVisible();
    await page.getByLabel("Search by name, email, or ID").fill(`page-${stamp}-`);
    await page.getByLabel("Stored role").selectOption("USER");
    await page.getByLabel("Account status").selectOption("ACTIVE");
    await page.getByLabel("Sort by").selectOption("email");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(page.getByRole("table").getByRole("row").nth(1)).toContainText(`page-${stamp}-00`);
    await page.getByRole("link", { name: "Next" }).click();
    await expect(page.getByRole("table").getByRole("row")).toHaveCount(2);
    await expect(page.getByRole("table")).toContainText(`page-${stamp}-25`);
    await page.getByRole("link", { name: "Clear filters" }).click();
    await expect(page).toHaveURL(/\/admin\/users$/);
    await expect(page.getByLabel("Search by name, email, or ID")).toHaveValue("");
    await page.getByLabel("Search by name, email, or ID").fill(learnerEmail);
    await page.getByRole("button", { name: "Apply filters" }).click();
    const matches = page.getByRole("table", { name: "User accounts" });
    await expect(matches.getByRole("row")).toHaveCount(2);
    await expect(matches).toContainText(learnerEmail);
    await screenshot(page, "users");
    await matches.getByRole("link", { name: "Mei Tran" }).click();
    await expect(page.getByRole("heading", { name: "Mei Tran" })).toBeVisible();
    await expect(page.getByText("Exam attempts started")).toBeVisible();
    await expect(page.getByText("Recorded reviews")).toBeVisible();
    await expect(page.getByText("Lesson attempts completed")).toBeVisible();
    await screenshot(page, "user-detail");

    await page.getByLabel("Stored role").selectOption("MODERATOR");
    await page.getByRole("button", { name: "Save role" }).click();
    await expect(page.getByRole("status")).toHaveText("Account updated.");
    await learner.goto("/admin/community");
    await expect(learner.getByRole("heading", { name: "Review contributions" })).toBeVisible();
    await learner.goto(`/admin/users/${learnerId}`);
    await expect(learner).toHaveURL(/\/admin\/access-denied$/);

    await page.getByRole("button", { name: "Suspend account" }).click();
    await page.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(page.getByText("Suspended", { exact: true })).toBeVisible();
    expect((await learner.request.get("/api/progress")).status()).toBe(401);
    await signIn(learner, learnerEmail, "/dashboard");
    await expect(learner.getByRole("alert")).toBeVisible();

    await page.getByRole("button", { name: "Reactivate account" }).click();
    await page.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(page.getByText("Active", { exact: true })).toBeVisible();
    const oldSession = await browser.newContext({ storageState: resume });
    try {
      expect((await oldSession.request.get(`${baseURL}/api/progress`)).status()).toBe(401);
    } finally {
      await oldSession.close();
    }
    await signIn(learner, learnerEmail, "/dashboard");
    await expect(learner).toHaveURL(/\/dashboard$/);
    expect((await learner.request.get("/api/progress")).status()).toBe(200);
    await page.getByRole("button", { name: "Force sign-out" }).click();
    const [signOutResponse] = await Promise.all([
      page.waitForResponse((response) =>
        new URL(response.url()).pathname === `/admin/users/${learnerId}` &&
        response.request().method() === "POST" &&
        Boolean(response.request().headers()["next-action"])),
      page.getByRole("button", { name: "Confirm", exact: true }).click(),
    ]);
    await signOutResponse.finished();
    await expect(page.getByRole("status")).toHaveText("Account updated.");
    expect((await learner.request.get("/api/progress")).status()).toBe(401);
    expect((await db.adminAuditLog.findMany({ where: { actorId: adminId, targetId: learnerId }, select: { action: true } })).map((row) => row.action).sort())
      .toEqual(["users.role", "users.signout", "users.status", "users.status"]);
  } finally {
    await learner.close();
  }
});

test("filter, bulk-approve, hide, restore, and read moderator history", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await english(page, baseURL!);
  await signIn(page, adminEmail, "/admin/community");
  await expect(page.getByRole("heading", { name: "Review contributions" })).toBeVisible();
  await page.getByLabel("Search by word, content, or ID").fill("学习");
  await page.getByLabel("Author name, email, or ID").fill(learnerEmail);
  await page.getByLabel("Contribution type").selectOption("EXAMPLE");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.locator("article")).toHaveCount(2);
  await expect(page.getByText("Likes: 1", { exact: true })).toBeVisible();
  await screenshot(page, "community");
  await page.getByRole("checkbox", { name: "Select this page" }).check();
  await page.getByRole("button", { name: "Approve selected" }).click();
  await expect(page.getByText("No contributions in this queue.")).toBeVisible();
  await page.getByRole("link", { name: "Approved", exact: true }).click();
  const featured = items[0]!;
  const item = page.locator("article", { hasText: featured.body });
  await expect(item.getByText(/Last reviewed by Accounts Administrator/)).toBeVisible();
  await item.getByRole("button", { name: "Hide", exact: true }).click();
  await expect(item).toHaveCount(0);
  await page.getByRole("link", { name: "Hidden", exact: true }).click();
  await item.getByRole("button", { name: "Restore visibility" }).click();
  await expect(item).toHaveCount(0);
  await page.getByRole("link", { name: "Approved", exact: true }).click();
  await item.getByRole("link", { name: "Review history" }).click();
  const table = page.getByRole("table", { name: "Review history" });
  await expect(table.getByRole("row")).toHaveCount(4);
  await expect(table.getByText("Accounts Administrator", { exact: true })).toHaveCount(3);
  const publicResponse = await page.request.get(`/api/words/${wordId}/contributions`);
  expect((await publicResponse.json()).items).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: featured.id, author: { name: "Mei Tran", image: null } }),
  ]));

  const { id: reopenedId } = await db.wordContribution.create({
    data: { wordId, authorId: learnerId, requestId: randomUUID(), kind: "EXAMPLE", body: "我们正在学习。", sourceNote: batch },
  });
  await page.goto(`/admin/community?q=${reopenedId}`);
  await page.getByRole("button", { name: "Reject", exact: true }).click();
  await expect(page.getByText("No contributions in this queue.")).toBeVisible();
  await page.getByRole("link", { name: "Rejected", exact: true }).click();
  await page.getByRole("button", { name: "Return to pending", exact: true }).click();
  await expect(page.getByText("No contributions in this queue.")).toBeVisible();
  await page.goto(`/admin/audit?actor=${encodeURIComponent(adminEmail)}&action=community.moderate`);
  const auditRows = page.getByRole("row").filter({ hasText: reopenedId });
  await expect(auditRows.getByText("Returned to pending", { exact: true })).toBeVisible();
  await expect(auditRows.getByText("Rejected", { exact: true })).toBeVisible();
});

test("bulk approval leaves a reply to a hidden parent pending without blocking other contributions", async ({ page, baseURL }) => {
  const prefix = randomUUID();
  const parent = await db.wordContribution.create({
    data: { wordId, authorId: learnerId, requestId: randomUUID(), kind: "COMMENT", body: "Thread root",
      status: "APPROVED", reviewerId: adminId, reviewedAt: new Date() },
  });
  const reply = await db.wordContribution.create({
    data: { wordId, authorId: learnerId, requestId: randomUUID(), kind: "COMMENT", body: `${prefix} reply`, parentId: parent.id },
  });
  const unrelated = await db.wordContribution.create({
    data: { wordId, authorId: learnerId, requestId: randomUUID(), kind: "COMMENT", body: `${prefix} unrelated` },
  });
  await english(page, baseURL!);
  await signIn(page, adminEmail, `/admin/community?status=approved&q=${parent.id}`);
  await page.getByRole("button", { name: "Hide", exact: true }).click();
  await expect(page.getByText("No contributions in this queue.")).toBeVisible();
  await page.goto(`/admin/community?q=${prefix}`);
  await expect(page.locator("article")).toHaveCount(2);
  await page.getByRole("checkbox", { name: "Select this page" }).check();
  await page.getByRole("button", { name: "Approve selected", exact: true }).click();
  await expect(page.locator("article", { hasText: unrelated.body })).toHaveCount(0);
  const blocked = page.locator("article", { hasText: reply.body });
  await expect(blocked.getByText("Approve the parent contribution before approving this reply.")).toBeVisible();
  await expect(page.getByText("Approval skips 1 selected reply whose parent is not approved.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve selected", exact: true })).toBeDisabled();
  await expect(blocked.getByRole("button", { name: "Approve", exact: true })).toBeDisabled();
  await expect(blocked.getByRole("button", { name: "Reject", exact: true })).toBeEnabled();
  expect(await db.wordContribution.findUnique({ where: { id: reply.id }, select: { status: true } })).toEqual({ status: "PENDING" });
  expect(await db.wordContribution.findUnique({ where: { id: unrelated.id }, select: { status: true } })).toEqual({ status: "APPROVED" });
});

test("bulk restoration skips blocked replies unless their parent is selected too", async ({ page, baseURL }) => {
  const prefix = randomUUID();
  const hidden = { wordId, authorId: learnerId, kind: "COMMENT", status: "HIDDEN", reviewerId: adminId, reviewedAt: new Date() } as const;
  const parent = await db.wordContribution.create({
    data: { ...hidden, requestId: randomUUID(), body: `${prefix} root` },
  });
  const [reply, unrelated] = await Promise.all([
    db.wordContribution.create({
      data: { ...hidden, requestId: randomUUID(), body: `${prefix} candidate reply`, parentId: parent.id },
    }),
    db.wordContribution.create({
      data: { ...hidden, requestId: randomUUID(), body: `${prefix} candidate unrelated` },
    }),
  ]);
  await english(page, baseURL!);
  await signIn(page, adminEmail, `/admin/community?status=hidden&q=${prefix}%20candidate`);
  await expect(page.locator("article")).toHaveCount(2);
  const blocked = page.locator("article", { hasText: reply.body });
  await expect(blocked.getByRole("button", { name: "Restore visibility", exact: true })).toBeDisabled();
  await page.getByRole("checkbox", { name: "Select this page" }).check();
  await expect(page.getByText("Restoration skips 1 selected reply whose parent is not visible or selected for restoration.")).toBeVisible();
  await page.getByRole("button", { name: "Restore visibility selected", exact: true }).click();
  await expect(page.locator("article", { hasText: unrelated.body })).toHaveCount(0);
  await expect(blocked).toBeVisible();

  await page.goto(`/admin/community?status=hidden&q=${prefix}`);
  await expect(page.locator("article")).toHaveCount(2);
  await page.getByRole("checkbox", { name: "Select this page" }).check();
  await page.getByRole("button", { name: "Restore visibility selected", exact: true }).click();
  await expect(page.locator("article")).toHaveCount(0);
  expect(await db.wordContribution.count({
    where: { id: { in: [parent.id, reply.id, unrelated.id] }, status: "APPROVED" },
  })).toBe(3);
});
