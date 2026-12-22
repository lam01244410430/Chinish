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
let observerId = "";
let mobileId = "";
const fixtureAuthorIds: string[] = [];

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
  wordId = (await db.word.findFirstOrThrow({ where: { simplified: "学习" } })).id;
  authorId = (await createUser({ email: authorEmail, password: PASSWORD })).id;
  observerId = (await createUser({ email: observerEmail, password: PASSWORD })).id;
  mobileId = (await createUser({ email: mobileEmail, password: PASSWORD })).id;
  fixtureAuthorIds.push(authorId, observerId, mobileId);
  // Upsert: a crashed run can leave this fixed ID behind; the next run must not throw on duplicate ID.
  await db.user.upsert({
    where: { id: "e2e-moderator" },
    update: { email: moderatorEmail },
    create: {
      id: "e2e-moderator", email: moderatorEmail,
      passwordHash: await bcrypt.hash(PASSWORD, 10),
      progress: { create: {} },
    },
  });
});

test.afterAll(async () => {
  await db.wordContribution.deleteMany({ where: { authorId: { in: fixtureAuthorIds } } });
  await db.user.deleteMany({ where: { email: { in: [authorEmail, observerEmail, mobileEmail, moderatorEmail] } } });
  await db.user.deleteMany({ where: { id: { in: fixtureAuthorIds } } });
});

test("clicking the report-error nav entry opens the contribution form", async ({ page }) => {
  await signIn(page, mobileEmail);
  await page.goto(`/dictionary/${wordId}`);
  const toggle = page.getByRole("button", { name: "Thêm đóng góp" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await page.locator('a[href="#report-error"]').first().click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#contribution-body")).toBeVisible();
});

test("a #report-error deep link opens the contribution form on load", async ({ page }) => {
  await signIn(page, mobileEmail);
  await page.goto(`/dictionary/${wordId}#report-error`);
  await expect(page.locator("#contribution-body")).toBeVisible();
});

test("contribution composer blocks sending during IME composition", async ({ page }) => {
  await signIn(page, mobileEmail);
  await page.goto(`/dictionary/${wordId}`);
  await page.getByRole("button", { name: "Thêm đóng góp" }).click();
  const body = page.locator("#contribution-body");
  await body.fill("我正在学习");
  await body.evaluate((el: HTMLTextAreaElement) =>
    el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true, cancelable: true, data: "xuexi" })));

  let postCount = 0;
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (request.method() === "POST" && url.pathname === `/api/words/${wordId}/contributions`) postCount += 1;
  });
  await page.getByRole("button", { name: "Gửi để duyệt", exact: true }).click();
  expect(postCount).toBe(0);
  await expect(page.locator("#contributions").getByRole("status")).toHaveCount(0);
  await expect(body).toHaveValue("我正在学习");
});

