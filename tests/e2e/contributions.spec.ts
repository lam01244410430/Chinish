import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { createUser } from "../../src/server/users";

const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

const stamp = Date.now().toString(36);
const authorEmail = `contrib-author-${stamp}@example.com`;
const observerEmail = `contrib-observer-${stamp}@example.com`;
const mobileEmail = `contrib-mobile-${stamp}@example.com`;
const moderatorEmail = `contrib-moderator-${stamp}@example.com`;
const PASSWORD = "password123";

let wordId = "";
let authorId = "";

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu").fill(PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function submitContribution(page: Page, kind: "Bình luận" | "Nghĩa" | "Ví dụ", body: string, sourceNote?: string) {
  await page.getByRole("button", { name: "Thêm đóng góp" }).click();
  await page.getByRole("radio", { name: kind, exact: true }).check({ force: true });
  await page.locator("#contribution-body").fill(body);
  if (sourceNote !== undefined) await page.locator("#contribution-source").fill(sourceNote);
  await page.getByRole("button", { name: "Gửi để duyệt", exact: true }).click();
  await expect(page.locator("#contributions").getByRole("status")).toHaveText("Đã gửi để duyệt.");
}

test.beforeAll(async () => {
  authorId = (await createUser({ email: authorEmail, password: PASSWORD })).id;
  await createUser({ email: observerEmail, password: PASSWORD });
  await createUser({ email: mobileEmail, password: PASSWORD });
  await db.user.create({
    data: {
      id: "e2e-moderator", email: moderatorEmail,
      passwordHash: await bcrypt.hash(PASSWORD, 10),
      progress: { create: {} },
    },
  });
  wordId = (await db.word.findFirstOrThrow({ where: { simplified: "学习" } })).id;
});

test.afterAll(async () => {
  await db.wordContribution.deleteMany({ where: { wordId } });
  await db.user.deleteMany({ where: { email: { in: [authorEmail, observerEmail, mobileEmail, moderatorEmail] } } });
});

