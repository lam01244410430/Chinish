import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

const createdEmails: string[] = [];
test.afterAll(async () => {
  if (createdEmails.length) await db.user.deleteMany({ where: { email: { in: createdEmails } } });
});

/** Learn map visuals (mockup v3): narrow viewports, reduced motion, the panda
 * mascot standing at the current lesson. The old vertical zig-zag road is
 * replaced by one map panel per unit (see learn-worlds.spec.ts for road order). */
test("learn road: narrow viewports, reduced motion, mascot on the current stop", async ({ page }) => {
  const email = `road-${Date.now()}@example.com`;
  createdEmails.push(email);
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu").fill("password123");
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await page.waitForURL(/\/learn/);
  await expect(page.getByTestId("lesson-node")).toHaveCount(50);

  // 320px: no horizontal overflow, mascot still on the first stop.
  await page.setViewportSize({ width: 320, height: 700 });
  await expect(page.getByTestId("learn-mascot")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // 390px: no horizontal overflow either.
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // Reduced motion is the default in this config, so the motion toggle
  // defaults OFF and the current-node pulse is truly stopped (not just
  // shortened): computed animation-name is "none".
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.getByTestId("motion-toggle")).toHaveAttribute("aria-checked", "false");
  const reduced = await page
    .locator('[data-testid="lesson-node"][data-status="unlocked"] .learn-loc-icon')
    .first()
    .evaluate((el) => {
      const cs = getComputedStyle(el);
      return { name: cs.animationName };
    });
  expect(reduced.name).toBe("none");

  // Mascot stands at the current (first unlocked) lesson, not anywhere else.
  const mascotBox = await page.getByTestId("learn-mascot").boundingBox();
  const nodeBox = await page.locator('[data-testid="lesson-node"][data-status="unlocked"]').first().boundingBox();
  expect(mascotBox).not.toBeNull();
  expect(nodeBox).not.toBeNull();
  const dist = Math.hypot(
    mascotBox!.x + mascotBox!.width / 2 - (nodeBox!.x + nodeBox!.width / 2),
    mascotBox!.y + mascotBox!.height / 2 - (nodeBox!.y + nodeBox!.height / 2),
  );
  expect(dist).toBeLessThan(200);
});

test("learn road: current-node pulse animates when motion is allowed", async ({ browser }) => {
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
    .locator('[data-testid="lesson-node"][data-status="unlocked"] .learn-loc-icon')
    .first()
    .evaluate((el) => {
      const cs = getComputedStyle(el);
      const raw = cs.animationDuration;
      const ms = parseFloat(raw) * (raw.includes("ms") ? 1 : 1000);
      return { name: cs.animationName, ms };
    });
  expect(motion.name).toBe("learn-currentpulse");
  expect(motion.ms).toBeCloseTo(1800, 0);
  await ctx.close();
});
