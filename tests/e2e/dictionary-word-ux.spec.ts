import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";

const fateId = "b5e0b7b682ffb8da";
const fatePath = `/dictionary/${encodeURIComponent("命运")}`;
const qinqieId = "64a74d3b06bb6bd3";
const ruanId = "1e0381460675e2c0";
const instrumentId = "29758e1d2005d90f";
const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

const historyKey = "chinish.web.dictionary.history.v1";

for (const width of [1920, 1440, 390]) {
  test(`uses sourced detail content at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 1920 ? 1080 : width === 390 ? 844 : 900 });
    await page.goto(fatePath);
    await expect(page.locator("input[name=q]")).toHaveValue("命运");
    await expect(page.getByRole("link", { name: "Quay lại", exact: true })).toHaveAttribute("href", "/dictionary");
    const categories = page.getByTestId("word-type-navigation-scroll");
    if (width === 390) {
      await expect(categories).toBeHidden();
    } else {
      await expect(categories).toBeVisible();
      await expect(categories.getByRole("link", { name: "Từ vựng" })).toHaveAttribute("aria-current", "true");
    }
    await expect(page.getByTestId("traditional-word")).toHaveText("【命運】");
    const meaning = page.locator("#pos-noun").filter({ hasText: "số phận; định mệnh" });
    await expect(meaning).toBeVisible();
    await expect(meaning.locator("ol > li")).toHaveCount(1);
    const row = meaning.locator("[data-meaning-gloss]");
    for (const text of ["số phận; định mệnh"]) {
      const gloss = row.getByText(text, { exact: true });
      await expect(gloss).toHaveCSS("font-size", { 1920: "24px", 1440: "19px", 390: "18px" }[width]!);
      await expect(gloss).toHaveCSS("font-weight", "400");
    }
    await expect(meaning.locator("h2")).toHaveCSS("font-weight", "700");
    await expect(page.locator("#vocabulary h1")).toHaveCSS("font-weight", "700");
    await expect(meaning).not.toContainText("LT:");
    await expect(meaning.locator('p[lang="zh-Hans"]')).toHaveCount(0);
    const layout = await page.evaluate(async () => {
      await document.fonts.ready;
      const measure = (selector: string) => {
        const { x, width } = document.querySelector(selector)!.getBoundingClientRect();
        return { x, width };
      };
      const shell = document.querySelector("main.site-main")!;
      const grid = document.querySelector(".word-detail-grid")!;
      const main = grid.querySelector(".word-detail-main")!.getBoundingClientRect();
      const nav = grid.querySelector(".word-detail-nav-sticky")!.getBoundingClientRect();
      const side = grid.querySelector(".word-detail-side")!.getBoundingClientRect();
      return {
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
        shell: measure("main.site-main"),
        padding: getComputedStyle(shell).paddingInlineStart,
        maxWidth: getComputedStyle(shell).maxWidth,
        canvas: measure("[data-word-detail]"),
        grid: measure(".word-detail-grid"),
        search: measure('[data-search-variant="detail"]'),
        tabs: measure('[data-testid="word-type-navigation-scroll"]'),
        tracks: getComputedStyle(grid).gridTemplateColumns.split(" ").map(parseFloat),
        gaps: [main.left - nav.right, side.left - main.right],
      };
    });
    const canvas = width === 390 ? layout.clientWidth - 32 : layout.clientWidth * 0.9;
    expect(layout.scrollWidth).toBe(layout.clientWidth);
    const measuredBoxes = width === 390 ? [layout.canvas, layout.grid] : [layout.canvas, layout.grid, layout.tabs];
    for (const box of measuredBoxes) {
      expect(Math.abs(box.width - canvas)).toBeLessThanOrEqual(2);
      expect(Math.abs(box.x - (layout.clientWidth - canvas) / 2)).toBeLessThanOrEqual(2);
    }
    // Round 2: the detail search is 53.3% of canvas (like home), centered —
    // no longer full canvas width.
    const expectedSearch = width === 390 ? canvas : canvas * 0.533;
    expect(Math.abs(layout.search.width - expectedSearch)).toBeLessThanOrEqual(2);
    expect(Math.abs((layout.search.x + layout.search.width / 2) - (layout.clientWidth / 2))).toBeLessThanOrEqual(2);
    expect(Math.abs(layout.shell.width - (width === 390 ? layout.clientWidth : canvas))).toBeLessThanOrEqual(2);
    expect(layout.padding).toBe(width === 390 ? "16px" : "0px");
    const tracks = width === 390 ? [canvas] : [302.4, 963.6, 402].map((track) => track * canvas / 1728);
    expect(layout.tracks).toHaveLength(tracks.length);
    tracks.forEach((track, index) => expect(Math.abs(layout.tracks[index]! - track)).toBeLessThanOrEqual(2));
    if (width !== 390) {
      expect(layout.maxWidth).toBe("none");
      for (const gap of layout.gaps) {
        expect(Math.abs(gap - 30 * canvas / 1728)).toBeLessThanOrEqual(2);
      }
      await expect(page.locator('.word-detail-nav-sidebar a[href="#pos-noun"]')).toHaveAttribute("aria-current", "true");
    }
    await expect(page.locator("#classifiers a")).toHaveAttribute("href", `/dictionary/${encodeURIComponent("个")}?p=ge4&t=${encodeURIComponent("個")}`);
    await expect(page.getByTestId("hanzi-tree-radicals")).toContainText("KHẨU 口, SƯỚC 辶");
    const characters = page.locator("#characters");
    const selected = characters.getByTestId("selected-character");
    await expect(selected).toContainText("KHẨU 口");
    await expect(selected.getByText(/8 nét/)).toBeVisible();
    await characters.getByRole("button", { name: "运", exact: true }).click();
    await expect(selected).toContainText("SƯỚC 辶");
    const compounds = page.locator("#compounds");
    await expect(compounds).toContainText("viết tắt thành 鎮反運動|镇反运动");
    const reading = compounds.locator('[lang="zh-Latn"]').first();
    await expect(reading).toHaveText("zhèn yā fǎn gé mìng yùn dòng");
    expect(await reading.evaluate((line) => line.scrollWidth <= line.clientWidth)).toBe(true);
    // Meaning content is never gated behind a toggle or lock.
    await expect(meaning.locator("[data-example-toggle], [data-example-more]")).toHaveCount(0);
    await expect(page.getByText("Nội dung chung của từ")).toHaveCount(0);
    await expect(page.getByText("Từ cận nghĩa")).toHaveCount(0);
    await expect(page.getByText("Chưa có ví dụ", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Danh mục từ", { exact: true })).toHaveCount(0);
    await expect(page.locator(".word-detail-nav")).toHaveCount(1);
    if (width === 390) {
      await expect(page.locator('.word-detail-nav a[href="#characters"]')).toBeVisible();
      await expect(categories).toHaveCSS("overflow-y", "clip");
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test("copies the canonical detail link when native share is unavailable", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => Object.defineProperty(navigator, "share", { value: undefined }));
  await page.goto(`${fatePath}?q=history#vocabulary`);
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), historyKey)).toContain(fateId);
  await page.getByRole("button", { name: "Chia sẻ" }).click();
  await expect(page.getByText("Đã sao chép liên kết")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(new URL(fatePath, page.url()).href);
});

