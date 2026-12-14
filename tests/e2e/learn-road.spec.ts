import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const createdEmails: string[] = [];

test.beforeEach(async ({ page }) => {
  const email = `learn-road-${randomUUID()}@example.com`;
  createdEmails.push(email);
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu").fill("password123");
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await expect(page).toHaveURL(/\/learn/);
});

test.afterAll(async () => {
  await db.user.deleteMany({ where: { email: { in: createdEmails } } });
  await db.$disconnect();
});

test("HSK 1 follows the winding road and puts the panda at the first unlocked lesson", async ({ page }) => {
  const nodes = page.getByTestId("lesson-node");
  await expect(nodes).toHaveCount(50);
  await expect(nodes.first()).toHaveAttribute("data-status", "unlocked");
  await expect(nodes.first().getByTestId("learn-panda")).toBeVisible();
  await expect(page.getByTestId("learn-panda")).toHaveCount(1);
  await expect(page.getByTestId("learn-car")).toHaveCount(0);
  await expect(nodes.first().locator(".learn-node-preview")).toBeVisible();
  await expect(page.locator(".learn-node-preview")).toHaveCount(1);
  await expect(page.getByText("Luyện phát âm", { exact: true })).toHaveCount(0);

  const firstRoad = page.locator(".learn-chapter-path").first();
  for (const [width, offsets] of [
    [1280, [0, 78, -8, -78, 6]],
    [390, [0, 52, -6, -52, 4]],
  ] as const) {
    await page.setViewportSize({ width, height: 844 });
    // Headless Chromium can keep stale calc() positions after a resize; verify each width as it initially loads.
    await page.reload();
    const positions = await firstRoad.locator(".learn-node-circle").evaluateAll((circles) => {
      const road = circles[0]!.closest(".learn-chapter-path")!.getBoundingClientRect();
      return circles.map((circle) => {
        const box = circle.getBoundingClientRect();
        const offset = Math.round(box.left + box.width / 2 - (road.left + road.width / 2));
        return offset === 0 ? 0 : offset;
      });
    });
    expect(positions).toEqual(offsets);
  }
});

test("zh chapter dot labels stay on one line", async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "locale", value: "zh", url: baseURL! }]);
  await page.goto("/learn");
  const label = page.getByRole("button", { name: "前往第 10 章" }).locator("span");
  await expect(label).toHaveText("10");
  const box = await label.boundingBox();
  expect(box!.height).toBeLessThan(20);
});

test("reduced motion defaults off and an explicit choice survives a new browser context", async ({ page, browser }) => {
  const toggle = page.getByRole("switch", { name: "Chuyển động nền" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("learn-scroll-hint")).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(toggle).toBeEnabled();
  await expect(page.getByTestId("learn-scroll-hint")).toBeVisible();

  const { cookies } = await page.context().storageState();
  const other = await browser.newContext({ locale: "vi-VN", reducedMotion: "reduce", storageState: { cookies, origins: [] } });
  try {
    const reopened = await other.newPage();
    await reopened.goto("/learn");
    await expect(reopened.getByRole("switch", { name: "Chuyển động nền" })).toHaveAttribute("aria-checked", "true");
  } finally {
    await other.close();
  }
});

test("mobile fits the HSK chips and gives the chapter picker a full-size touch target", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const map = page.locator(".learn-map");
  const tabs = map.getByRole("navigation", { name: "Các cấp độ HSK" });
  const links = tabs.getByRole("link");
  await expect(links).toHaveCount(7);
  expect(await links.evaluateAll((chips) => {
    const bounds = chips[0]!.parentElement!.getBoundingClientRect();
    return chips.every((chip) => {
      const { left, right } = chip.getBoundingClientRect();
      return left >= bounds.left && right <= bounds.right;
    });
  })).toBe(true);

  const nodes = map.getByTestId("lesson-node");
  await expect(nodes.first()).toHaveAttribute("data-focus", "current");
  await expect(nodes.nth(1)).toHaveAttribute("data-focus", "next");
  await expect(nodes.nth(1)).toHaveAttribute("data-status", "locked");
  await expect(map.locator(".learn-node[data-focus]")).toHaveCount(2);
  expect(await map.evaluate((root) => Array.from(root.querySelectorAll("*")).filter((element) =>
    element.checkVisibility() && !element.closest(".sr-only")
    && Array.from(element.childNodes).some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())
    && parseFloat(getComputedStyle(element).fontSize) < 12
  ).length)).toBe(0);

  const picker = map.getByRole("combobox", { name: "Tới chương" });
  const box = (await picker.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.x).toBeGreaterThanOrEqual(16);
  expect(box.x + box.width).toBeLessThanOrEqual(374);
  const firstChapter = map.getByRole("region", { name: "Chương 1", exact: true });
  const go = map.getByRole("button", { name: "Đi", exact: true });
  await picker.selectOption("1");
  await go.click();
  await expect(firstChapter).toBeFocused();
  await expect(picker).toHaveValue("");
  const chapter = map.getByRole("region", { name: "Chương 5", exact: true });
  await picker.focus();
  await picker.press("ArrowDown");
  await expect(picker).toHaveValue("1");
  await expect(picker).toBeFocused();
  await picker.press("ArrowDown");
  await expect(picker).toHaveValue("2");
  await expect(picker).toBeFocused();
  await picker.selectOption("5");
  await picker.press("Tab");
  await expect(go).toBeFocused();
  await go.press("Enter");
  await expect(chapter).toBeFocused();
  await expect(chapter.getByTestId("chapter-banner")).toBeInViewport();
});
