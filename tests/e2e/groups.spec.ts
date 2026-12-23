import { randomBytes, randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { expect, test, type Page } from "@playwright/test";

const db = new PrismaClient();
const prefix = `e2e-groups-${randomUUID()}-`;
const password = randomBytes(18).toString("base64url");
const owner = { id: `${prefix}owner`, email: `${prefix}owner@example.test`, name: "Group Owner" };
const member = { id: `${prefix}member`, email: `${prefix}member@example.test`, name: "Group Member" };

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL!);
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("Group browser fixtures require a local test database");
  }
  const passwordHash = await bcrypt.hash(password, 10);
  await db.user.createMany({
    data: [owner, member].map((account) => ({ ...account, passwordHash })),
  });
});

test.afterAll(async () => {
  await db.studyGroup.deleteMany({ where: { ownerId: { in: [owner.id, member.id] } } });
  await db.user.deleteMany({ where: { id: { in: [owner.id, member.id] } } });
  await db.$disconnect();
});

async function login(page: Page, email: string, baseURL: string) {
  await page.context().addCookies([{ name: "locale", value: "vi", url: baseURL }]);
  await page.goto("/login?next=%2Fgroups");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/groups");
}

async function expectNoHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
}

async function expectMobileTargets(page: Page) {
  const shortTargets = await page.locator("main button:visible, main input:visible:not([type=radio]), main select:visible, main a:visible")
    .evaluateAll((elements) => elements
      .filter((element) => element.getBoundingClientRect().height < 44)
      .map((element) => `${element.tagName.toLowerCase()}.${element.className}`));
  expect(shortTargets).toEqual([]);
}

async function expectDialogCoversHeader(page: Page) {
  const box = await page.locator("[data-site-header]").boundingBox();
  if (!box) throw new Error("Site header is not visible");
  const point = {
    x: box.x + Math.min(8, box.width / 2),
    y: box.y + Math.min(8, box.height / 2),
  };
  expect(await page.evaluate(({ x, y }) => {
    const top = document.elementFromPoint(x, y);
    return Boolean(top?.closest('[role="dialog"]'));
  }, point)).toBe(true);
}

async function screenshot(page: Page, path: string, fullPage: boolean) {
  await page.screenshot({
    path,
    fullPage,
    animations: "disabled",
  });
}