test("shares the resolved word and records its lookup locally", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", {
      value: async (data: ShareData) => { sessionStorage.setItem("test-detail-share", JSON.stringify(data)); },
    });
  });
  await page.goto(`${fatePath}?q=history#vocabulary`);
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), historyKey)).toContain(fateId);
  await page.getByRole("button", { name: "Chia sẻ" }).click();
  await expect(page.getByText("Đã chia sẻ liên kết")).toBeVisible();
  const state = await page.evaluate((key) => ({
    shared: JSON.parse(sessionStorage.getItem("test-detail-share") ?? "null"),
    recent: JSON.parse(localStorage.getItem(key) ?? "[]"),
  }), historyKey);
  expect(state.shared).toEqual({ title: "命运", url: new URL(fatePath, page.url()).href });
  expect(state.recent).toEqual([expect.objectContaining({ wordId: fateId, hanzi: "命运" })]);
});

test("VI 亲切 shows one gloss group with all three sourced word examples visible", async ({ page }) => {
  await page.goto(`/dictionary/${qinqieId}#examples`);
  await expect(page.locator("#vocabulary")).toContainText("HSK 3");
  const card = page.locator("#pos-adjective");
  const group = card.getByRole("group", { name: "Ví dụ" });
  const examples = page.locator("[data-example-id]");
  const ids = ["432901", "810108", "832082"].map((id) => `${id}-${qinqieId}`);
  await expect(card.locator("ol > li")).toHaveCount(1);
  await expect(page.locator("#examples")).toHaveCount(1);
  await expect(card.locator('p[lang="zh-Hans"]:not(.example-sentence)')).toHaveCount(0);
  // Numbered gloss line; child lines under the vertical line below the number.
  await expect(group.locator("[data-meaning-gloss]")).toHaveText("thân thiện; ấm áp; gần gũi; quen thuộc");
  await expect(group.locator("[data-meaning-children]")).toBeVisible();
  await expect(page.locator("[data-example-toggle], [data-example-more]")).toHaveCount(0);
  // All examples render immediately, in source order, each with its 3 lines.
  await expect(examples).toHaveCount(3);
  await expect(examples.nth(0).locator("p")).toHaveText([
    "她对我们很亲切。", "Tā duì wǒmen hěn qīnqiè.", "Nó rất thân thiết với chúng tôi.",
  ]);
  await expect(examples.first().getByTestId("example-word-highlight")).toHaveText("亲切");
  await expect(examples.nth(1).locator("p")).toHaveText([
    "那个老人非常 亲切。", "Nàge lǎorén fēicháng qīnqiè.", "Ông già đó rất nhiệt tình.",
  ]);
  await expect(examples.nth(2).locator("p")).toHaveText([
    "她对大家都很亲切。", "Tā duì dàjiā dōu hěn qīnqiè.", "Đối với mọi người, nó đều rất thân thiết.",
  ]);
  const exampleIds = () => examples.evaluateAll((rows) => rows.map((example) => example.getAttribute("data-example-id")));
  expect(await exampleIds()).toEqual(ids);
});

