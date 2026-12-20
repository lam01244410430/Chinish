import { randomBytes, randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import type { ExerciseKey } from "../../src/server/types";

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
  await expect(page.locator("[data-site-header]").getByRole("button", { name: /^Menu tài khoản của / })).toBeVisible();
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

async function seededContext(browser: Browser, motion?: "no-preference") {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    ...(motion ? { reducedMotion: motion } : {}),
  });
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

test("home landing: desktop layout, real HSK counts, exam medals, no empty notes", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.locator("[data-home-landing]")).toBeVisible();
  const banner = page.getByTestId("home-banner");
  await expect(banner.getByRole("heading")).toHaveText("Học tiếng Trung mỗi ngày");
  await expect(banner).toContainText("Tra từ, học từ, ôn tập — tất cả trong một nơi.");
  await expect(banner.getByRole("link", { name: "Bắt đầu học" })).toHaveAttribute("href", "/learn");
  const utilities = page.getByTestId("home-utility-grid");
  await expect(utilities.getByTestId("home-learn-card")).toHaveAttribute("href", "/login?next=%2F%23home-utilities-title");
  await expect(utilities.getByRole("link", { name: "Ôn tập Ôn từ đã lưu bằng thẻ ghi nhớ." })).toHaveAttribute("href", "/review");
  await expect(utilities.getByRole("link", { name: "Thi thử Thi thử HSK, HSKK, TOCFL, BCT, YCT." })).toHaveAttribute("href", "/exam");
  await expect(page.locator("main")).not.toContainText("Chào mừng");
  // No word/sentence-count line under the search bar.
  await expect(page.locator("main")).not.toContainText("mục từ");
  // HSK bands carry the real counts (vi grouping: 5636 renders as 5.636).
  const hsk = page.getByTestId("home-hsk-bands");
  await expect(hsk.getByRole("link", { name: "HSK 1 · 500 mục từ" })).toBeVisible();
  await expect(hsk.getByRole("link", { name: /HSK 7-9 · 5\.636 mục từ/ })).toBeVisible();
  // Signed-out, no local history: recents/history sections are omitted
  // entirely and the streak card carries no empty-state message.
  await expect(page.getByTestId("home-recents")).toHaveCount(0);
  await expect(page.getByTestId("home-history-panel")).toHaveCount(0);
  await expect(page.getByTestId("home-streak")).not.toContainText("Tra từ đầu tiên để thắp lửa.");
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
  await expect(page.locator("footer")).toContainText("Chinish © 2026");
  await expect(page.locator("footer")).not.toContainText(/CC-CEDICT|CVDICT|Tatoeba|ivankra/);
  expect(errors).toEqual([]);
});

test("home landing: seeded history + 5-day streak", async ({ browser }) => {
  const ctx = await seededContext(browser, "no-preference");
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
    // Week-row animation (reused Piece A flame + new strip): lit cells pop
    // in staggered, unlit cells stay static, today pulses, and the flame
    // itself keeps its approved 1.6s sway.
    const weekCells = streak.locator("ol li");
    await expect(weekCells).toHaveCount(7);
    const todayIndex = (now.getUTCDay() + 6) % 7;
    // Lit cells are the seeded days ending today (indices
    // todayIndex - expectedLit + 1 .. todayIndex), not the last
    // `expectedLit` cells of the week.
    for (let i = 0; i < 7; i++) {
      const flame = weekCells.nth(i).locator("span").first();
      const lit = i <= todayIndex && i > todayIndex - expectedLit;
      await expect(flame).toHaveCSS("animation-name", lit ? /weekDayPop/ : "none");
    }
    await expect(weekCells.nth(todayIndex)).toHaveCSS("animation-name", /weekDayPulse/);
    await expect(streak.getByTestId("streak-flame").locator("g").first()).toHaveCSS("animation-name", /flameSway/);
    expect(errors).toEqual([]);
  } finally {
    await ctx.close();
  }
});