test("contributions: pending is private, approval goes public, reject and hide never do", async ({ browser }) => {
  const authorCtx = await browser.newContext({ locale: "vi-VN" });
  const observerCtx = await browser.newContext({ locale: "vi-VN" });
  const moderatorCtx = await browser.newContext({ locale: "vi-VN" });
  const author = await authorCtx.newPage();
  const observer = await observerCtx.newPage();
  const moderator = await moderatorCtx.newPage();
  const errors: string[] = [];
  for (const page of [author, observer, moderator]) page.on("pageerror", (e) => errors.push(e.message));

  const wordUrl = `/dictionary/${wordId}`;
  const meaningsBefore = await (async () => {
    await observer.goto(wordUrl);
    // textContent, so the later toHaveText comparison uses the same normalization.
    return (await observer.locator("#meanings").textContent()) ?? "";
  })();

  // Unauthenticated writes are rejected, and the moderation page is 404 for non-moderators.
  const unauth = await author.request.post(`/api/words/${wordId}/contributions`, {
    data: { requestId: crypto.randomUUID(), kind: "COMMENT", body: "no auth" },
  });
  expect(unauth.status()).toBe(401);
  await signIn(observer, observerEmail);
  const forbidden = await observer.goto("/moderation/contributions");
  expect(forbidden?.status()).toBe(404);

  // Author submits a comment containing markup; it must be escaped, never rendered as HTML.
  // The pending body is not shown to the author either — only its status in "Your submissions".
  await signIn(author, authorEmail);
  await author.goto(wordUrl);
  await submitContribution(author, "Bình luận", '<b>không in đậm</b> & "quotes"');
  await expect(author.getByText("Đang chờ duyệt").first()).toBeVisible();
  await expect(author.locator("#contributions").locator("b")).toHaveCount(0);
  await expect(author.locator("#contributions").getByText('<b>không in đậm</b> & "quotes"')).toHaveCount(0);

  // The observer cannot see the pending comment.
  await observer.goto(wordUrl);
  await expect(observer.getByText('<b>không in đậm</b> & "quotes"')).toHaveCount(0);
  await expect(observer.getByText("Chưa có đóng góp nào được duyệt.")).toBeVisible();
  const html = await observer.content();
  expect(html).not.toContain(authorEmail);
  expect(html).not.toContain(authorId);

  // The reviewer approves it; the item leaves the pending queue, and the observer sees it after refresh.
  await signIn(moderator, moderatorEmail);
  await moderator.goto("/moderation/contributions");
  await expect(moderator.getByText('<b>không in đậm</b> & "quotes"')).toBeVisible();
  await moderator.locator("article", { hasText: '<b>không in đậm</b> & "quotes"' })
    .getByRole("button", { name: "Duyệt", exact: true }).click();
  await expect(moderator.locator("article", { hasText: '<b>không in đậm</b> & "quotes"' })).toHaveCount(0);
  await moderator.goto("/moderation/contributions?status=approved");
  await expect(moderator.getByText('<b>không in đậm</b> & "quotes"')).toBeVisible();
  await observer.goto(wordUrl);
  await expect(observer.getByText('<b>không in đậm</b> & "quotes"')).toBeVisible();
  await expect(observer.locator("#contributions").locator("b")).toHaveCount(0);

  // A rejected comment never goes public; the author sees the rejection.
  await author.goto(wordUrl);
  await submitContribution(author, "Bình luận", "Bình luận sẽ bị từ chối.");
  await moderator.goto("/moderation/contributions");
  await expect(moderator.getByText("Bình luận sẽ bị từ chối.")).toBeVisible();
  await moderator.locator("article", { hasText: "Bình luận sẽ bị từ chối." })
    .getByRole("button", { name: "Từ chối", exact: true }).click();
  await expect(moderator.locator("article", { hasText: "Bình luận sẽ bị từ chối." })).toHaveCount(0);
  await observer.goto(wordUrl);
  await expect(observer.getByText("Bình luận sẽ bị từ chối.")).toHaveCount(0);
  await author.goto(wordUrl);
  await expect(author.getByText("Đã từ chối").first()).toBeVisible();

  // An approved meaning with a source note is public; hiding it removes it again.
  await author.goto(wordUrl);
  await submitContribution(author, "Nghĩa", "học hành", "từ điển của tôi");
  await moderator.goto("/moderation/contributions");
  await expect(moderator.getByText("học hành")).toBeVisible();
  await moderator.locator("article", { hasText: "học hành" })
    .getByRole("button", { name: "Duyệt", exact: true }).click();
  await expect(moderator.locator("article", { hasText: "học hành" })).toHaveCount(0);
  await observer.goto(wordUrl);
  await expect(observer.getByText("học hành")).toBeVisible();
  await moderator.goto("/moderation/contributions?status=approved");
  await expect(moderator.getByText("học hành")).toBeVisible();
  await moderator.locator("article", { hasText: "học hành" })
    .getByRole("button", { name: "Ẩn", exact: true }).click();
  await expect(moderator.locator("article", { hasText: "học hành" })).toHaveCount(0);
  await observer.goto(wordUrl);
  await expect(observer.getByText("học hành")).toHaveCount(0);

  // Base dictionary content is unchanged by every submission and decision.
  await expect(observer.locator("#meanings")).toHaveText(meaningsBefore);
  expect(errors).toEqual([]);
  await authorCtx.close();
  await observerCtx.close();
  await moderatorCtx.close();
});

test("contributions: pagination and the mobile form", async ({ browser }) => {
  const ctx = await browser.newContext({ locale: "vi-VN", viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const wordUrl = `/dictionary/${wordId}`;
  const marker = `Mục phân trang ${stamp}`;

  // 21 approved contributions, seeded directly, so the public list paginates.
  const rows = Array.from({ length: 21 }, (_, i) => ({
    wordId, authorId, requestId: crypto.randomUUID(),
    kind: "COMMENT" as const, status: "APPROVED" as const,
    body: `${marker} ${String(i + 1).padStart(2, "0")}`,
    createdAt: new Date(Date.now() - i * 1000),
    reviewedAt: new Date(), reviewerId: "e2e-moderator",
  }));
  await db.wordContribution.createMany({ data: rows });

  await page.goto(wordUrl);
  await expect(page.getByText(`${marker} 01`)).toBeVisible();
  await expect(page.getByText(`${marker} 21`)).toHaveCount(0);
  await page.getByRole("button", { name: "Xem thêm" }).click();
  await expect(page.getByText(`${marker} 21`)).toBeVisible();

  // Mobile form: submitting empty focuses the body field and keeps the draft.
  // A separate author, so this test never shares the 5-per-day quota with the first test.
  await signIn(page, mobileEmail);
  await page.goto(wordUrl);
  await page.getByRole("button", { name: "Thêm đóng góp" }).click();
  await page.locator("#contribution-body").fill("bản nháp giữ lại");
  await page.locator("#contribution-body").fill("");
  await page.getByRole("button", { name: "Gửi để duyệt", exact: true }).click();
  await expect(page.locator("#contribution-body")).toBeFocused();
  await page.locator("#contribution-body").fill("bản nháp giữ lại");
  await page.getByRole("button", { name: "Gửi để duyệt", exact: true }).click();
  await expect(page.locator("#contributions").getByRole("status")).toHaveText("Đã gửi để duyệt.");
  await ctx.close();
});