test("English and Chinese retain standalone 亲切 examples and locale omissions", async ({ page }) => {
  for (const locale of ["en", "zh"]) {
    // Leave the detail route so the next visit loads a new document with the new locale.
    await page.goto(fatePath);
    await page.context().addCookies([{ name: "locale", value: locale, url: new URL(page.url()).origin }]);
    await page.goto(`/dictionary/${qinqieId}#examples`);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    const standalone = page.locator("section#examples");
    const examples = standalone.locator("[data-example-id]");
    // All examples visible immediately; nothing gated behind a toggle.
    await expect(examples).toHaveCount(3);
    await expect(standalone.locator("[data-example-toggle], [data-example-more]")).toHaveCount(0);
    await expect(examples.first().locator(".example-translation")).toHaveCount(0);
    await expect(examples.locator('p[lang="vi"]')).toHaveCount(0);
    if (locale === "zh") await expect(examples.locator(".example-translation")).toHaveCount(0);
    else {
      const translated = examples.filter({ hasText: "That old guy is really nice." });
      await expect(translated.locator('p[lang="en"]')).toHaveText("That old guy is really nice.");
    }
  }
});

test("阮 surname shows two compact sourced glosses and keeps the homograph separate", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/dictionary/${ruanId}#examples`);
  await expect(page.getByTestId("pinyin")).toHaveText("[Ruǎn]");
  await expect(page.getByTestId("hanviet")).toHaveText("[NGUYỄN]");
  await expect(page.locator("#vocabulary")).not.toContainText("HSK");
  const card = page.locator("#pos-noun");
  await expect(card.getByRole("heading")).toContainText("Danh từ");
  await expect(card.getByRole("link", { name: /Xem tất cả/ })).toHaveCount(0);
  await expect(card.locator("[data-meaning-gloss]").nth(0)).toHaveText("1. họ Nguyễn");
  const second = card.locator("[data-meaning-gloss]").nth(1);
  await expect(second).toHaveText("2. nhà nước nhỏ thời Thương");
  const source = "nhà nước nhỏ trong thời Thương (1600-1046 TCN) nằm ở phía đông nam tỉnh Cam Túc ngày nay";
  await expect(second).toHaveAttribute("title", source);
  await expect(page.getByText("Chưa có ví dụ", { exact: true })).toHaveCount(0);
  await expect(page.locator("#examples")).toHaveCount(1);
  await expect(card.locator('p[lang="zh-Hans"], [data-example-id]')).toHaveCount(0);

  await page.goto(`/dictionary/${instrumentId}`);
  await expect(page.locator("#meanings")).toContainText("ruan, một loại đàn tứ huyền của Trung Quốc");
  await expect(page.locator("#pos-noun")).toHaveCount(0);
  await expect(page.getByText("Chưa có ví dụ", { exact: true })).toHaveCount(0);

  for (const locale of ["en", "zh"]) {
    await page.context().addCookies([{ name: "locale", value: locale, url: new URL(page.url()).origin }]);
    await page.goto(`/dictionary/${ruanId}`);
    await expect(page.getByTestId("pinyin")).toHaveText("[Ruǎn]");
    await expect(page.getByTestId("hanviet")).toHaveText("[NGUYỄN]");
    await expect(page.getByText("họ Nguyễn", { exact: true })).toHaveCount(0);
  }
});