test("home landing: complete week pops the Sunday cell", async ({ browser }) => {
  // Freeze the clock on a Sunday at noon UTC so the whole Mon–Sun week is
  // past, then seed exactly that week's 7 days: all lit, count 7, tier 7.
  const now = new Date();
  const sunday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 7) % 7), 12));
  const monday = new Date(sunday.getTime() - 6 * 86_400_000);
  const weekDays = Array.from({ length: 7 }, (_, i) => new Date(monday.getTime() + i * 86_400_000).toISOString().slice(0, 10));
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  await ctx.addInitScript(({ key, days }) => {
    window.localStorage.setItem(key, JSON.stringify(days));
  }, { key: STREAK_DAYS_KEY, days: weekDays });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.clock.setFixedTime(sunday);
    await page.goto("/");
    const streak = page.getByTestId("home-streak");
    await expect(streak).toContainText("Đã giữ 7/10 ngày");
    await expect(streak.getByTestId("streak-flame")).toHaveAttribute("data-tier", "7");
    const cells = streak.locator("ol li");
    await expect(cells.nth(6).locator("span").first()).toHaveCSS("animation-name", /weekDayMilestonePop/);
    // The other lit cells keep the plain staggered pop.
    await expect(cells.nth(0).locator("span").first()).toHaveCSS("animation-name", /weekDayPop/);
    // Freezing the clock moves the client date (last Sunday) away from the
    // server-rendered date, so the date-driven SSR content (word of day)
    // hydrates with different text: React error #418. That is a
    // clock-freeze artifact, not a product error — fail on anything else.
    expect(errors.filter((e) => !e.includes("Minified React error #418"))).toEqual([]);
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

