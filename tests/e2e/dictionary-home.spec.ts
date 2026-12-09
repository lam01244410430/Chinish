import { randomBytes, randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { expect, test, type Browser, type Page } from "@playwright/test";

// Piece A: dictionary home landing — layout, history, streak, community
// menu, exam board, shell, and signed-out/empty states. Fixtures use a
// unique prefix so parallel specs never collide; names are synthetic
// fixture labels, never the mockup's sample names (Minh Anh, Quốc Bảo,
// Thu Hằng must not appear in production renders).
const db = new PrismaClient();
const prefix = `e2e-dictionary-home-${Date.now()}-`;
const password = randomBytes(18).toString("base64url");
const stamp = `home-${Date.now()}`;

const HISTORY_KEY = "chinish.web.dictionary.history.v1";
const STREAK_DAYS_KEY = "chinish.web.dictionary.streak-days.v1";

const adminId = `${prefix}admin`;
const aId = `${prefix}a`;
const bId = `${prefix}b`;
const cId = `${prefix}c`;
const dId = `${prefix}d`;
const eId = `${prefix}e`;
const aEmail = `${prefix}a@example.com`;

let words: { id: string; simplified: string; pinyin: string }[] = [];
let mingyunId = "";

function sections(correct1: number, correct2: number) {
  return [
    { kind: "listening", correct: correct1, total: 30, ungraded: 0 },
    { kind: "reading", correct: correct2, total: 30, ungraded: 0 },
  ];
}

test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL!);
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("Dictionary home fixtures require a local test database");
  }
  const found = await db.word.findMany({
    where: { simplified: { in: ["你好", "学习", "命运", "坚持"] } },
    select: { id: true, simplified: true, pinyinMarks: true },
  });
  const bySimplified = new Map(found.map((w) => [w.simplified, w]));
  for (const hanzi of ["你好", "学习", "命运", "坚持"]) {
    const word = bySimplified.get(hanzi);
    if (!word) throw new Error(`Dictionary home fixture word missing: ${hanzi}`);
    words.push({ id: word.id, simplified: word.simplified, pinyin: word.pinyinMarks });
  }
  mingyunId = bySimplified.get("命运")!.id;

  const passwordHash = await bcrypt.hash(password, 10);
  await db.user.createMany({
    data: [
      { id: adminId, email: `${prefix}admin@example.com`, name: "Admin Chinish", passwordHash },
      { id: aId, email: aEmail, name: "Thí sinh A", passwordHash, showOnLeaderboard: true },
      { id: bId, email: `${prefix}b@example.com`, name: "Thí sinh B", passwordHash, showOnLeaderboard: true },
      { id: cId, email: `${prefix}c@example.com`, name: "Thí sinh C", passwordHash, showOnLeaderboard: true },
      { id: dId, email: `${prefix}d@example.com`, name: "Thí sinh D", passwordHash },
      { id: eId, email: `${prefix}e@example.com`, name: "Thí sinh E", passwordHash, showOnLeaderboard: true },
    ],
  });
  const now = new Date();
  const hour = 3_600_000;
  await db.examAttempt.createMany({
    data: [
      { userId: aId, standard: "3.0", level: 3, paper: {}, keys: {}, submittedAt: now, result: sections(27, 27) },
      { userId: bId, standard: "3.0", level: 4, paper: {}, keys: {}, submittedAt: new Date(now.getTime() - hour), result: sections(24, 24) },
      { userId: cId, standard: "3.0", level: 3, paper: {}, keys: {}, submittedAt: new Date(now.getTime() - 2 * hour), result: sections(21, 21) },
      // Best ratio (57/60) but not opted in — must never appear.
      { userId: dId, standard: "3.0", level: 3, paper: {}, keys: {}, submittedAt: now, result: sections(28, 29) },
      // Perfect but never submitted — must never appear.
      { userId: eId, standard: "3.0", level: 5, paper: {}, keys: {}, submittedAt: null, result: sections(30, 30) },
    ],
  });
  const authors = [adminId, aId, bId];
  const posts = await Promise.all(
    [0, 1, 2].map((i) =>
      db.wordContribution.create({
        data: {
          wordId: mingyunId,
          authorId: authors[i]!,
          requestId: randomUUID(),
          kind: "COMMENT",
          status: "APPROVED",
          body: `Bài hỏi đáp ${stamp} số ${i + 1}: 命运 và 运命 khác nhau thế nào ạ?`,
          createdAt: new Date(now.getTime() - i * hour),
          reviewedAt: now,
          reviewerId: adminId,
        },
      }),
    ),
  );
  await db.wordContribution.create({
    data: {
      wordId: mingyunId,
      parentId: posts[0]!.id,
      authorId: bId,
      requestId: randomUUID(),
      kind: "COMMENT",
      status: "APPROVED",
      body: `Trả lời ${stamp}: hai từ này khác nhau ở thứ tự.`,
      createdAt: new Date(now.getTime() - 30 * 60_000),
      reviewedAt: now,
      reviewerId: adminId,
    },
  });
  await db.wordContributionReaction.create({
    data: { contributionId: posts[0]!.id, userId: bId, kind: "LIKE" },
  });
});