test("headword icon actions have localized names and fixed geometry", async ({ page }) => {
  for (const [width, height, size, glyph, gap] of [[1920, 1080, 48, 24, 10], [390, 844, 40, 20, 8]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(`/dictionary/${qinqieId}`);
    const header = page.locator("#vocabulary");
    const actions = header.locator("[data-headword-actions]");
    const buttons = actions.getByRole("button");
    await expect(buttons).toHaveCount(4);
    for (const [i, name] of ["Nghe", "Sao chép", "Chia sẻ", "Lưu để ôn"].entries()) {
      const button = buttons.nth(i);
      await expect(button).toHaveAccessibleName(name);
      await expect(button).toHaveAttribute("title", name);
      await expect(button.locator("svg")).toBeVisible();
      const geometry = await button.evaluate((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        const icon = element.querySelector("svg")!.getBoundingClientRect();
        const text = element.cloneNode(true) as HTMLElement;
        text.querySelectorAll(".sr-only").forEach((node) => node.remove());
        return { x, y, width, height, glyph: icon.width, label: text.textContent };
      });
      expect(geometry).toMatchObject({ width: size, height: size, glyph, label: "" });
      const title = (await header.getByRole("heading", { level: 1 }).boundingBox())!;
      expect(geometry.y).toBeCloseTo(title.y, 0);
      expect(geometry.x).toBeGreaterThan(title.x + title.width);
      if (i > 0) {
        const previous = (await buttons.nth(i - 1).boundingBox())!;
        expect(geometry.x - (previous.x + previous.width)).toBeCloseTo(gap, 0);
      }
    }
    const save = buttons.last();
    await save.click();
    await expect(page).toHaveURL((url) => url.pathname === "/login" && url.searchParams.get("next") === `/dictionary/${encodeURIComponent("亲切")}`);
  }
});

test("native share dismissal stays silent, while share and copy failures use live feedback", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", {
      value: async () => {
        if (!sessionStorage.getItem("fail-share")) throw new DOMException("Dismissed", "AbortError");
        throw new DOMException("Failed", "NotAllowedError");
      },
    });
    Object.defineProperty(navigator.clipboard, "writeText", {
      value: async (text: string) => {
        sessionStorage.setItem("clipboard-attempt", text);
        if (sessionStorage.getItem("fail-copy")) throw new DOMException("Failed", "NotAllowedError");
      },
    });
  });
  await page.goto(`${fatePath}?q=history#vocabulary`);
  const header = page.locator("#vocabulary");
  const share = header.getByRole("button", { name: "Chia sẻ" });
  const status = page.getByTestId("action-toast");
  await share.click();
  await expect(status).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("clipboard-attempt"))).toBeNull();
  await page.evaluate(() => sessionStorage.setItem("fail-share", "1"));
  await share.click();
  await expect(status).toHaveText("Đã sao chép liên kết");
  expect(await page.evaluate(() => sessionStorage.getItem("clipboard-attempt"))).toBe(new URL(fatePath, page.url()).href);
  await page.evaluate(() => sessionStorage.setItem("fail-copy", "1"));
  await share.click();
  await expect(status).toHaveText("Không chia sẻ được liên kết.");
  await header.getByRole("button", { name: "Sao chép" }).click();
  await expect(status).toHaveText("Không sao chép được.");
});