test("home landing: community cards scroll and empty exam tabs give feedback", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/");
  const community = page.getByTestId("home-community");
  await expect(community).toContainText(`Bài hỏi đáp ${stamp} số 1`);
  await expect(community).toContainText(`Bài hỏi đáp ${stamp} số 2`);
  await expect(community).toContainText(`Bài hỏi đáp ${stamp} số 3`);
  const scroller = page.getByTestId("home-community-scroll");
  const third = scroller.locator("article").nth(2);
  expect(await scroller.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  await third.scrollIntoViewIfNeeded();
  await expect(third).toBeInViewport({ ratio: 0.95 });
  expect(await scroller.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  // First card carries the real like + reply counts.
  const first = community.locator("article").first();
  await expect(first).toContainText("Thích 1");
  await expect(first).toContainText("Bình luận 1");
  // No ⋮ menu: report/block had no backend, so no dead menu ships.
  await expect(first.getByRole("button", { name: /Quản trị viên|Admin Chinish/ })).toHaveCount(0);
  await expect(page.getByRole("menuitem")).toHaveCount(0);
  // Non-HSK exams explain why there are no rows; HSK returns the rows.
  const board = page.getByTestId("home-exam-board");
  await board.getByRole("button", { name: "HSKK", exact: true }).click();
  await expect(board.getByText("Bảng xếp hạng này chưa có kết quả.", { exact: true })).toBeVisible();
  await expect(board.locator("li")).toHaveCount(0);
  await board.getByRole("button", { name: "HSK", exact: true }).click();
  await expect(board).toContainText("Thí sinh A");
  await expect(board.getByText("Bảng xếp hạng này chưa có kết quả.", { exact: true })).toHaveCount(0);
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
  await expect(page).toHaveURL(`/dictionary/${encodeURIComponent("命运")}`);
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

test("home landing: mobile utility links preserve guest return paths", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [href, next] of [
    ["/login?next=%2F%23home-utilities-title", "/#home-utilities-title"],
    ["/review", "/review"],
    ["/exam", "/exam"],
  ]) {
    await page.goto("/");
    await page.getByTestId("home-utility-grid").locator(`a[href="${href}"]`).click();
    await expect(page).toHaveURL((url) => url.pathname === "/login" && url.searchParams.get("next") === next);
  }
});

async function renderedLines(locator: Locator) {
  await expect(locator).toBeVisible();
  return locator.evaluate(async (element) => {
    await document.fonts.ready;
    const node = element.firstChild!;
    const range = document.createRange();
    const lines = new Map<number, string>();
    for (let i = 0; i < node.textContent!.length; i++) {
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const top = range.getBoundingClientRect().top;
      lines.set(top, (lines.get(top) ?? "") + node.textContent![i]);
    }
    return [...lines.values()].map((line) => line.trim());
  });
}

const geometrySelectors = {
  main: "main.site-main",
  landing: "[data-home-landing]",
  hero: '[data-testid="home-search-hero"]',
  grid: '[data-testid="home-grid"]',
  form: '[data-search-variant="home"]',
  pill: '[data-search-variant="home"] [data-search-pill]',
  header: "header[data-site-header]",
  headerInner: "header[data-site-header] > .site-container",
  utilitySection: '[data-testid="home-utilities"]',
  utilities: '[data-testid="home-utility-grid"]',
  learn: '[data-testid="home-utility-grid"] > :first-child',
  rightStack: '[data-testid="home-utility-stack"]',
  play: '[data-testid="home-learn-play"]',
  banner: '[data-testid="home-banner"]',
  history: '[data-testid="home-history-panel"]',
  recents: '[data-testid="home-recents"]',
  hsk: '[data-testid="home-hsk-bands"]',
  streak: '[data-testid="home-streak"]',
  board: '[data-testid="home-exam-board"]',
  community: '[data-testid="home-community"]',
  left: '[data-home-column="left"]',
  center: '[data-home-column="center"]',
  right: '[data-home-column="right"]',
  saved: '[data-testid="home-recent-saved-words"]',
  daily: '[data-testid="home-word-of-day"]',
};

function measureHome(page: Page) {
  return page.evaluate(async (selectors) => {
    await document.fonts.ready;
    const boxes = Object.fromEntries(Object.entries(selectors).map(([name, selector]) => {
      const element = document.querySelector(selector);
      if (!element) return [name, null];
      const { x, y, width, height, bottom, right } = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const columns = Array.from(element.children, (child) => {
        const { x, width, right } = child.getBoundingClientRect();
        return { x, width, right };
      }).filter(({ width }) => width > 0).sort((a, b) => a.x - b.x);
      return [name, {
        x, y, width, height, bottom, right, columns,
        padding: parseFloat(style.paddingInlineStart),
        rowGap: parseFloat(style.rowGap),
        tracks: style.gridTemplateColumns,
        border: parseFloat(style.borderBottomWidth),
        maxWidth: style.maxWidth,
        scrollWidth: element.scrollWidth,
        display: style.display,
        columnGap: style.columnGap,
        state: element.getAttribute("data-home-state"),
      }];
    })) as Record<keyof typeof selectors, {
      x: number; y: number; width: number; height: number; bottom: number; right: number;
      columns: { x: number; width: number; right: number }[];
      padding: number; rowGap: number; tracks: string; border: number;
      maxWidth: string; scrollWidth: number; display: string; columnGap: string; state: string | null;
    } | null>;
    return {
      viewport: innerWidth,
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      scrollbarWidth: innerWidth - document.documentElement.clientWidth,
      boxes,
    };
  }, geometrySelectors);
}

function withinTwo(actual: number, expected: number) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(2);
}