test.afterAll(async () => {
  await db.user.deleteMany({ where: { id: { startsWith: prefix } } });
  await db.$disconnect();
});

async function login(page: Page, email: string) {
  await page.goto("/login?next=/");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/");
  await expect(page.locator("header a[href='/profile']")).toBeVisible();
}

function lastUtcDays(n: number): string[] {
  const days: string[] = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    days.push(d.toISOString().slice(0, 10));
  }
  return days;
}

async function seededContext(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const history = words.map((w, i) => ({
    wordId: w.id,
    hanzi: w.simplified,
    pinyin: w.pinyin,
    lookedUpAt: new Date(Date.now() - i * 3_600_000).toISOString(),
  }));
  await ctx.addInitScript(
    ({ historyKey, streakKey, historyValue, days }) => {
      window.localStorage.setItem(historyKey, JSON.stringify(historyValue));
      window.localStorage.setItem(streakKey, JSON.stringify(days));
    },
    { historyKey: HISTORY_KEY, streakKey: STREAK_DAYS_KEY, historyValue: history, days: lastUtcDays(5) },
  );
  return ctx;
}

test("home landing: desktop layout, real HSK counts, exam medals, empty states", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.locator("[data-home-landing]")).toBeVisible();
  // No hero/intro cards: the old landing copy is gone.
  await expect(page.locator("main")).not.toContainText("Học tiếng Trung mỗi ngày");
  await expect(page.locator("main")).not.toContainText("Chào mừng");
  // Search pill is 640px wide and centred at 1440px.
  const pill = page.locator("[data-home-landing] [role='search'] > div").first();
  const pillBox = await pill.boundingBox();
  expect(pillBox?.width).toBeGreaterThan(600);
  expect(pillBox?.width).toBeLessThan(660);
  // No word/sentence-count line under the search bar.
  await expect(page.locator("main")).not.toContainText("mục từ");
  // HSK bands carry the real counts (vi grouping: 5636 renders as 5.636).
  const hsk = page.getByTestId("home-hsk-bands");
  await expect(hsk.getByRole("link", { name: "HSK 1 · 500 mục từ" })).toBeVisible();
  await expect(hsk.getByRole("link", { name: /HSK 7–9 · 5\.636 mục từ/ })).toBeVisible();
  // Signed-out, no local history: honest empty states.
  await expect(page.getByTestId("home-recents")).toContainText("Chưa có tra cứu gần đây");
  await expect(page.getByTestId("home-streak")).toContainText("Tra từ đầu tiên để thắp lửa.");
  // Exam board: the three opted-in fixture rows in ratio order, with real
  // fractions; the non-opted-in 57/60 and the unsubmitted attempt never show.
  const board = page.getByTestId("home-exam-board");
  await expect(board).toContainText("Thí sinh A");
  await expect(board).toContainText("54/60");
  await expect(board).toContainText("Thí sinh B");
  await expect(board).toContainText("48/60");
  await expect(board).toContainText("Thí sinh C");
  await expect(board).toContainText("42/60");
  await expect(board).not.toContainText("Thí sinh D");
  await expect(board).not.toContainText("57/60");
  await expect(board).not.toContainText("Thí sinh E");
  await expect(board.locator("li").first()).toContainText("Thí sinh A");
  // No mockup sample names anywhere on the page.
  await expect(page.locator("main")).not.toContainText("Minh Anh");
  await expect(page.locator("main")).not.toContainText("Quốc Bảo");
  await expect(page.locator("main")).not.toContainText("Thu Hằng");
  // No D04 anywhere.
  await expect(page.locator("main")).not.toContainText("D04");
  // Footer attribution is present.
  await expect(page.locator("footer")).toContainText("HSK 3.0 (ivankra/hsk30)");
  expect(errors).toEqual([]);
});

