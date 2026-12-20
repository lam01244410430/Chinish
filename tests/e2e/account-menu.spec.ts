import { randomUUID } from "node:crypto";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { expect, test, type Locator, type Page } from "@playwright/test";

const db = new PrismaClient();
const stamp = randomUUID();
const password = "account-menu-e2e-password";
const accounts = [
  { email: `account-admin-${stamp}@example.test`, name: "Mei Lin", role: "ADMIN" },
  { email: `account-learner-${stamp}@example.test`, name: "Alex Chen", role: "USER", image: "/brand/chinish/avatar-bamboo.svg" },
  { email: `account-moderator-${stamp}@example.test`, name: "Lan Tran", role: "MODERATOR" },
] as const;
let fixturesCreated = false;

test.beforeAll(async () => {
  if (!["localhost", "127.0.0.1"].includes(new URL(process.env.DATABASE_URL!).hostname)) {
    throw new Error("Account menu browser fixtures require a local test database");
  }
  const passwordHash = await bcrypt.hash(password, 10);
  await db.user.createMany({ data: accounts.map((account) => ({ ...account, passwordHash })) });
  fixturesCreated = true;
});

test.afterAll(async () => {
  if (fixturesCreated) await db.user.deleteMany({ where: { email: { in: accounts.map(({ email }) => email) } } });
  await db.$disconnect();
});

async function signIn(page: Page, baseURL: string, account: typeof accounts[number]) {
  await page.context().addCookies([{ name: "locale", value: "en", url: baseURL }]);
  await page.goto("/login?next=%2Fdictionary");
  await page.getByLabel("Email", { exact: true }).fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL("/dictionary");
}

async function expectAdminBadgeAboveAvatar(trigger: Locator) {
  const badge = trigger.getByText("ADMIN", { exact: true });
  await expect(badge).toBeVisible();
  const frame = trigger.locator('[data-tier="admin"]');
  const [badgeBox, frameBox] = await Promise.all([badge.boundingBox(), frame.boundingBox()]);
  expect(Math.abs(badgeBox!.x + badgeBox!.width / 2 - (frameBox!.x + frameBox!.width / 2))).toBeLessThan(1);
  expect(badgeBox!.y + badgeBox!.height).toBeLessThanOrEqual(frameBox!.y + 2);
}

test("login announces invalid credentials without losing the requested destination", async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "locale", value: "vi", url: baseURL! }]);
  const destination = "/login?next=%2Fprofile";
  await page.goto(destination);
  await page.getByLabel("Email", { exact: true }).fill(`missing-${stamp}@example.test`);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("invalid-password");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(/Email|Mật khẩu/i);
  await expect(page).toHaveURL(destination);
  await expect(page.getByRole("main").getByRole("link")).toHaveAttribute("href", "/signup?next=%2Fprofile");
});