for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`home landing: geometry at ${viewport.width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    const measured = await measureHome(page);
    const { boxes: b, clientWidth: width } = measured;
    await writeFile(testInfo.outputPath("geometry.json"), JSON.stringify(measured, null, 2));
    const desktop = width >= 1200;
    const landingWidth = desktop ? Math.min(width * 0.94, 1440) : width - 32;
    const sideTrack = (landingWidth - 40) / 3.55;
    const utilityWidth = (desktop ? sideTrack * 1.55 : landingWidth) - 42;

    expect(measured.scrollWidth).toBe(width);
    expect(measured.bodyScrollWidth).toBe(width);
    expect(b.recents).toBeNull();
    expect(b.history).toBeNull();
    for (const card of [b.saved!, b.daily!]) {
      expect(card.height).toBeGreaterThan(0);
      expect(card.scrollWidth).toBeLessThanOrEqual(card.width + 1);
    }
    withinTwo(b.main!.width, width);
    withinTwo(b.main!.scrollWidth, width);
    expect(b.main!.padding).toBe(desktop ? 0 : 16);
    if (desktop) expect(b.main!.maxWidth).toBe("none");
    withinTwo(b.landing!.width, landingWidth);
    withinTwo(b.hero!.width, landingWidth);
    withinTwo(b.grid!.width, landingWidth);
    withinTwo(b.landing!.x, (width - landingWidth) / 2);
    withinTwo(b.hero!.x, b.landing!.x);
    withinTwo(b.grid!.x, b.landing!.x);
    const tracks = b.grid!.tracks.split(" ").map(parseFloat);
    expect(tracks).toHaveLength(desktop ? 3 : 1);
    withinTwo(tracks[0]!, desktop ? sideTrack : landingWidth);
    withinTwo(b.grid!.y - b.hero!.bottom, desktop ? 24 : 20);
    if (desktop) {
      withinTwo(tracks[1]!, sideTrack * 1.55);
      withinTwo(tracks[2]!, sideTrack);
      const [left, center, right] = b.grid!.columns;
      withinTwo(center!.x - left!.right, 20);
      withinTwo(right!.x - center!.right, 20);
      b.grid!.columns.forEach((column, i) => withinTwo(column.width, tracks[i]!));
      withinTwo(b.streak!.x, b.grid!.x);
      withinTwo(b.board!.x, b.streak!.x);
      withinTwo(b.utilitySection!.x, center!.x);
      // No local history in a fresh context: recents/history are omitted,
      // so the right column tops at the HSK bands and community sits
      // directly under utilities.
      withinTwo(b.hsk!.x, right!.x);
      withinTwo(b.banner!.x, b.utilitySection!.x);
      withinTwo(b.banner!.width, tracks[1]!);
      withinTwo(b.banner!.y, b.streak!.y);
      withinTwo(b.banner!.y, b.hsk!.y);
      withinTwo(b.utilitySection!.y - b.banner!.bottom, 24);
      withinTwo(b.community!.y - b.utilitySection!.bottom, 24);
      withinTwo(b.board!.y - b.streak!.bottom, 20);
      withinTwo(b.saved!.y - b.hsk!.bottom, 20);
      withinTwo(b.daily!.y - b.board!.bottom, 20);
      withinTwo(b.saved!.x, b.right!.x);
      withinTwo(b.saved!.width, b.right!.width);
      withinTwo(b.daily!.x, b.left!.x);
      withinTwo(b.daily!.width, b.left!.width);
    } else {
      expect(b.grid!.rowGap).toBe(16);
      for (const column of [b.left!, b.center!, b.right!]) expect(column.display).toBe("contents");
      withinTwo(b.saved!.y - b.hsk!.bottom, 16);
      withinTwo(b.daily!.y - b.board!.bottom, 16);
      withinTwo(b.saved!.width, landingWidth);
      withinTwo(b.daily!.width, landingWidth);
    }
    expect(b.community!.y).toBeGreaterThan(b.utilities!.bottom);
    withinTwo(b.utilities!.width, utilityWidth);
    const utilityGap = desktop ? utilityWidth * 0.0277 : 12;
    withinTwo(b.rightStack!.x - b.learn!.right, utilityGap);
    withinTwo(b.learn!.width, (utilityWidth - utilityGap) / 2);
    withinTwo(b.rightStack!.width, b.learn!.width);
    withinTwo(b.play!.width, desktop ? 58 : 48);
    withinTwo(b.play!.height, b.play!.width);
    // Floating header card: 90% of the viewport, centred, sticky with a
    // 16px desktop / 12px mobile top gap; inner fills the card.
    withinTwo(b.header!.width, width * 0.9);
    withinTwo(b.header!.x, width * 0.05);
    withinTwo(b.header!.y, desktop ? 16 : 12);
    withinTwo(b.headerInner!.width, b.header!.width);
    withinTwo(b.headerInner!.x, b.header!.x);
    // Mobile inner padding is 8px: the 90% card at 390px leaves only
    // ~319px at px-4, but the guest row needs ~337px (logo text + locale
    // pill + login) — px-4 clipped the logo behind the locale pill.
    expect(b.headerInner!.padding).toBe(desktop ? 24 : 8);
    withinTwo(b.headerInner!.height, desktop ? Math.min(64, Math.max(56, width * 0.03333)) : 56);
    expect(b.header!.border).toBe(0);
    const searchInset = desktop ? 33 : 21;
    const pillWidth = Math.min(672, landingWidth - 2 * searchInset);
    withinTwo(b.form!.width, pillWidth);
    withinTwo(b.pill!.width, pillWidth);
    withinTwo(b.pill!.x, b.hero!.x + searchInset);
    withinTwo(b.pill!.height, desktop ? Math.min(64, Math.max(52, width * 0.03333)) : 48);

    const input = page.getByRole("combobox", { name: "Nhập chữ Hán" });
    await expect(input).not.toBeFocused();
    await page.screenshot({ path: testInfo.outputPath("home.png"), fullPage: true });
    await page.getByTestId("home-utility-grid").screenshot({ path: testInfo.outputPath("utilities.png") });
    for (const section of ["home-recent-saved-words", "home-word-of-day", "home-learn-card"]) {
      await page.getByTestId(section).screenshot({ path: testInfo.outputPath(`${section}.png`) });
    }
    await page.getByTestId("home-hsk-bands").getByRole("link").last().focus();
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("home-recent-saved-action")).toBeFocused();
    const destinations = page.getByTestId("home-utility-grid").getByRole("link");
    if (desktop) {
      await page.keyboard.press("Tab");
      await expect(page.getByTestId("home-banner").getByRole("link")).toBeFocused();
    }
    for (const link of await destinations.all()) {
      await page.keyboard.press("Tab");
      await expect(link).toBeFocused();
    }
    await input.focus();
    const pill = page.locator(geometrySelectors.pill);
    for (const state of ["empty-focus", "typed-focus"]) {
      if (state === "typed-focus") await input.fill("命运");
      const box = (await pill.boundingBox())!;
      withinTwo(box.width, b.pill!.width);
      withinTwo(box.height, b.pill!.height);
      withinTwo(box.x, b.pill!.x);
      withinTwo(box.y + await page.evaluate(() => scrollY), b.pill!.y);
      await expect(pill).toHaveCSS("border-top-width", "1px");
      await expect(pill).not.toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
      expect(await pill.evaluate((element) => getComputedStyle(element, "::after").content)).toBe("none");
      await pill.screenshot({ path: testInfo.outputPath(`search-${state}.png`) });
    }
  });
}

test("home landing: flame glyph alignment at desktop and mobile widths", async ({ page }, testInfo) => {
  const measurements = [];
  for (const width of [1920, 1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const flame = page.getByTestId("streak-flame");
    await expect(flame).toHaveAttribute("data-lit", "false");
    await expect(flame.locator("path").first()).toHaveAttribute("fill", "#d0d5dd");
    await flame.screenshot({ path: testInfo.outputPath(`neutral-${width}.png`) });
    for (const count of [5, 10, 100, 300]) {
      await page.evaluate(([key, days]) => localStorage.setItem(key, JSON.stringify(days)), [STREAK_DAYS_KEY, lastUtcDays(count)] as const);
      await page.reload();
      const number = flame.locator("text");
      await expect(flame).toHaveAttribute("data-lit", "true");
      await expect(number).toHaveText(String(count));
      const measure = () => number.evaluate(async (element) => {
        await document.fonts.ready;
        const text = element as SVGTextElement;
        const style = getComputedStyle(text);
        const canvas = document.createElement("canvas").getContext("2d")!;
        canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const glyph = canvas.measureText(text.textContent!);
        const svg = text.ownerSVGElement!;
        const envelope = svg.getBoundingClientRect().width;
        const center = text.y.baseVal.getItem(0).value + (glyph.actualBoundingBoxDescent - glyph.actualBoundingBoxAscent) / 2;
        return { envelope, offset: (center - 52) * envelope / svg.viewBox.baseVal.width };
      });
      await expect.poll(async () => Math.abs((await measure()).offset)).toBeLessThanOrEqual(2);
      const measured = await measure();
      expect(measured.envelope).toBe(width >= 1200 ? 64 : 72);
      measurements.push({ width, count, ...measured });
      await flame.screenshot({ path: testInfo.outputPath(`lit-${width}-${count}.png`) });
    }
    await page.evaluate((key) => localStorage.removeItem(key), STREAK_DAYS_KEY);
  }
  await writeFile(testInfo.outputPath("flame-geometry.json"), JSON.stringify(measurements, null, 2));
});

test("home landing: shell at desktop breakpoints", async ({ page }) => {
  for (const width of [1024, 1199, 1200, 1279, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const { boxes: b, scrollWidth, clientWidth } = await measureHome(page);
    expect(scrollWidth).toBe(clientWidth);
    const desktop = width >= 1200;
    expect(b.grid!.tracks.split(" ")).toHaveLength(desktop ? 3 : 1);
    withinTwo(b.landing!.width, desktop ? Math.min(clientWidth * 0.94, 1440) : clientWidth - 48);
    if (desktop) await expect(page.getByTestId("home-banner")).toBeVisible();
    else await expect(page.getByTestId("home-banner")).toBeHidden();
  }

  for (const width of [1920, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const { path, desktopWidth } of [
      { path: "/dictionary?mode=results&level=1", desktopWidth: 1408 },
      { path: "/login", desktopWidth: 1024 },
    ]) {
      await page.goto(path);
      const main = page.locator("main.site-main");
      withinTwo((await main.boundingBox())!.width, width === 390 ? 390 : desktopWidth);
      await expect(main).toHaveCSS("padding-inline-start", width === 1920 && desktopWidth === 1408 ? "32px" : "16px");
    }
  }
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
    await expect(page.getByTestId("home-banner")).toBeHidden();
    await expect(page.getByRole("link", { name: "Bắt đầu học" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Chinish" })).toHaveText("Chinish");
    const utilities = page.getByTestId("home-utility-grid");
    const description = (text: string) => utilities.getByText(text, { exact: true });
    await expect(description("Đăng nhập để xem bài học đang làm.")).toBeVisible();
    expect(await renderedLines(description("Ôn từ đã lưu."))).toEqual(["Ôn từ đã lưu."]);
    const examLines = await renderedLines(description("HSK, HSKK, TOCFL, BCT, YCT"));
    expect(examLines.join(" ")).toBe("HSK, HSKK, TOCFL, BCT, YCT");
    expect(examLines.length).toBeLessThanOrEqual(3);

    // No local history: recents and history panel are omitted entirely.
    await expect(page.getByTestId("home-recents")).toHaveCount(0);
    await expect(page.getByTestId("home-history-panel")).toHaveCount(0);
    const order = ["home-hsk-bands", "home-recent-saved-words", "home-utility-grid", "home-streak", "home-community", "home-exam-board", "home-word-of-day"];
    const tops = [(await page.locator('[data-search-variant="home"]').boundingBox())!.y];
    for (const id of order) {
      const box = await page.getByTestId(id).boundingBox();
      tops.push(box?.y ?? -1);
    }
    tops.push((await page.locator("footer").boundingBox())!.y);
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

test("home landing: saved words and in-progress learning at capture widths", async ({ page, baseURL }, testInfo) => {
  await login(page, `${prefix}c@example.com`);
  await page.goto("/learn/lesson/hsk1-u1-l1");
  await expect(page.getByTestId("lesson-intro")).toBeVisible();
  const attempt = await db.lessonAttempt.findFirstOrThrow({ where: { userId: cId } });
  const key = (attempt.exercises as unknown as { keys: ExerciseKey[] }).keys[0]!;
  expect(await page.request.post("/api/lessons/hsk1-u1-l1/answer", { data: {
    attemptId: attempt.id, exerciseIndex: 0, answer: key.type === "matching" ? key.pairs : key.correct,
  } })).toBeOK();
  for (const word of words) {
    const saved = await page.request.post("/api/review/cards", { data: { wordId: word.id } });
    expect(saved).toBeOK();
  }
  for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(page.getByTestId("home-learn-card")).toHaveAttribute("data-home-state", "resume");
    await expect(page.getByTestId("home-learn-progress")).toHaveText("Đã trả lời 1/10 câu (10%)");
    await expect(page.getByTestId("home-recent-saved-word")).toHaveCount(4);
    const measured = await measureHome(page);
    expect(measured.scrollWidth).toBe(measured.clientWidth);
    await writeFile(testInfo.outputPath(`geometry-member-${viewport.width}.json`), JSON.stringify(measured, null, 2));
    await page.screenshot({ path: testInfo.outputPath(`home-member-${viewport.width}.png`), fullPage: true });
    for (const section of ["home-recent-saved-words", "home-word-of-day", "home-learn-card"]) {
      await page.getByTestId(section).screenshot({ path: testInfo.outputPath(`${section}-member-${viewport.width}.png`) });
    }
  }
  for (const locale of ["en", "zh"]) {
    await page.context().addCookies([{ url: baseURL!, name: "locale", value: locale }]);
    await page.goto("/");
    const measured = await measureHome(page);
    expect(measured.scrollWidth).toBe(measured.clientWidth);
    await writeFile(testInfo.outputPath(`geometry-member-390-${locale}.json`), JSON.stringify(measured, null, 2));
    await page.screenshot({ path: testInfo.outputPath(`home-member-390-${locale}.png`), fullPage: true });
  }
  await page.context().clearCookies();
  await login(page, `${prefix}e@example.com`);
  for (const locale of ["vi", "en", "zh"]) {
    await page.context().addCookies([{ url: baseURL!, name: "locale", value: locale }]);
    await page.goto("/");
    await expect(page.getByTestId("home-learn-card")).toHaveAttribute("data-home-state", "empty");
    await expect(page.getByTestId("home-recent-saved-words")).toHaveAttribute("data-home-state", "empty");
    await writeFile(testInfo.outputPath(`geometry-empty-390-${locale}.json`), JSON.stringify(await measureHome(page), null, 2));
    await page.screenshot({ path: testInfo.outputPath(`home-empty-390-${locale}.png`), fullPage: true });
  }
  await db.reviewCard.create({ data: { userId: eId, wordId: words[0]!.id, due: new Date(), origin: "saved" } });
  await page.context().addCookies([{ url: baseURL!, name: "locale", value: "vi" }]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("home-recent-saved-words")).toHaveAttribute("data-home-state", "legacy");
  await writeFile(testInfo.outputPath("geometry-legacy-1440.json"), JSON.stringify(await measureHome(page), null, 2));
  await page.screenshot({ path: testInfo.outputPath("home-legacy-1440.png"), fullPage: true });
});