test("home landing: seeded history + 5-day streak", async ({ browser }) => {
  const ctx = await seededContext(browser);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto("/");
    const recents = page.getByTestId("home-recents");
    await expect(recents.locator("li")).toHaveCount(4);
    await expect(recents).toContainText("你好");
    await expect(recents).toContainText("学习");
    // The utilities history panel shows the same rows with bracketed
    // pinyin and real times.
    const panel = page.getByTestId("home-history-panel");
    await expect(panel.locator("li")).toHaveCount(4);
    await expect(panel).toContainText("命运 [mìng yùn]");
    // Streak: 5 lit days, next milestone 7, flame lit at tier 3. The week
    // row only covers the current UTC week (Mon–Sun), so the lit-day count
    // is the seeded days falling inside this week, not all 5.
    const streak = page.getByTestId("home-streak");
    await expect(streak).toContainText("Đã giữ 5/7 ngày · còn 2 ngày nữa");
    await expect(streak.getByTestId("streak-flame")).toHaveAttribute("data-lit", "true");
    await expect(streak.getByTestId("streak-flame")).toHaveAttribute("data-tier", "3");
    const now = new Date();
    const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7)));
    const weekStart = monday.toISOString().slice(0, 10);
    const expectedLit = lastUtcDays(5).filter((day) => day >= weekStart).length;
    await expect(streak.locator("[aria-label*='đã tra từ']")).toHaveCount(expectedLit);
    expect(errors).toEqual([]);
  } finally {
    await ctx.close();
  }
});

test("home landing: recent delete syncs to the history panel", async ({ browser }) => {
  const ctx = await seededContext(browser);
  const page = await ctx.newPage();
  try {
    await page.goto("/");
    const recents = page.getByTestId("home-recents");
    const panel = page.getByTestId("home-history-panel");
    await expect(recents.locator("li")).toHaveCount(4);
    await recents.locator("li").first().getByRole("button", { name: /khỏi lịch sử/ }).click();
    await expect(recents.locator("li")).toHaveCount(3);
    await expect(recents).not.toContainText("你好");
    await expect(panel.locator("li")).toHaveCount(3);
    await expect(panel).not.toContainText("你好");
  } finally {
    await ctx.close();
  }
});