test("save and unsave use the review API and report outcomes in a fading toast", async ({ page }) => {
  const email = `detail-v9-${crypto.randomUUID()}@example.com`;
  try {
    await page.goto("/signup");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Mật khẩu").fill("password123");
    await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
    await page.waitForURL(/\/learn/);
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    await page.goto(fatePath);
    const header = page.locator("#vocabulary");
    const save = header.locator("[data-headword-actions] button[aria-pressed]");
    const status = page.getByTestId("action-toast");
    const cards = () => db.reviewCard.count({ where: { userId: user.id, wordId: fateId } });
    for (const [method, pressed, message] of [["POST", "true", "Đã lưu từ"], ["DELETE", "false", "Đã bỏ lưu từ"]] as const) {
      const [response] = await Promise.all([
        page.waitForResponse((res) => res.url().endsWith("/api/review/cards") && res.request().method() === method),
        save.click(),
      ]);
      expect(response.ok()).toBe(true);
      await expect(save).toHaveAttribute("aria-pressed", pressed);
      await expect(save).toHaveAccessibleName(pressed === "true" ? "Đã lưu" : "Lưu để ôn");
      await expect(status).toHaveText(message);
      expect(await cards()).toBe(pressed === "true" ? 1 : 0);
    }
    await page.route("**/api/review/cards", (route) => route.fulfill({ status: 500, json: {} }));
    await save.click();
    await expect(status).toHaveText("Không cập nhật được trạng thái lưu.");
    await expect(save).toHaveAttribute("aria-pressed", "false");
    expect(await cards()).toBe(0);
  } finally {
    await db.user.deleteMany({ where: { email } });
  }
});

test("exemplar display guards preserve literal glosses after dictionary writes", async ({ page, baseURL }) => {
  const email = `word-ux-admin-${randomUUID()}@example.test`;
  const password = "local-word-ux-e2e";
  const admin = await db.user.create({
    data: { email, passwordHash: await bcrypt.hash(password, 10), name: "Word Detail Editor", role: "ADMIN" },
  });
  const saveMeanings = async (id: string, meanings: string[]) => {
    await page.goto(`/admin/dictionary/${id}`);
    await expect(page).toHaveURL(`/admin/dictionary/${id}`);
    const form = page.locator("[data-slot='card']").filter({
      has: page.getByRole("heading", { name: "Word details", exact: true }),
    });
    await form.getByLabel("Vietnamese meanings (one per line)").fill(meanings.join("\n"));
    await form.getByRole("button", { name: "Save", exact: true }).click();
    await expect(form.getByRole("status")).toHaveText("Changes saved.");
  };

  try {
    await page.context().addCookies([{ name: "locale", value: "en", url: baseURL! }]);
    await page.goto(`/admin/dictionary/${qinqieId}`);
    await expect(page).toHaveURL(/\/login\?next=/);
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page).toHaveURL("/admin");

    for (const id of [qinqieId, ruanId]) {
      const { meaningVi } = await db.word.findUniqueOrThrow({ where: { id }, select: { meaningVi: true } });
      const changed = id === qinqieId ? meaningVi.slice(0, -1) : meaningVi.slice(1);
      try {
        await saveMeanings(id, changed);

        await page.context().addCookies([{ name: "locale", value: "vi", url: baseURL! }]);
        await page.goto(`/dictionary/${id}`);
        const rows = page.locator(".word-meanings-card [data-meaning-gloss]");
        await expect(rows).toHaveText(changed.length > 1 ? changed.map((gloss, index) => `${index + 1}. ${gloss}`) : changed);
        if (id === qinqieId) {
          await expect(page.locator("#pos-adjective [data-example-id]")).toHaveCount(0);
          await expect(page.locator("section#examples [data-example-id]")).toHaveCount(3);
          await expect(page.locator("[data-example-toggle], [data-example-more]")).toHaveCount(0);
        } else {
          await expect(page.locator("#pos-noun")).toHaveCount(0);
          await expect(page.getByText("Chưa có ví dụ", { exact: true })).toHaveCount(0);
        }
      } finally {
        await page.context().addCookies([{ name: "locale", value: "en", url: baseURL! }]);
        await saveMeanings(id, meaningVi);
      }
    }
  } finally {
    await db.adminAuditLog.deleteMany({ where: { actorId: admin.id } });
    await db.user.delete({ where: { id: admin.id } });
  }
});
