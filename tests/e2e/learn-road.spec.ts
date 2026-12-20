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

test("HSK 1 supports horizontal and vertical maps and puts the panda at the first unlocked lesson", async ({ page }) => {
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
  const positions = async () => firstRoad.locator(".learn-node-circle").evaluateAll((circles) => {
    const road = circles[0]!.closest(".learn-chapter-path")!.getBoundingClientRect();
    return circles.map((circle) => {
      const box = circle.getBoundingClientRect();
      const offset = Math.round(box.left + box.width / 2 - (road.left + road.width / 2));
      return offset === 0 ? 0 : offset;
    });
  });

  await page.setViewportSize({ width: 1280, height: 844 });
  await page.reload();
  await expect(page.locator(".learn-map")).toHaveAttribute("data-orientation", "horizontal");
  await expect.poll(positions).toEqual([-471, -236, 0, 236, 471]);
  const roadDistances = await firstRoad.evaluate((road) => {
    const svg = road.querySelector<SVGSVGElement>(".learn-road-horizontal-svg")!;
    const path = svg.querySelector<SVGPathElement>(".learn-road-base")!;
    const roadBox = svg.getBoundingClientRect();
    const total = path.getTotalLength();
    return Array.from(road.querySelectorAll(".learn-node-circle"), (circle) => {
      const box = circle.getBoundingClientRect();
      const x = ((box.left + box.width / 2 - roadBox.left) / roadBox.width) * 100;
      const y = ((box.top + box.height / 2 - roadBox.top) / roadBox.height) * 100;
      let best = Infinity;
      for (let step = 0; step <= 500; step++) {
        const point = path.getPointAtLength((total * step) / 500);
        best = Math.min(best, Math.hypot(point.x - x, point.y - y));
      }
      return best;
    });
  });
  expect(Math.max(...roadDistances)).toBeLessThan(1);
  const horizontalLayout = await page.locator(".learn-chapter-track").evaluate((track) => {
    const chapters = Array.from(track.querySelectorAll(".learn-chapter"), (chapter) => chapter.getBoundingClientRect());
    return {
      topDelta: Math.abs(chapters[1]!.top - chapters[0]!.top),
      gap: chapters[1]!.left - chapters[0]!.right,
      overflow: track.scrollWidth - track.clientWidth,
    };
  });
  expect(horizontalLayout.topDelta).toBeLessThan(2);
  expect(horizontalLayout.gap).toBeLessThanOrEqual(2);
  expect(horizontalLayout.overflow).toBeGreaterThan(1000);
  const track = page.locator(".learn-chapter-track");
  await page.evaluate(() => scrollTo(0, 130));
  const trackBox = (await track.boundingBox())!;
  await page.mouse.move(trackBox.x + trackBox.width / 2, trackBox.y + trackBox.height / 2);
  for (let step = 0; step < 6; step++) await page.mouse.wheel(0, 80);
  await expect.poll(() => track.evaluate((element) => element.scrollLeft)).toBeGreaterThan(350);
  const initialScroll = await track.evaluate((element) => element.scrollLeft);
  await page.evaluate(() => scrollTo(0, 0));
  await page.getByRole("button", { name: "Chương sau", exact: true }).click();
  await expect.poll(() => track.evaluate((element) => element.scrollLeft)).toBeGreaterThan(initialScroll + 500);
  await expect.poll(() => track.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return rect.top >= 0 && rect.bottom <= window.innerHeight;
  })).toBe(true);

  await page.getByRole("button", { name: "Dọc", exact: true }).click();
  await expect(page.locator(".learn-map")).toHaveAttribute("data-orientation", "vertical");
  await expect.poll(positions).toEqual([0, 230, 28, -230, -14]);

  await page.setViewportSize({ width: 390, height: 844 });
  // Headless Chromium can keep stale calc() positions after a resize; verify the width as it initially loads.
  await page.reload();
  await expect(page.locator(".learn-map")).toHaveAttribute("data-orientation", "vertical");
  await expect.poll(positions).toEqual([0, 52, -6, -52, 4]);
});

test("zh chapter dot labels stay on one line", async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "locale", value: "zh", url: baseURL! }]);
  await page.goto("/learn");
  await page.getByRole("button", { name: "纵向", exact: true }).click();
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
  await page.getByRole("button", { name: "Dọc", exact: true }).click();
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
  await expect(map.getByRole("progressbar", { name: "Tiến độ cấp độ" })).toHaveAttribute("aria-valuenow", "0");
  expect(await nodes.locator(".learn-node-circle").evaluateAll((targets) =>
    targets.every((target) => {
      const { width, height } = target.getBoundingClientRect();
      return width >= 44 && height >= 44;
    })
  )).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(nodes.first()).toHaveAttribute("data-focus", "current");
  await expect(nodes.nth(1)).toHaveAttribute("data-focus", "next");
  await expect(nodes.nth(1)).toHaveAttribute("data-status", "locked");
  await expect(map.locator(".learn-node[data-focus]")).toHaveCount(2);
  expect(await map.evaluate((root) => Array.from(root.querySelectorAll("*")).filter((element) =>
    element.checkVisibility() && !element.closest(".sr-only")
    && Array.from(element.childNodes).some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())
    && parseFloat(getComputedStyle(element).fontSize) < 12
  ).length)).toBe(0);

  await page.getByRole("button", { name: "Ngang", exact: true }).click();
  await expect(map.getByRole("combobox", { name: "Chọn chương" })).toBeVisible();
  expect(await map.evaluate((root) => {
    const picker = root.querySelector(".learn-chapter-picker")!.getBoundingClientRect();
    return Array.from(root.querySelectorAll(".learn-chapter").item(0)?.querySelectorAll("[data-testid='lesson-node']") ?? [])
      .map((node) => {
        const rect = node.getBoundingClientRect();
        return rect.bottom > picker.top && rect.top < picker.bottom && rect.right > picker.left && rect.left < picker.right;
      });
  })).toEqual([false, false, false, false, false]);
  await page.evaluate(() => scrollTo(0, 700));
  await expect.poll(() => map.evaluate((root) => {
    const header = document.querySelector("[data-site-header]")!.getBoundingClientRect();
    const picker = root.querySelector(".learn-chapter-picker")!.getBoundingClientRect();
    return picker.top - header.bottom;
  })).toBeGreaterThanOrEqual(0);
  await page.evaluate(() => scrollTo(0, 0));

  await page.goto("/learn?level=2");
  const picker = map.getByRole("combobox", { name: "Chọn chương" });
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
