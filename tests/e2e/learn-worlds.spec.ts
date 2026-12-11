import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

const createdEmails: string[] = [];
test.afterAll(async () => {
  if (createdEmails.length) await db.user.deleteMany({ where: { email: { in: createdEmails } } });
});

async function signUp(page: import("@playwright/test").Page, prefix: string) {
  const email = `${prefix}-${Date.now()}@example.com`;
  createdEmails.push(email);
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu").fill("password123");
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await page.waitForURL(/\/learn/);
  return email;
}

/** Learn world maps (mockup v3): per-unit map panels, serpentine road order,
 * motion toggle that truly stops animation, reduced-motion initial state. */
test("learn worlds: HSK 1 rice map, serpentine road in strict lesson order", async ({ page }) => {
  await signUp(page, "world-hsk1");
  await expect(page.getByTestId("lesson-node")).toHaveCount(50);
  await expect(page.locator("[data-learn-root]")).toHaveAttribute("data-world", "rice");
  await expect(page.getByTestId("learn-map")).toHaveCount(10);
  await expect(page.getByText("Bản đồ:")).toBeVisible();
  await expect(page.getByText("Đồng lúa")).toBeVisible();

  const firstMap = page.getByTestId("learn-map").first();
  await expect(firstMap.locator('[data-testid="lesson-node"]')).toHaveCount(5);
  await expect(firstMap.locator(".learn-road-chevron")).toHaveCount(4);
  await expect(firstMap.locator(".learn-loc-num")).toHaveCount(5);
  const numbers = await firstMap.locator(".learn-loc-num").allTextContents();
  expect(numbers.map((n) => n.trim())).toEqual(["1", "2", "3", "4", "5"]);
  // Unit-final lesson is the boss of its chapter; level-final is the level boss.
  await expect(firstMap.locator('[data-testid="lesson-node"]').nth(4)).toHaveAttribute("data-boss", "unit");
  await expect(firstMap.locator(".learn-boss-tag").first()).toHaveText("Ải cuối chương");
  await expect(page.getByTestId("learn-map").nth(9).locator('[data-testid="lesson-node"]').nth(4)).toHaveAttribute(
    "data-level-boss",
    "true",
  );
  await expect(page.getByText("Đi theo con đường: Bài 1 → Bài 2 → Bài 3 → Bài 4 → Bài 5")).toBeVisible();
  await expect(page.getByTestId("learn-mascot")).toHaveCount(1);

  // Road geometry: top band left->right, right column down, middle band
  // right->left, left column down, boss bottom-centre.
  const boxes = await firstMap
    .locator('[data-testid="lesson-node"]')
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
  const cx = boxes.map((b) => b.x + b.width / 2);
  const cy = boxes.map((b) => b.y + b.height / 2);
  expect(cx[0]!).toBeLessThan(cx[1]!);
  expect(Math.abs(cy[0]! - cy[1]!)).toBeLessThan(12);
  expect(Math.abs(cx[2]! - cx[1]!)).toBeLessThan(12);
  expect(cy[2]!).toBeGreaterThan(cy[1]! + 40);
  expect(Math.abs(cy[3]! - cy[2]!)).toBeLessThan(12);
  expect(cx[3]!).toBeLessThan(cx[2]! - 40);
  expect(cy[4]!).toBeGreaterThan(cy[3]! + 40);
  expect(cx[4]!).toBeGreaterThan(cx[3]!);
  expect(cx[4]!).toBeLessThan(cx[2]!);

  // Map panel geometry: 900:560 aspect from the mockup.
  const mapBox = await firstMap.boundingBox();
  expect(mapBox).not.toBeNull();
  expect(mapBox!.width / mapBox!.height).toBeCloseTo(900 / 560, 1);

  // No horizontal overflow at 390px.
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("learn worlds: level tabs switch worlds, locked levels are teasers", async ({ page }) => {
  await signUp(page, "world-tabs");
  await page.goto("/learn?level=2");
  await expect(page.locator("[data-learn-root]")).toHaveAttribute("data-world", "rice");
  await expect(page.getByTestId("learn-map")).toHaveCount(16);

  await page.goto("/learn?level=3");
  await expect(page.locator("[data-learn-root]")).toHaveAttribute("data-world", "dusk");
  await expect(page.getByTestId("learn-map-teaser")).toHaveCount(1);
  await expect(page.getByTestId("lesson-node")).toHaveCount(0);
  await expect(page.getByText("Sắp ra mắt")).toBeVisible();

  await page.goto("/learn?level=5");
  await expect(page.locator("[data-learn-root]")).toHaveAttribute("data-world", "dusk");
  await expect(page.getByTestId("learn-map-teaser")).toHaveCount(1);

  await page.goto("/learn?level=6");
  await expect(page.locator("[data-learn-root]")).toHaveAttribute("data-world", "hell");

  await page.goto("/learn?level=7");
  await expect(page.locator("[data-learn-root]")).toHaveAttribute("data-world", "hell");
  await expect(page.getByTestId("learn-map-teaser")).toHaveCount(1);
  await expect(page.getByTestId("learn-mascot")).toHaveCount(0);
});

test("learn worlds: motion toggle stops animation and persists (local + account)", async ({ page }) => {
  const email = await signUp(page, "world-motion");
  const toggle = page.getByTestId("motion-toggle");
  // Default context is reducedMotion: reduce, so the first-visit default is OFF.
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("html")).toHaveClass(/motion-off/);
  const cloudOff = await page
    .locator(".learn-cloud-shadow")
    .first()
    .evaluate((el) => getComputedStyle(el).animationName);
  expect(cloudOff).toBe("none");

  // Turn motion on: animation resumes, localStorage + account both record it.
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("html")).not.toHaveClass(/motion-off/);
  const cloudOn = await page
    .locator(".learn-cloud-shadow")
    .first()
    .evaluate((el) => getComputedStyle(el).animationName);
  expect(cloudOn).toBe("learn-shadowdrift");
  expect(await page.evaluate(() => localStorage.getItem("chinish-motion"))).toBe("on");
  await expect
    .poll(async () => (await db.user.findUniqueOrThrow({ where: { email } })).motionEnabled)
    .toBe(true);

  // Reload: still on (server value wins on login).
  await page.reload();
  await expect(page.getByTestId("motion-toggle")).toHaveAttribute("aria-checked", "true");

  // Turn it off again: particles stop and hide, account records off.
  await page.getByTestId("motion-toggle").click();
  await expect(page.getByTestId("motion-toggle")).toHaveAttribute("aria-checked", "false");
  expect(await page.evaluate(() => localStorage.getItem("chinish-motion"))).toBe("off");
  await expect
    .poll(async () => (await db.user.findUniqueOrThrow({ where: { email } })).motionEnabled)
    .toBe(false);
  await page.goto("/learn?level=7");
  const emberDisplay = await page.locator(".learn-ember").first().evaluate((el) => getComputedStyle(el).display);
  expect(emberDisplay).toBe("none");
});