test("administrator sees the badge above the avatar and reaches the account menu by hover and keyboard", async ({ page, baseURL }) => {
  await signIn(page, baseURL!, accounts[0]);
  const trigger = page.getByRole("button", { name: "Account menu for Mei Lin (admin)" });
  await expect(trigger.getByText("ML", { exact: true })).toBeVisible();
  await expectAdminBadgeAboveAvatar(trigger);
  await trigger.hover();
  const admin = page.getByRole("menuitem", { name: "Admin workspace" });
  await expect(admin).toHaveAttribute("href", "/admin");
  const menu = page.getByRole("menu");
  const lightSurface = await menu.evaluate((element) => getComputedStyle(element).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(menu).toHaveCSS("background-color", lightSurface);
  await admin.hover();
  await expect(admin).toBeVisible();
  await page.getByRole("link", { name: "Chinish", exact: true }).hover();
  await expect(admin).toBeHidden();

  await trigger.focus();
  await page.keyboard.press("Enter");
  const dashboard = page.getByRole("menuitem", { name: "Dashboard" });
  await expect(dashboard).toBeFocused();
  await expect(dashboard).toHaveAttribute("href", "/dashboard");
  const groups = page.getByRole("menuitem", { name: "Study groups" });
  await expect(groups).toHaveAttribute("href", "/groups");
  const materials = page.getByRole("menuitem", { name: "Materials" });
  await expect(materials).toHaveAttribute("href", "/materials");
  await page.keyboard.press("ArrowDown");
  await expect(groups).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(materials).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(admin).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(admin).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.getByRole("menuitem", { name: "Study groups" }).click();
  await expect(page).toHaveURL("/groups");
  await page.setViewportSize({ width: 390, height: 844 });
  await expectAdminBadgeAboveAvatar(trigger);
});

test("avatar hover opens the account menu without interrupting dictionary typing", async ({ page, baseURL }) => {
  await signIn(page, baseURL!, accounts[1]);
  const search = page.getByRole("combobox");
  await search.pressSequentially("ni");
  const suggestions = page.getByRole("listbox");
  await expect(suggestions).toBeVisible();

  await page.getByRole("button", { name: "Account menu for Alex Chen" }).hover();
  const dashboard = page.getByRole("menuitem", { name: "Dashboard" });
  await expect(dashboard).toBeVisible();
  await expect(search).toBeFocused();
  await dashboard.hover();
  await expect(suggestions).toBeVisible();
  await expect(search).toBeFocused();
  await page.getByRole("link", { name: "Chinish", exact: true }).hover();
  await expect(dashboard).toBeHidden();
  await expect(search).toBeFocused();
  await page.keyboard.type("hao");
  await expect(search).toHaveValue("nihao");
});

test("learner sees the stored avatar and can use preferences and sign out, but does not see admin", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, baseURL!, accounts[1]);
  const trigger = page.getByRole("button", { name: "Account menu for Alex Chen" });
  await expect(trigger.locator("img")).toHaveAttribute("src", accounts[1].image);
  await expect(trigger.getByText("ADMIN", { exact: true })).toHaveCount(0);
  await trigger.click();
  await expect(page.getByRole("menuitem", { name: "Admin workspace" })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "Interface language" })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "Profile" })).toHaveAttribute("href", "/profile");
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page).toHaveURL("/profile#preferences");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.locator("[data-site-header]").getByRole("button", { name: "Interface language" }).click();
  await page.getByRole("menuitemradio", { name: "Tiếng Việt" }).click();
  const localizedTrigger = page.getByRole("button", { name: "Menu tài khoản của Alex Chen" });
  await localizedTrigger.click();
  await page.evaluate(() => {
    sessionStorage.setItem("chinish:invite:room-a", "invite-a");
    sessionStorage.setItem("chinish:invite:room-b", "invite-b");
    sessionStorage.setItem("chinish:presence:conn", "connection");
  });
  await page.getByRole("menuitem", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.locator("[data-site-header]").getByRole("link", { name: "Đăng nhập" })).toBeVisible();
  expect(await page.evaluate(() => [
    sessionStorage.getItem("chinish:invite:room-a"),
    sessionStorage.getItem("chinish:invite:room-b"),
    sessionStorage.getItem("chinish:presence:conn"),
  ])).toEqual([null, null, null]);
});

test("moderator enters the admin community from the public header without an admin badge", async ({ page, baseURL }) => {
  await signIn(page, baseURL!, accounts[2]);
  const trigger = page.getByRole("button", { name: "Account menu for Lan Tran" });
  await expect(trigger.getByText("ADMIN", { exact: true })).toHaveCount(0);
  await trigger.click();
  await page.getByRole("menuitem", { name: "Admin workspace" }).click();
  await expect(page).toHaveURL("/admin/community");
});

for (const device of ["desktop", "mobile"] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`account menu screenshot: ${device} ${colorScheme}`, async ({ browser, baseURL }) => {
      const screenshotDir = process.env.ACCOUNT_MENU_SCREENSHOT_DIR;
      test.skip(!screenshotDir, "Screenshots are opt-in");
      const mobile = device === "mobile";
      const context = await browser.newContext({
        baseURL, colorScheme, hasTouch: mobile, isMobile: mobile,
        viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      });
      try {
        const page = await context.newPage();
        await signIn(page, baseURL!, accounts[0]);
        const trigger = page.getByRole("button", { name: "Account menu for Mei Lin (admin)" });
        await expectAdminBadgeAboveAvatar(trigger);
        await expect(trigger).toHaveAttribute("aria-expanded", "false");
        await page.screenshot({ path: path.join(screenshotDir!, `account-menu-${device}-${colorScheme}-closed.png`), animations: "disabled" });
        if (mobile) await trigger.tap();
        else await trigger.hover();
        const menu = page.getByRole("menu");
        await expect(menu.getByRole("menuitem", { name: "Admin workspace" })).toBeVisible();
        const box = (await menu.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(mobile ? 390 : 1440);
        await page.screenshot({ path: path.join(screenshotDir!, `account-menu-${device}-${colorScheme}.png`), animations: "disabled" });
      } finally {
        await context.close();
      }
    });
  }
}
