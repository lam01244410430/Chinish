import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { expect, test, type Page } from "@playwright/test";

const db = new PrismaClient();
const prefix = `e2e-groups-${Date.now()}`;
const password = randomBytes(12).toString("base64url");
const ownerEmail = `${prefix}-owner@example.com`;
const memberEmail = `${prefix}-member@example.com`;
const ownerId = `${prefix}-owner`;
const memberId = `${prefix}-member`;
const ids = [ownerId, memberId];
const groupIds: string[] = [];

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL!);
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Study group browser fixtures require a local test database");
  const passwordHash = await bcrypt.hash(password, 10);
  await db.user.createMany({ data: [
    { id: ownerId, email: ownerEmail, name: "Chủ nhóm E2E", passwordHash },
    { id: memberId, email: memberEmail, name: "Bạn học E2E", passwordHash },
  ] });
});

test.afterAll(async () => {
  if (groupIds.length) await db.studyGroup.deleteMany({ where: { id: { in: groupIds } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
});

async function login(page: Page, email: string, next = "/groups") {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === next);
}

test("create, discover, join and count weekly study minutes", async ({ page, browser }) => {
  await login(page, ownerEmail);
  await expect(page.getByRole("heading", { name: "Học nhóm", exact: true })).toBeVisible();
  await page.getByLabel("Tên nhóm").fill("Nhóm HSK E2E");
  await page.getByLabel("Mục tiêu phút học của cả nhóm").fill("600");
  await page.getByRole("button", { name: "Tạo nhóm", exact: true }).click();
  await expect(page).toHaveURL((url) => /^\/groups\/[^/?]+\?created=1$/.test(`${url.pathname}${url.search}`));
  const groupId = page.url().match(/\/groups\/([^/?]+)/)?.[1]!;
  groupIds.push(groupId);
  const inviteCode = (await page.getByTestId("group-invite-code").innerText()).trim();
  expect(inviteCode).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
  await expect(page.getByTestId("group-weekly-minutes")).toContainText("0 / 600");

  const context = await browser.newContext({ baseURL: new URL(page.url()).origin, locale: "vi-VN" });
  const member = await context.newPage();
  try {
    await login(member, memberEmail);
    const card = member.locator('[data-testid="group-card"][data-group-id="' + groupId + '"]');
    await expect(card).toContainText("Nhóm HSK E2E");
    await expect(card).toContainText("1/8");
    await card.getByRole("button", { name: "Tham gia", exact: true }).click();
    await expect(member).toHaveURL((url) => url.pathname === `/groups/${groupId}`);
    await expect(member.getByTestId("group-member-list")).toContainText("Bạn học E2E");

    await member.clock.install();
    await member.goto("/review");
    await member.clock.runFor(31_000);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(await db.studyTimeSegment.count({ where: { userId: memberId } })).toBe(0);

    await member.mouse.click(200, 400);
    await member.clock.runFor(31_000);
    await expect.poll(() => db.studyTimeSegment.count({ where: { userId: memberId } })).toBe(1);

    const now = new Date();
    await db.studyTimeSegment.createMany({ data: [
      { userId: memberId, clientId: `${prefix}-client`, seq: 1, surface: "LESSON", seconds: 30, occurredAt: now },
      { userId: memberId, clientId: `${prefix}-client`, seq: 2, surface: "LESSON", seconds: 30, occurredAt: now },
    ] });
    await page.reload();
    await expect(page.getByTestId("group-weekly-minutes")).toContainText("1 / 600");
    await expect(page.getByTestId("group-member-list")).toContainText("Bạn học E2E");

    await member.goto("/groups");
    const joinForm = member.getByTestId("group-join-form");
    await joinForm.locator('input[name="code"]').fill(inviteCode.toLowerCase());
    await joinForm.getByRole("button", { name: "Tham gia", exact: true }).click();
    await expect(member).toHaveURL((url) => url.pathname === `/groups/${groupId}`);

    await member.setViewportSize({ width: 390, height: 844 });
    await member.goto("/groups");
    await expect(member.getByTestId("group-create-form")).toBeVisible();
    expect(await member.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await member.screenshot({ path: "test-results/groups-mobile.png", fullPage: true });
    await page.screenshot({ path: "test-results/group-detail-desktop.png", fullPage: true });
  } finally {
    await context.close();
  }
});