test("home landing: community menu, honest unavailable feedback, exam tabs", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  const community = page.getByTestId("home-community");
  await expect(community).toContainText(`Bài hỏi đáp ${stamp} số 1`);
  await expect(community).toContainText(`Bài hỏi đáp ${stamp} số 2`);
  await expect(community).toContainText(`Bài hỏi đáp ${stamp} số 3`);
  // First card carries the real like + reply counts.
  const first = community.locator("article").first();
  await expect(first).toContainText("Thích 1");
  await expect(first).toContainText("Bình luận 1");
  // Open the ⋮ menu and screenshot it.
  await first.getByRole("button", { name: /Quản trị viên|Admin Chinish/ }).click();
  await expect(page.getByRole("menuitem", { name: "Báo xấu" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Chặn" })).toBeVisible();
  await page.screenshot({ path: "test-results/dictionary-home/menu-open.png" });
  await page.getByRole("menuitem", { name: "Báo xấu" }).click();
  await expect(first).toContainText("Tính năng báo xấu chưa khả dụng.");
  await expect(page.getByRole("menuitem", { name: "Báo xấu" })).toHaveCount(0);
  // Exam tabs: non-HSK exams are honest empty states; HSK returns the rows.
  const board = page.getByTestId("home-exam-board");
  await board.getByRole("button", { name: "HSKK", exact: true }).click();
  await expect(board).toContainText("Chưa có kết quả HSKK công khai.");
  await board.getByRole("button", { name: "HSK", exact: true }).click();
  await expect(board).toContainText("Thí sinh A");
  expect(errors).toEqual([]);
});

test("home landing: signed-in save flow via the history panel", async ({ page }) => {
  await login(page, aEmail);
  // A real lookup through the search box records local history (on this
  // base the detail page itself does not mount the recorder yet — that
  // mount lands with Piece B — so the search flow is the recording path).
  await page.goto("/");
  await page.getByRole("combobox", { name: "Nhập chữ Hán" }).fill("命运");
  await page.getByRole("option", { name: /命运/ }).first().click();
  await expect(page).toHaveURL(/\/dictionary\/[0-9a-f]{16}$/);
  await page.goto("/");
  const panel = page.getByTestId("home-history-panel");
  const row = panel.locator("li", { hasText: "命运" }).first();
  await expect(row).toBeVisible();
  const saveButton = row.getByRole("button", { name: /Lưu để ôn|Đã lưu/ });
  await expect(saveButton).toHaveAttribute("aria-pressed", "false");
  await saveButton.click();
  await expect(saveButton).toHaveAttribute("aria-pressed", "true");
  // Reload: the status API reports the saved state back.
  await page.reload();
  const rowAfter = page.getByTestId("home-history-panel").locator("li", { hasText: "命运" }).first();
  await expect(rowAfter.getByRole("button", { name: /Lưu để ôn|Đã lưu/ })).toHaveAttribute("aria-pressed", "true");
});

test("home landing: mobile flow, one-row header, no overflow", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto("/");
    await expect(page.locator("[data-home-landing]")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= 390)).toBe(true);
    // Mobile header is one row: nav is hidden, header stays 56px.
    const headerBox = await page.locator("header").boundingBox();
    expect(headerBox?.height).toBeLessThanOrEqual(60);
    await expect(page.locator("header nav")).toBeHidden();
    // No banner on mobile.
    await expect(page.locator("[data-home-landing] [aria-label='Banner — để gắn thêm nội dung sau']")).toBeHidden();
    // Single-column order: recents, HSK, utilities, streak, community, exam.
    const order = ["home-recents", "home-hsk-bands", "home-utilities", "home-streak", "home-community", "home-exam-board"];
    const tops: number[] = [];
    for (const id of order) {
      const box = await page.getByTestId(id).boundingBox();
      tops.push(box?.y ?? -1);
    }
    for (let i = 1; i < tops.length; i++) expect(tops[i]!).toBeGreaterThan(tops[i - 1]!);
    await page.screenshot({ path: "test-results/dictionary-home/home-390.png" });
    expect(errors).toEqual([]);
  } finally {
    await ctx.close();
  }
});

test("home landing: no body overflow at 320px", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 800 } });
  const page = await ctx.newPage();
  try {
    await page.goto("/");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= 320)).toBe(true);
  } finally {
    await ctx.close();
  }
});

test("home landing: desktop screenshot with real data", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("home-exam-board")).toContainText("Thí sinh A");
  await page.screenshot({ path: "test-results/dictionary-home/home-1440.png" });
});