test("locale switch preserves an open contribution draft and filters approved meanings", async ({ page }) => {
  const viMeaning = `VI locale-filtered meaning ${stamp}`;
  const contribution = await db.wordContribution.create({
    data: {
      wordId,
      authorId,
      requestId: crypto.randomUUID(),
      kind: "MEANING",
      status: "APPROVED",
      body: viMeaning,
      language: "vi",
      sourceNote: "locale switch test",
      reviewedAt: new Date(),
      reviewerId: "e2e-moderator",
    },
  });

  try {
    await signIn(page, mobileEmail);
    await page.goto(`/dictionary/${wordId}`);
    const contributions = page.locator("#contributions");
    await expect(contributions).toContainText(viMeaning);
    await contributions.getByRole("button", { name: "Thêm đóng góp" }).click();
    const draft = `Draft preserved across locale switch ${stamp}`;
    await page.locator("#contribution-body").fill(draft);

    // Round 2 replaced the three-segment language pill (buttons with aria-pressed)
    // with an icon-only dropdown: open it via the "Ngôn ngữ giao diện" trigger and
    // pick the full language name from the menu.
    await page.locator("header").getByRole("button", { name: "Ngôn ngữ giao diện" }).click();
    await expect(page.getByRole("menuitemradio", { name: "Tiếng Việt" })).toHaveAttribute("aria-checked", "true");
    await page.getByRole("menuitemradio", { name: "English" }).click();

    await expect(contributions).not.toContainText(viMeaning);
    await expect(contributions.locator("form")).toBeVisible();
    await expect(page.locator("#contribution-body")).toHaveValue(draft);
  } finally {
    await db.wordContribution.deleteMany({ where: { id: contribution.id } });
  }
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
    return (await observer.locator(".word-meanings-card").allTextContents()).join("");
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
  await expect(observer.getByText("Chưa có đóng góp nào được duyệt.")).toHaveCount(0);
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
  await expect(moderator.getByText("học hành", { exact: true })).toBeVisible();
  await moderator.locator("article", { hasText: "học hành" })
    .getByRole("button", { name: "Duyệt", exact: true }).click();
  await expect(moderator.locator("article", { hasText: "học hành" })).toHaveCount(0);
  await observer.goto(wordUrl);
  await expect(observer.getByText("học hành", { exact: true })).toBeVisible();
  await moderator.goto("/moderation/contributions?status=approved");
  await expect(moderator.getByText("học hành", { exact: true })).toBeVisible();
  await moderator.locator("article", { hasText: "học hành" })
    .getByRole("button", { name: "Ẩn", exact: true }).click();
  await expect(moderator.locator("article", { hasText: "học hành" })).toHaveCount(0);
  await observer.goto(wordUrl);
  await expect(observer.getByText("học hành", { exact: true })).toHaveCount(0);

  // Base dictionary content is unchanged by every submission and decision.
  await expect.poll(async () => (await observer.locator(".word-meanings-card").allTextContents()).join("")).toBe(meaningsBefore);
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
  await page.locator("#contributions").getByRole("button", { name: "Xem thêm" }).click();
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

test("contributions HTTP details and English meanings", async ({ browser }) => {
  const quotaEmail = `contrib-http-${stamp}@example.com`;
  const quotaId = (await createUser({ email: quotaEmail, password: PASSWORD })).id;
  fixtureAuthorIds.push(quotaId);
  const ctx = await browser.newContext({ locale: "vi-VN" });
  const page = await ctx.newPage();
  await signIn(page, quotaEmail);

  // 201 on first POST, 200 on idempotent replay, Cache-Control private no-store on GET.
  const requestId = crypto.randomUUID();
  const first = await page.request.post(`/api/words/${wordId}/contributions`, {
    data: { requestId, kind: "COMMENT", body: "HTTP check." },
  });
  expect(first.status()).toBe(201);
  const replay = await page.request.post(`/api/words/${wordId}/contributions`, {
    data: { requestId, kind: "COMMENT", body: "HTTP check." },
  });
  expect(replay.status()).toBe(200);
  const get = await page.request.get(`/api/words/${wordId}/contributions`);
  expect(get.headers()["cache-control"]).toContain("private, no-store");

  // Unknown word 404s on GET and POST; malformed cursors 400.
  expect((await page.request.get(`/api/words/no-such-word/contributions`)).status()).toBe(404);
  expect((await page.request.post(`/api/words/no-such-word/contributions`, {
    data: { requestId: crypto.randomUUID(), kind: "COMMENT", body: "x" },
  })).status()).toBe(404);
  for (const bad of ["garbage", "2026-01-01|", "not-a-date|id"]) {
    expect((await page.request.get(`/api/words/${wordId}/contributions?cursor=${encodeURIComponent(bad)}`)).status()).toBe(400);
  }
  // Malformed or untrusted Origin 400s; non-JSON 400s.
  expect((await page.request.post(`/api/words/${wordId}/contributions`, {
    headers: { Origin: "https://evil.example" },
    data: { requestId: crypto.randomUUID(), kind: "COMMENT", body: "x" },
  })).status()).toBe(400);
  expect((await page.request.post(`/api/words/${wordId}/contributions`, {
    headers: { Origin: "not a url" },
    data: { requestId: crypto.randomUUID(), kind: "COMMENT", body: "x" },
  })).status()).toBe(400);
  expect((await page.request.post(`/api/words/${wordId}/contributions`, {
    headers: { "Content-Type": "text/plain" }, data: "hello",
  })).status()).toBe(400);

  // Quota at the HTTP layer: 4 more posts succeed (5 total), the 6th is 429.
  for (let i = 0; i < 4; i++) {
    const r = await page.request.post(`/api/words/${wordId}/contributions`, {
      data: { requestId: crypto.randomUUID(), kind: "COMMENT", body: `quota ${i}` },
    });
    expect(r.status()).toBe(201);
  }
  const over = await page.request.post(`/api/words/${wordId}/contributions`, {
    data: { requestId: crypto.randomUUID(), kind: "COMMENT", body: "over quota" },
  });
  expect(over.status()).toBe(429);

  // Exactly-20 boundary: 20 approved rows return 20 items and no cursor; the 21st adds one.
  // Clear leftovers first: a previous run may have seeded this word already.
  const hello = await db.word.findFirstOrThrow({ where: { simplified: "你好" } });
  await db.wordContribution.deleteMany({ where: { wordId: hello.id } });
  const boundaryRows = Array.from({ length: 20 }, (_, i) => ({
    wordId: hello.id, authorId: quotaId, requestId: crypto.randomUUID(),
    kind: "COMMENT" as const, status: "APPROVED" as const, body: `boundary ${i}`,
    createdAt: new Date(Date.now() - i * 1000),
    reviewedAt: new Date(), reviewerId: "e2e-moderator",
  }));
  await db.wordContribution.createMany({ data: boundaryRows });
  const twenty = await (await page.request.get(`/api/words/${hello.id}/contributions`)).json();
  expect(twenty.items).toHaveLength(20);
  expect(twenty.nextCursor).toBeNull();
  await db.wordContribution.create({
    data: {
      wordId: hello.id, authorId: quotaId, requestId: crypto.randomUUID(),
      kind: "COMMENT", status: "APPROVED", body: "boundary 20",
      createdAt: new Date(Date.now() - 20 * 1000),
      reviewedAt: new Date(), reviewerId: "e2e-moderator",
    },
  });
  const twentyOne = await (await page.request.get(`/api/words/${hello.id}/contributions`)).json();
  expect(twentyOne.items).toHaveLength(20);
  expect(twentyOne.nextCursor).not.toBeNull();

  // Guest view of the contributions card shows the login action, and no reviewer or author email leaks.
  const guestCtx = await browser.newContext({ locale: "vi-VN" });
  const guest = await guestCtx.newPage();
  await guest.goto(`/dictionary/${wordId}`);
  await expect(guest.locator('#contributions a[href^="/login?next="]').first()).toBeVisible();
  const html = await guest.content();
  expect(html).not.toContain(moderatorEmail);
  expect(html).not.toContain(quotaEmail);

  // An approved English meaning is hidden in VI and shown with its language label in EN.
  // A fresh author: the main author already carries the pagination test's 21 seeded rows
  // toward the 5-per-24h quota, so reusing it here would hit 429.
  const enEmail = `contrib-en-${stamp}@example.com`;
  const enId = (await createUser({ email: enEmail, password: PASSWORD })).id;
  const authorCtx = await browser.newContext({ locale: "vi-VN" });
  const observerCtx = await browser.newContext({ locale: "vi-VN" });
  const moderatorCtx = await browser.newContext({ locale: "vi-VN" });
  const author = await authorCtx.newPage();
  const observer = await observerCtx.newPage();
  const moderator = await moderatorCtx.newPage();
  await signIn(author, enEmail);
  await author.goto(`/dictionary/${wordId}`);
  await author.getByRole("button", { name: "Thêm đóng góp" }).click();
  await author.getByRole("radio", { name: "Nghĩa", exact: true }).check({ force: true });
  await author.locator("#contribution-language").selectOption("en");
  await author.locator("#contribution-body").fill("to study hard");
  await author.locator("#contribution-source").fill("test dictionary");
  await author.getByRole("button", { name: "Gửi để duyệt", exact: true }).click();
  await expect(author.locator("#contributions").getByRole("status")).toHaveText("Đã gửi để duyệt.");
  await signIn(moderator, moderatorEmail);
  await moderator.goto("/moderation/contributions");
  await expect(moderator.getByText("to study hard")).toBeVisible();
  await moderator.locator("article", { hasText: "to study hard" })
    .getByRole("button", { name: "Duyệt", exact: true }).click();
  await expect(moderator.locator("article", { hasText: "to study hard" })).toHaveCount(0);
  await observer.goto(`/dictionary/${wordId}`);
  await expect(observer.locator("#contributions", { hasText: "to study hard" })).toHaveCount(0);
  await observer.goto("/dictionary");
  await observer.context().addCookies([{ name: "locale", value: "en", url: new URL(observer.url()).origin }]);
  await observer.goto(`/dictionary/${wordId}`);
  const enMeaning = observer.locator("#contributions", { hasText: "to study hard" });
  await expect(enMeaning.getByText("to study hard")).toBeVisible();
  await expect(enMeaning.getByText("English")).toBeVisible();

  await ctx.close();
  await guestCtx.close();
  await authorCtx.close();
  await observerCtx.close();
  await moderatorCtx.close();
  await db.wordContribution.deleteMany({ where: { wordId: hello.id } });
  await db.wordContribution.deleteMany({ where: { authorId: quotaId } });
  await db.wordContribution.deleteMany({ where: { authorId: enId } });
  await db.user.delete({ where: { id: quotaId } });
  await db.user.delete({ where: { id: enId } });
});

test("contributions: guest moderation page 404s; example with optional fields goes through the form", async ({ browser }) => {
  // A guest (not signed in) gets a 404 on the moderation page, like a signed-in non-moderator.
  const guestCtx = await browser.newContext({ locale: "vi-VN" });
  const guest = await guestCtx.newPage();
  const res = await guest.goto("/moderation/contributions");
  expect(res?.status()).toBe(404);
  await guestCtx.close();

  // An example with optional pinyin and translations, submitted through the form.
  const exEmail = `contrib-ex-${stamp}@example.com`;
  const exId = (await createUser({ email: exEmail, password: PASSWORD })).id;
  fixtureAuthorIds.push(exId);
  const authorCtx = await browser.newContext({ locale: "vi-VN" });
  const observerCtx = await browser.newContext({ locale: "vi-VN" });
  const moderatorCtx = await browser.newContext({ locale: "vi-VN" });
  const author = await authorCtx.newPage();
  const observer = await observerCtx.newPage();
  const moderator = await moderatorCtx.newPage();
  await signIn(author, exEmail);
  await author.goto(`/dictionary/${wordId}`);
  await author.getByRole("button", { name: "Thêm đóng góp" }).click();
  await author.getByRole("radio", { name: "Ví dụ", exact: true }).check({ force: true });
  await author.locator("#contribution-body").fill("我在学习中文。");
  await author.locator("#contribution-source").fill("original work");
  await author.locator("#contribution-pinyin").fill("wǒ zài xué zhōngwén.");
  await author.locator("#contribution-translation-vi").fill("Tôi đang học tiếng Trung.");
  await author.locator("#contribution-translation-en").fill("I am learning Chinese.");
  await author.getByRole("button", { name: "Gửi để duyệt", exact: true }).click();
  await expect(author.locator("#contributions").getByRole("status")).toHaveText("Đã gửi để duyệt.");
  await signIn(moderator, moderatorEmail);
  await moderator.goto("/moderation/contributions");
  await expect(moderator.getByText("我在学习中文。")).toBeVisible();
  await moderator.locator("article", { hasText: "我在学习中文。" })
    .getByRole("button", { name: "Duyệt", exact: true }).click();
  await expect(moderator.locator("article", { hasText: "我在学习中文。" })).toHaveCount(0);
  await observer.goto(`/dictionary/${wordId}`);
  await expect(observer.getByText("我在学习中文。")).toBeVisible();
  // The optional fields render publicly with the example, not just on submit.
  await expect(observer.getByText("wǒ zài xué zhōngwén.")).toBeVisible();
  await expect(observer.getByText("Tôi đang học tiếng Trung.")).toBeVisible();
  await expect(observer.getByText("I am learning Chinese.")).toHaveCount(0);
  await observer.goto("/dictionary");
  await observer.context().addCookies([{ name: "locale", value: "en", url: new URL(observer.url()).origin }]);
  await observer.goto(`/dictionary/${wordId}`);
  await expect(observer.getByText("I am learning Chinese.")).toBeVisible();
  await expect(observer.getByText("Tôi đang học tiếng Trung.")).toHaveCount(0);
  await authorCtx.close();
  await observerCtx.close();
  await moderatorCtx.close();
  await db.wordContribution.deleteMany({ where: { authorId: exId } });
  await db.user.delete({ where: { id: exId } });
});

test("reactions persist and approved replies stay within a visible root thread", async ({ browser }, testInfo) => {
  const rootBody = `Thread root ${stamp}`;
  const maskedBody = `Masked root ${stamp}`;
  const imageBody = `Image root ${stamp}`;
  const threadAuthorEmail = `xxx-contrib-thread-${stamp}@masked.invalid`;
  const imageAuthorEmail = `avatar-contrib-${stamp}@masked.invalid`;
  const avatarImage = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";
  const threadAuthorId = (await createUser({ email: threadAuthorEmail, password: PASSWORD })).id;
  const imageAuthorId = (await createUser({ email: imageAuthorEmail, password: PASSWORD })).id;
  fixtureAuthorIds.push(threadAuthorId, imageAuthorId);
  await db.user.update({ where: { id: threadAuthorId }, data: { name: null, showOnLeaderboard: false } });
  await db.user.update({ where: { id: mobileId }, data: { name: "Visible Contributor", showOnLeaderboard: false } });
  await db.user.update({ where: { id: imageAuthorId }, data: { name: "Avatar Contributor", image: avatarImage, showOnLeaderboard: false } });
  const root = await db.wordContribution.create({
    data: { wordId, authorId: mobileId, requestId: crypto.randomUUID(), kind: "COMMENT", status: "APPROVED", body: rootBody, reviewedAt: new Date(), reviewerId: "e2e-moderator" },
  });
  const maskedRoot = await db.wordContribution.create({
    data: { wordId, authorId: threadAuthorId, requestId: crypto.randomUUID(), kind: "COMMENT", status: "APPROVED", body: maskedBody, reviewedAt: new Date(), reviewerId: "e2e-moderator" },
  });
  const imageRoot = await db.wordContribution.create({
    data: { wordId, authorId: imageAuthorId, requestId: crypto.randomUUID(), kind: "COMMENT", status: "APPROVED", body: imageBody, reviewedAt: new Date(), reviewerId: "e2e-moderator" },
  });
  const contexts = await Promise.all([browser.newContext({ locale: "vi-VN" }), browser.newContext({ locale: "vi-VN" }), browser.newContext({ locale: "vi-VN" }), browser.newContext({ locale: "vi-VN" })]);
  const author = await contexts[0]!.newPage();
  const voter = await contexts[1]!.newPage();
  const secondVoter = await contexts[2]!.newPage();
  const moderator = await contexts[3]!.newPage();
  const apiCall = (page: Page, method: string, path: string, body?: unknown) => page.evaluate(async ({ method, path, body }) => {
    const response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, data: await response.json().catch(() => null) };
  }, { method, path, body });
  try {
    await Promise.all([signIn(author, threadAuthorEmail), signIn(voter, observerEmail), signIn(secondVoter, mobileEmail), signIn(moderator, moderatorEmail)]);
    await Promise.all([author, voter, secondVoter].map((page) => page.goto(`/dictionary/${wordId}`)));
    const voteResults = await Promise.all([
      apiCall(voter, "PATCH", `/api/words/${wordId}/contributions`, { contributionId: root.id, reaction: "LIKE" }),
      apiCall(secondVoter, "PATCH", `/api/words/${wordId}/contributions`, { contributionId: root.id, reaction: "LIKE" }),
    ]);
    expect(voteResults.every((result) => result.status === 200)).toBe(true);
    await apiCall(voter, "PATCH", `/api/words/${wordId}/contributions`, { contributionId: root.id, reaction: "LIKE" });
    const switched = await apiCall(voter, "PATCH", `/api/words/${wordId}/contributions`, { contributionId: root.id, reaction: "DISLIKE" });
    expect(switched.data).toMatchObject({ likeCount: 1, dislikeCount: 1, viewerReaction: "DISLIKE" });
    await apiCall(voter, "PATCH", `/api/words/${wordId}/contributions`, { contributionId: root.id, reaction: null });
    await voter.reload();
    const publicBeforeReply = await apiCall(voter, "GET", `/api/words/${wordId}/contributions`);
    const publicItems = publicBeforeReply.data.items as Array<{ id: string; author: { name: string; image: string | null } | null }>;
    expect(publicItems.find((item) => item.id === root.id)).toMatchObject({
      likeCount: 1, dislikeCount: 0, viewerReaction: null, replyCount: 0, author: { name: "Visible Contributor", image: null },
    });
    expect(publicItems.find((item) => item.id === maskedRoot.id)?.author).toEqual({ name: "xxx***", image: null });
    expect(publicItems.find((item) => item.id === imageRoot.id)?.author).toEqual({ name: "Avatar Contributor", image: avatarImage });
    const publicJson = JSON.stringify(publicBeforeReply.data);
    const publicHtml = await voter.locator("#contributions").innerHTML();
    for (const privateValue of [
      authorEmail, authorId, mobileEmail, mobileId, threadAuthorEmail, threadAuthorId,
      imageAuthorEmail, imageAuthorId, "masked.invalid",
    ]) {
      expect(publicJson).not.toContain(privateValue);
      expect(publicHtml).not.toContain(privateValue);
    }
    const contributionList = voter.locator("#contributions ul > li");
    await expect(contributionList.filter({ hasText: rootBody }).getByText("Visible Contributor", { exact: true })).toBeVisible();
    await expect(contributionList.filter({ hasText: maskedBody }).getByText("xxx***", { exact: true })).toBeVisible();
    const imageCard = contributionList.filter({ hasText: imageBody });
    await expect(imageCard.locator("img")).toBeVisible();
    await expect(imageCard.locator("img")).toHaveAttribute("src", avatarImage);

    const replyBody = `Pending reply ${stamp}`;
    const replyResponse = await apiCall(author, "POST", `/api/words/${wordId}/contributions`, { requestId: crypto.randomUUID(), kind: "COMMENT", body: replyBody, parentId: root.id });
    expect(replyResponse.status).toBe(201);
    let thread = await apiCall(voter, "GET", `/api/words/${wordId}/contributions?parentId=${root.id}`);
    expect(thread.data.items).toHaveLength(0);
    await moderator.goto("/moderation/contributions");
    const pendingCard = moderator.locator("article", { hasText: replyBody });
    await expect(pendingCard).toContainText(rootBody);
    await pendingCard.getByRole("button", { name: "Duyệt", exact: true }).click();
    await expect(moderator.locator("article", { hasText: replyBody })).toHaveCount(0);
    thread = await apiCall(voter, "GET", `/api/words/${wordId}/contributions?parentId=${root.id}`);
    expect(thread.data.items.map((item: { body: string }) => item.body)).toContain(replyBody);
    const nested = await apiCall(author, "POST", `/api/words/${wordId}/contributions`, { requestId: crypto.randomUUID(), kind: "COMMENT", body: "Nested", parentId: thread.data.items[0].id });
    expect(nested.status).toBe(400);

    const replyRows = Array.from({ length: 21 }, (_, index) => ({
      wordId, parentId: root.id, authorId: index === 0 ? threadAuthorId : mobileId, requestId: crypto.randomUUID(),
      kind: "COMMENT" as const, status: "APPROVED" as const, body: `Paginated reply ${index}`,
      createdAt: new Date(Date.now() - index * 1000), reviewedAt: new Date(), reviewerId: "e2e-moderator",
    }));
    await db.wordContribution.createMany({ data: replyRows });
    thread = await apiCall(voter, "GET", `/api/words/${wordId}/contributions?parentId=${root.id}`);
    expect(thread.data.items).toHaveLength(20);
    expect(thread.data.nextCursor).toBeTruthy();
    const older = await apiCall(voter, "GET", `/api/words/${wordId}/contributions?parentId=${root.id}&cursor=${encodeURIComponent(thread.data.nextCursor)}`);
    expect(older.data.items.length).toBeGreaterThan(0);

    await apiCall(voter, "PATCH", `/api/words/${wordId}/contributions`, { contributionId: root.id, reaction: "LIKE" });
    await voter.setViewportSize({ width: 1440, height: 900 });
    await voter.reload();
    const contributions = voter.locator("#contributions");
    const rootCard = contributions.locator("ul > li").filter({ hasText: rootBody });
    await rootCard.getByRole("button", { name: /Xem \d+ trả lời/ }).click();
    await expect(rootCard.getByRole("button", { name: "Thích", exact: true }).first()).toHaveAttribute("aria-pressed", "true");
    await contributions.evaluate((element) => element.scrollIntoView({ block: "start" }));
    await voter.screenshot({ path: testInfo.outputPath("detail-1440x900.png") });
    await voter.setViewportSize({ width: 320, height: 568 });
    await rootCard.evaluate((element) => window.scrollTo(0, window.scrollY + element.getBoundingClientRect().top - 120));
    expect(await voter.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await voter.screenshot({ path: testInfo.outputPath("detail-320x568.png") });
    await rootCard.getByRole("button", { name: "Trả lời", exact: true }).click();
    const replyTextarea = voter.locator(`#reply-body-${root.id}`);
    await replyTextarea.scrollIntoViewIfNeeded();
    await expect(replyTextarea).toBeFocused();
    await expect(voter.getByRole("button", { name: "Gửi để duyệt", exact: true })).toBeInViewport();
    expect(await voter.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await voter.screenshot({ path: testInfo.outputPath("reply-composer-320x568.png") });
    const replyDraft = `Reply draft ${stamp}`;
    await replyTextarea.fill(replyDraft);
    await rootCard.getByRole("button", { name: "Trả lời", exact: true }).click();
    await expect(replyTextarea).toHaveValue(replyDraft);
    await expect(replyTextarea).toBeFocused();

    const pendingUnderRoot = await apiCall(author, "POST", `/api/words/${wordId}/contributions`, { requestId: crypto.randomUUID(), kind: "COMMENT", body: `Conflict reply ${stamp}`, parentId: root.id });
    expect(pendingUnderRoot.status).toBe(201);
    await moderator.setViewportSize({ width: 1440, height: 900 });
    await moderator.goto("/moderation/contributions");
    const pendingReplyCard = moderator.locator("article", { hasText: `Conflict reply ${stamp}` });
    await expect(pendingReplyCard).toContainText(rootBody);
    await pendingReplyCard.scrollIntoViewIfNeeded();
    await moderator.screenshot({ path: testInfo.outputPath("moderation-pending-reply-1440x900.png") });
    const hideTab = await moderator.context().newPage();
    await hideTab.goto(`/moderation/contributions?status=approved`);
    const approvedRoot = hideTab.locator("article").filter({ has: hideTab.getByText(rootBody, { exact: true }) });
    await approvedRoot.getByRole("button", { name: "Ẩn", exact: true }).click();
    await expect(approvedRoot).toHaveCount(0);
    await hideTab.close();
    await pendingReplyCard.getByRole("button", { name: "Duyệt", exact: true }).click();
    await expect(moderator.locator('p[role="alert"]')).toContainText("Mục này đã được duyệt");
    expect((await apiCall(voter, "GET", `/api/words/${wordId}/contributions?parentId=${root.id}`)).status).toBe(404);
    expect((await apiCall(author, "POST", `/api/words/${wordId}/contributions`, { requestId: crypto.randomUUID(), kind: "COMMENT", body: "Hidden", parentId: root.id })).status).toBe(404);
    expect((await apiCall(voter, "PATCH", `/api/words/${wordId}/contributions`, { contributionId: replyResponse.data.id, reaction: "LIKE" })).status).toBe(404);
    expect((await apiCall(voter, "PATCH", `/api/words/${wordId}/contributions`, { contributionId: "missing-contribution", reaction: "LIKE" })).status).toBe(404);
    expect((await apiCall(voter, "PATCH", `/api/words/${wordId}/contributions`, { contributionId: root.id, reaction: "BAD" })).status).toBe(400);
    const otherWord = await db.word.findFirstOrThrow({ where: { id: { not: wordId } }, select: { id: true } });
    expect((await apiCall(voter, "PATCH", `/api/words/${otherWord.id}/contributions`, { contributionId: root.id, reaction: "LIKE" })).status).toBe(404);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
