import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

const createdEmails: string[] = [];
test.afterAll(async () => {
  if (createdEmails.length) await db.user.deleteMany({ where: { email: { in: createdEmails } } });
});

/** Learn road visuals (plan §6): narrow viewports, reduced motion, zig-zag positions. */
test("learn road: narrow viewports, reduced motion, zig-zag positions", async ({ page }) => {
  const email = `road-${Date.now()}@example.com`;
  createdEmails.push(email);
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu").fill("password123");
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await page.waitForURL(/\/learn/);
  await expect(page.getByTestId("lesson-node")).toHaveCount(50);

  // 320px: straight lane, no horizontal overflow, car still on the first stop.
  await page.setViewportSize({ width: 320, height: 700 });
  await expect(page.getByTestId("learn-car")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // 390px: no horizontal overflow either.
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // Reduced motion is the default in this config: the node animation is
  // shortened to ~0.01ms by the global rule (name stays "rise").
  await page.setViewportSize({ width: 1280, height: 720 });
  const reduced = await page
    .locator('[data-testid="lesson-node"][data-status="unlocked"] a')
    .first()
    .evaluate((el) => {
      const cs = getComputedStyle(el);
      const raw = cs.animationDuration;
      const ms = parseFloat(raw) * (raw.includes("ms") ? 1 : 1000);
      return { name: cs.animationName, ms };
    });
  expect(reduced.name).toBe("rise");
  expect(reduced.ms).toBeCloseTo(0.01, 2);

  // Zig-zag: the first five node wraps sit center, right, center, left, center.
  const centers = await page.locator('[data-testid="lesson-node"] .learn-node-wrap').evaluateAll((els) =>
    els.slice(0, 5).map((el) => {
      const r = el.getBoundingClientRect();
      return r.left + r.width / 2;
    }));
  const listCenter = await page.locator("ol.learn-road").first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.left + r.width / 2;
  });
  expect(Math.abs(centers[0]! - listCenter)).toBeLessThan(5);
  expect(centers[1]!).toBeGreaterThan(listCenter + 20);
  expect(Math.abs(centers[2]! - listCenter)).toBeLessThan(5);
  expect(centers[3]!).toBeLessThan(listCenter - 20);
  expect(Math.abs(centers[4]! - listCenter)).toBeLessThan(5);
});

test("learn road: car animates when motion is allowed", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "no-preference" });
  const page = await ctx.newPage();
  const email = `road-motion-${Date.now()}@example.com`;
  createdEmails.push(email);
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu").fill("password123");
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await page.waitForURL(/\/learn/);
  const motion = await page
    .locator('[data-testid="lesson-node"][data-status="unlocked"] a')
    .first()
    .evaluate((el) => {
      const cs = getComputedStyle(el);
      const raw = cs.animationDuration;
      const ms = parseFloat(raw) * (raw.includes("ms") ? 1 : 1000);
      return { name: cs.animationName, ms };
    });
  expect(motion.name).toBe("rise");
  expect(motion.ms).toBeCloseTo(300, 0);
  await ctx.close();
});
