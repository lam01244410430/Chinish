import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";

const db = new PrismaClient();
const createdEmails: string[] = [];

test.beforeAll(() => {
  const databaseUrl = new URL(process.env.DATABASE_URL!);
  if (!["localhost", "127.0.0.1"].includes(databaseUrl.hostname)) {
    throw new Error("Profile browser fixtures require a local test database");
  }
});

test.afterAll(async () => {
  if (createdEmails.length) await db.user.deleteMany({ where: { email: { in: createdEmails } } });
  await db.$disconnect();
});

test("long profile email wraps within the card on mobile", async ({ page }) => {
  const email = `${"a".repeat(45)}-${Date.now()}@example.com`;
  createdEmails.push(email);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/signup?next=%2Fprofile");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill("password123");
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL((url) => url.pathname === "/profile");

  const emailParagraph = page.getByText(email, { exact: true });
  await expect(emailParagraph).toBeVisible();
  const dimensions = await emailParagraph.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);

  await page.getByRole("main").getByRole("button", { name: "Ngôn ngữ giao diện" }).click();
  const options = page.getByRole("menuitemradio");
  await expect(options).toHaveCount(3);
  for (const option of await options.all()) {
    const bounds = await option.boundingBox();
    expect(bounds?.height).toBeGreaterThanOrEqual(44);
  }
});
