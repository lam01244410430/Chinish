import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";

const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

async function signup(page: Page) {
  const email = `${randomUUID()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu").fill(randomUUID());
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await page.waitForURL("/learn");
  return db.user.findUniqueOrThrow({ where: { email } });
}

test("review presents the empty state, keyboard shortcuts, and session progress", async ({ page }) => {
  const user = await signup(page);
  try {
    await page.goto("/review");
    await expect(page.getByTestId("review-empty")).toBeVisible();
    for (const simplified of ["学习", "今天"]) {
      const word = await db.word.findFirstOrThrow({ where: { simplified } });
      expect(await page.request.post("/api/review/cards", { data: { wordId: word.id } })).toBeOK();
    }
    await page.reload();
    const progress = page.getByRole("progressbar", { name: "Tiến độ phiên ôn" });
    await expect(progress).toHaveAttribute("aria-valuenow", "0");
    await expect(progress).toHaveAttribute("aria-valuemax", "2");
    await page.keyboard.press("Space");
    await expect(page.getByTestId("review-answer").getByRole("button", { name: "Nghe" })).toBeVisible();
    await page.keyboard.press("3");
    await expect(progress).toHaveAttribute("aria-valuenow", "1");
    await expect(page.getByTestId("review-left")).toContainText("1");
    await page.keyboard.press("Enter");
    await page.locator('[data-rating="4"]').click();
    await expect(page.getByTestId("review-done")).toBeVisible();
  } finally {
    await db.user.delete({ where: { id: user.id } });
  }
});

test("source: explicit saves are idempotent and keep status and review membership", async ({ page }) => {
  const word = await db.word.findFirstOrThrow({ where: { simplified: "学习" } });
  const user = await signup(page);
  try {
    const payload = { data: { wordId: word.id } };
    const results = await Promise.all([1, 2].map(() => page.request.post("/api/review/cards", payload)));
    for (const result of results) expect(result.ok()).toBe(true);
    const [left, right] = await Promise.all(results.map((result) => result.json()));
    expect(right).toEqual(left);
    expect(await db.reviewCard.findUniqueOrThrow({ where: { id: left.cardId } })).toMatchObject({ savedAt: expect.any(Date) });
    const status = () => page.request.get(`/api/review/cards/status?ids=${word.id}`);
    expect(await (await status()).json()).toEqual({ savedWordIds: [word.id] });
    await page.goto("/review");
    expect(await page.request.delete("/api/review/cards", payload)).toBeOK();
    expect(await (await status()).json()).toEqual({ savedWordIds: [] });
    const resave = await page.request.post("/api/review/cards", payload);
    expect(resave).toBeOK();
    expect((await resave.json()).cardId).not.toBe(left.cardId);
  } finally {
    await db.user.delete({ where: { id: user.id } });
  }
});

test("saved words on home show guest, empty, legacy and private ordered states", async ({ page, browser }) => {
  const section = page.getByTestId("home-recent-saved-words");
  await page.goto("/");
  await expect(section).toHaveAttribute("data-home-state", "guest");
  await expect(section.getByTestId("home-recent-saved-action")).toHaveAttribute("href", "/login?next=%2F%23home-recent-saved-words-title");
  const user = await signup(page);
  try {
    await page.goto("/");
    await expect(section).toHaveAttribute("data-home-state", "empty");
    const words = await db.word.findMany({ take: 5, orderBy: { id: "asc" }, where: { hskLevel: 1 } });
    await db.reviewCard.createMany({ data: words.map((word, index) => ({
      id: `${user.id}-${index}`, userId: user.id, wordId: word.id, origin: "saved", due: new Date(),
    })) });
    await page.reload();
    await expect(section).toHaveAttribute("data-home-state", "legacy");
    await db.reviewCard.updateMany({ where: { userId: user.id }, data: { savedAt: new Date() } });
    await page.reload();
    await expect(section).toHaveAttribute("data-home-state", "ready");
    const links = section.getByTestId("home-recent-saved-word");
    await expect(links).toHaveCount(4);
    for (const [index, word] of words.slice(1).reverse().entries()) {
      await expect(links.nth(index)).toHaveAttribute("data-word-id", word.id);
      await expect(links.nth(index)).toHaveAttribute("href", `/dictionary/${encodeURIComponent(word.simplified)}?p=${encodeURIComponent(word.pinyinNumbered).replaceAll("%20", "+")}&t=${encodeURIComponent(word.traditional)}`);
    }
    await expect(section.getByTestId("home-recent-saved-action")).toHaveAttribute("href", "/review");
    const other = await browser.newPage();
    try {
      await other.goto("/");
      await expect(other.getByTestId("home-recent-saved-words")).toHaveAttribute("data-home-state", "guest");
      await expect(other.getByTestId("home-recent-saved-word")).toHaveCount(0);
    } finally {
      await other.close();
    }
  } finally {
    await db.user.delete({ where: { id: user.id } });
  }
});