test("learn worlds: no-preference motion defaults ON", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "no-preference" });
  const page = await ctx.newPage();
  const email = `world-nopref-${Date.now()}@example.com`;
  createdEmails.push(email);
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu").fill("password123");
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await page.waitForURL(/\/learn/);
  await expect(page.getByTestId("motion-toggle")).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("html")).not.toHaveClass(/motion-off/);
  await ctx.close();
});

test("learn worlds: frame-time sampling at 390px, motion on vs off", async ({ page }) => {
  await signUp(page, "world-frames");
  await page.setViewportSize({ width: 390, height: 844 });
  const sample = async () => {
    return page.evaluate(
      () =>
        new Promise<{ p50: number; p95: number; frames: number }>((resolve) => {
          const deltas: number[] = [];
          let last = performance.now();
          const tick = (now: number) => {
            deltas.push(now - last);
            last = now;
            if (deltas.length < 240) requestAnimationFrame(tick);
            else {
              deltas.sort((a, b) => a - b);
              resolve({
                p50: deltas[Math.floor(deltas.length * 0.5)]!,
                p95: deltas[Math.floor(deltas.length * 0.95)]!,
                frames: deltas.length,
              });
            }
          };
          requestAnimationFrame(tick);
        }),
    );
  };
  // Motion is OFF by default in this (reduced-motion) context; sample OFF first.
  const off = await sample();
  // eslint-disable-next-line no-console
  console.log(`learn worlds frame times @390 OFF: p50=${off.p50.toFixed(1)}ms p95=${off.p95.toFixed(1)}ms n=${off.frames}`);
  await page.getByTestId("motion-toggle").click();
  await expect(page.getByTestId("motion-toggle")).toHaveAttribute("aria-checked", "true");
  const on = await sample();
  // eslint-disable-next-line no-console
  console.log(`learn worlds frame times @390 ON: p50=${on.p50.toFixed(1)}ms p95=${on.p95.toFixed(1)}ms n=${on.frames}`);
  // Guard against catastrophic jank only; the box is shared and slow, so the
  // reported p95 numbers (not this bound) are the benchmark.
  expect(off.p95).toBeLessThan(100);
  expect(on.p95).toBeLessThan(100);
});