test("members create, join, leave and delete a group at desktop and mobile sizes", async ({ page, browser, baseURL }, testInfo) => {
  const roomName = `HSK study ${prefix.slice(-8)}`;
  await page.setViewportSize({ width: 1920, height: 1080 });
  await login(page, owner.email, baseURL!);

  await page.getByLabel("Tên phòng", { exact: true }).fill(roomName);
  await page.getByText("Công khai", { exact: true }).click();
  await page.getByRole("button", { name: "Tạo phòng", exact: true }).click();
  await expect(page).toHaveURL(/\/groups\/[^/]+$/);
  const groupId = new URL(page.url()).pathname.split("/").at(-1)!;
  await expect(page.getByRole("heading", { name: roomName, exact: true })).toBeVisible();
  const inviteInput = page.getByRole("textbox", { name: "Mã mời" });
  await expect(inviteInput).toHaveValue(/^[A-Z0-9]{6}$/);
  const ownerRow = page.locator("ol > li").filter({ hasText: owner.name });
  await expect(ownerRow.locator('[aria-label="Đang trực tuyến"]')).toBeVisible();

  const memberContext = await browser.newContext({
    baseURL,
    locale: "vi-VN",
    viewport: { width: 1920, height: 1080 },
  });
  const memberPage = await memberContext.newPage();
  try {
    await login(memberPage, member.email, baseURL!);
    await expect(memberPage.getByRole("heading", { name: "Phòng công khai" })).toBeVisible();
    const lobbyRow = memberPage.getByRole("listitem").filter({ hasText: roomName });
    await expect(lobbyRow).toBeVisible();
    const onlineText = await lobbyRow.getByText(/\d+ đang trực tuyến/).textContent();
    expect(Number(onlineText?.match(/\d+/)?.[0])).toBeGreaterThanOrEqual(1);

    await expectNoHorizontalOverflow(memberPage);
    await screenshot(memberPage, testInfo.outputPath("lobby-1920x1080.png"), false);
    await memberPage.setViewportSize({ width: 390, height: 844 });
    await expectNoHorizontalOverflow(memberPage);
    await expectMobileTargets(memberPage);
    await screenshot(memberPage, testInfo.outputPath("lobby-390x844.png"), true);

    await memberPage.setViewportSize({ width: 1920, height: 1080 });
    await lobbyRow.getByRole("button", { name: "Tham gia", exact: true }).click();
    await expect(memberPage).toHaveURL(new RegExp(`/groups/${groupId}$`));
    await expect(memberPage.getByText("2/8 thành viên", { exact: true })).toBeVisible();
    await expect(memberPage.getByText(owner.name, { exact: true })).toBeVisible();
    await expect(memberPage.getByText(member.name, { exact: true })).toBeVisible();
    await expect(memberPage.locator("ol > li").filter({ hasText: owner.name }).locator('[aria-label="Đang trực tuyến"]')).toBeVisible();
    await expect(memberPage.locator("ol > li").filter({ hasText: member.name }).locator('[aria-label="Đang trực tuyến"]')).toBeVisible();

    await expect(memberPage.getByRole("button", { name: "Rời phòng", exact: true })).toBeVisible();
    await expect(memberPage.getByRole("button", { name: "Xóa phòng", exact: true })).toHaveCount(0);
    await memberPage.setViewportSize({ width: 390, height: 844 });
    await expectNoHorizontalOverflow(memberPage);
    await expectMobileTargets(memberPage);
    await screenshot(memberPage, testInfo.outputPath("member-390x844.png"), true);

    await memberPage.clock.install();
    await memberPage.goto("/review");
    await memberPage.clock.runFor(31_000);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(await db.groupCredit.count({ where: { userId: member.id, kind: "MINUTES" } })).toBe(0);
    await memberPage.keyboard.press("Shift");
    await memberPage.clock.runFor(31_000);
    await expect.poll(() => db.groupCredit.count({ where: { userId: member.id, kind: "MINUTES" } })).toBe(1);
    expect(await db.groupCredit.findFirst({ where: { userId: member.id, kind: "MINUTES" } })).toMatchObject({ groupId, seconds: 30 });
    await memberPage.clock.resume();
    await memberPage.goto(`/groups/${groupId}`);

    await page.reload();
    await expect(page.getByText("2/8 thành viên", { exact: true })).toBeVisible();
    await expect(page.getByText(member.name, { exact: true })).toBeVisible();
    const ownerMemberRow = page.locator("ol > li").filter({ hasText: member.name });
    await expect(ownerMemberRow.getByRole("button", { name: "Chuyển chủ", exact: true })).toBeVisible();
    await expect(ownerMemberRow.getByRole("button", { name: "Mời ra", exact: true })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Mã mời" })).toHaveValue(/^[A-Z0-9]{6}$/);
    await expectNoHorizontalOverflow(page);
    await screenshot(page, testInfo.outputPath("owner-1920x1080.png"), false);
    await page.setViewportSize({ width: 390, height: 844 });
    await expectNoHorizontalOverflow(page);
    await expectMobileTargets(page);
    await screenshot(page, testInfo.outputPath("owner-390x844.png"), true);

    const ownerLeave = page.getByRole("button", { name: "Rời phòng", exact: true });
    await ownerLeave.click();
    const ownerLeaveDialog = page.getByRole("dialog", { name: "Rời phòng này?" });
    await expect(ownerLeaveDialog.getByText("Sau khi bạn rời đi, quyền chủ phòng sẽ chuyển cho một thành viên còn lại. Dữ liệu học cá nhân của bạn không bị xoá.")).toBeVisible();
    await expectDialogCoversHeader(page);
    const ownerCancelLeave = ownerLeaveDialog.getByRole("button", { name: "Hủy", exact: true });
    const ownerConfirmLeave = ownerLeaveDialog.getByRole("button", { name: "Xác nhận rời phòng", exact: true });
    await expect(ownerCancelLeave).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(ownerConfirmLeave).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(ownerCancelLeave).toBeFocused();
    await ownerCancelLeave.click();
    await expect(ownerLeaveDialog).toBeHidden();
    await expect(ownerLeave).toBeFocused();

    const leave = memberPage.getByRole("button", { name: "Rời phòng", exact: true });
    await leave.click();
    const leaveDialog = memberPage.getByRole("dialog", { name: "Rời phòng này?" });
    await expect(leaveDialog).toBeVisible();
    await expect(leaveDialog.getByText("Bạn sẽ rời phòng ngay. Dữ liệu học cá nhân của bạn không bị xoá.")).toBeVisible();
    const cancelLeave = leaveDialog.getByRole("button", { name: "Hủy", exact: true });
    await expect(cancelLeave).toBeFocused();
    await cancelLeave.click();
    await expect(leaveDialog).toBeHidden();
    await expect(memberPage).toHaveURL(new RegExp(`/groups/${groupId}$`));

    await leave.click();
    const confirmLeave = leaveDialog.getByRole("button", { name: "Xác nhận rời phòng", exact: true });
    await expect(confirmLeave).toBeVisible();
    await confirmLeave.click();
    await expect(memberPage).toHaveURL((url) => url.pathname === "/groups");

    await ownerLeave.click();
    await expect(ownerLeaveDialog.getByText("Bạn là thành viên cuối cùng. Phòng và dữ liệu riêng của phòng sẽ bị xoá; dữ liệu học cá nhân của bạn không bị xoá.")).toBeVisible();
    await ownerLeaveDialog.getByRole("button", { name: "Hủy", exact: true }).click();
    await expect(ownerLeaveDialog).toBeHidden();

    const deleteRoom = page.getByRole("button", { name: "Xóa phòng", exact: true });
    await deleteRoom.click();
    const confirmDelete = page.getByRole("button", { name: "Xác nhận xóa phòng", exact: true });
    await expect(confirmDelete).toBeVisible();
    await confirmDelete.click();
    await expect(page).toHaveURL((url) => url.pathname === "/groups");
  } finally {
    await memberContext.close();
  }
});

test("a tab opened before joining starts presence after another tab creates a room", async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    locale: "vi-VN",
    viewport: { width: 1280, height: 800 },
  });
  try {
    const page1 = await context.newPage();
    await login(page1, owner.email, baseURL!);
    await page1.goto("/dictionary");
    await expect(page1).toHaveURL(/\/dictionary$/);

    const page2 = await context.newPage();
    await page2.goto("/groups");
    await expect(page2.getByLabel("Tên phòng", { exact: true })).toBeVisible();

    const heartbeatRequest = page1.waitForRequest((request) => {
      const url = new URL(request.url());
      return request.method() === "POST" && url.pathname.endsWith("/presence");
    }, { timeout: 5_000 });
    await page2.getByLabel("Tên phòng", { exact: true }).fill(`Cross-tab study ${prefix.slice(-8)}`);
    await page2.getByText("Công khai", { exact: true }).click();
    await page2.getByRole("button", { name: "Tạo phòng", exact: true }).click();
    await expect(page2).toHaveURL(/\/groups\/[^/]+$/);

    const groupId = new URL(page2.url()).pathname.split("/").at(-1)!;
    const request = await heartbeatRequest;
    expect(new URL(request.url()).pathname).toBe(`/api/groups/${groupId}/presence`);
  } finally {
    await context.close();
  }
});
