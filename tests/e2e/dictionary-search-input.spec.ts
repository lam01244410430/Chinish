import { expect, test, type Locator } from "@playwright/test";

test("dictionary discovery links to suggested words, recent lookups, and HSK browsing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dictionary");
  const discovery = page.getByTestId("dictionary-discovery");
  await expect(discovery.getByText("Các từ bạn tra sẽ xuất hiện ở đây.")).toBeVisible();
  await discovery.getByRole("link", { name: "学习", exact: true }).click();
  await expect(page.locator("main h1")).toHaveText("学习");
  await page.goto("/dictionary");
  const recents = discovery.getByTestId("dictionary-recent-lookups");
  await expect(recents.getByRole("link", { name: "学习", exact: true })).toBeVisible();
  await discovery.getByRole("link", { name: "Từ vựng HSK 1", exact: true }).click();
  await expect(page.getByTestId("hsk-band")).toHaveText("Từ vựng HSK 1");
  await expect(page.getByTestId("search-results")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

const historyKey = "chinish.web.dictionary.history.v1";
const browse = "/dictionary?mode=results&level=1";

test("dictionary discovery reopens exact recent entries and supports history without IDs", async ({ page }) => {
  await page.goto("/dictionary");
  await page.evaluate((key) => {
    localStorage.setItem(key, JSON.stringify([{ hanzi: "学习", pinyin: "xué xí", lookedUpAt: new Date().toISOString() }]));
  }, historyKey);
  await page.goto(`/dictionary/${encodeURIComponent("好")}?p=hao4&t=${encodeURIComponent("好")}`);
  await expect(page.getByTestId("pinyin")).toHaveText("[hào]");
  await expect.poll(() => page.evaluate((key) =>
    JSON.parse(localStorage.getItem(key) ?? "[]").find((item: { hanzi: string }) => item.hanzi === "好")?.wordId, historyKey
  )).toMatch(/^[a-f0-9]{16}$/);

  await page.goto("/dictionary");
  const recents = page.getByTestId("dictionary-recent-lookups");
  const legacy = recents.getByRole("link", { name: "学习", exact: true });
  await expect(legacy).toHaveAttribute("href", `/dictionary/${encodeURIComponent("学习")}`);
  await recents.getByRole("link", { name: "好", exact: true }).click();
  await expect(page.getByTestId("pinyin")).toHaveText("[hào]");
  await page.goto("/dictionary");
  await legacy.click();
  await expect(page.locator("main h1")).toHaveText("学习");
});

test("dictionary discovery includes mixed-script recent lookups but not Latin-only labels", async ({ page }) => {
  await page.addInitScript((key) => {
    if (localStorage.getItem(key) === null) {
      localStorage.setItem(key, JSON.stringify([{ hanzi: "hello", pinyin: "", lookedUpAt: new Date().toISOString() }]));
    }
  }, historyKey);
  await page.goto(`/dictionary/${encodeURIComponent("T恤")}`);
  await expect(page.locator("main h1")).toHaveText("T恤");
  await expect.poll(() => page.evaluate((key) =>
    JSON.parse(localStorage.getItem(key) ?? "[]").some((item: { hanzi: string }) => item.hanzi === "T恤"), historyKey
  )).toBe(true);

  await page.goto("/dictionary");
  const recents = page.getByTestId("dictionary-recent-lookups");
  await expect(recents.getByRole("link", { name: "hello", exact: true })).toHaveCount(0);
  await recents.getByRole("link", { name: "T恤", exact: true }).click();
  await expect(page.locator("main h1")).toHaveText("T恤");
});

test("capture failures preserve typing and clear aborts stale search", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperties(window, {
      SpeechRecognition: { configurable: true, value: undefined },
      webkitSpeechRecognition: { configurable: true, value: undefined },
    });
  });
  await page.goto(browse);
  const input = page.getByRole("combobox", { name: "Tra từ" });
  const clear = page.getByRole("button", { name: "Xoá nội dung tra từ" });
  await expect(clear).toHaveCount(0);
  await input.fill("你好");
  await expect(page.getByRole("listbox", { name: "Gợi ý" }).getByRole("option")).toContainText("你好");
  await page.getByRole("button", { name: "Nói" }).click();
  await expect(page.getByRole("search").getByRole("status")).toContainText("không hỗ trợ nhận dạng giọng nói");
  await expect(input).toHaveValue("你好");
  await clear.click();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("");
  await expect(clear).toHaveCount(0);
  await expect(page.getByRole("listbox", { name: "Gợi ý" }).getByRole("option")).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), historyKey)).toBeNull();
});

test("speech keeps drafts through denial, uses Mandarin, and inserts final transcripts only", async ({ page }) => {
  await page.addInitScript(() => {
    let starts = 0;
    class TestRecognition {
      lang = "";
      onerror = (_event: { error: string }) => undefined;
      onresult = (_event: { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string } }[] }) => undefined;
      start() {
        if (this.lang !== "zh-CN") throw new Error("Expected Mandarin");
        starts += 1;
        if (starts === 1) {
          setTimeout(() => this.onerror({ error: "not-allowed" }), 0);
        } else {
          this.onresult({ resultIndex: 0, results: [{ isFinal: false, 0: { transcript: "老师" } }] });
          setTimeout(() => this.onresult({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "学习" } }] }), 700);
        }
      }
      abort() {}
    }
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: TestRecognition });
  });
  await page.goto(browse);
  const input = page.getByRole("combobox", { name: "Tra từ" });
  const status = page.getByRole("search").getByRole("status");
  await input.fill("你好");
  const mic = page.getByRole("button", { name: "Nói" });
  await mic.click();
  await expect(status).toContainText("Chưa cấp quyền");
  await mic.click();
  await expect(status).toContainText("Đang nghe");
  await expect(input).toHaveValue("你好");
  await expect(input).toHaveValue("学习");
  expect(await page.evaluate((key) => localStorage.getItem(key), historyKey)).toBeNull();
  await expect(page.getByRole("listbox", { name: "Gợi ý" }).getByRole("option")).toContainText("学习");
  await page.getByRole("listbox", { name: "Gợi ý" }).getByRole("option").click();
  await expect(page).toHaveURL(`/dictionary/${encodeURIComponent("学习")}`);
  await page.reload();
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "[]"), historyKey);
  expect(stored).toEqual([expect.objectContaining({ wordId: "3f81c8bb2ca3acd4", hanzi: "学习", pinyin: "xué xí" })]);
});

test("handwriting loads on demand and selection stays editable until submitted", async ({ page }) => {
  const assets: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("handwriting-templates")) assets.push(request.url());
  });
  await page.goto(browse);
  expect(assets).toHaveLength(0);
  await page.getByRole("button", { name: "Viết", exact: true }).click();
  const canvas = page.getByLabel("Ô viết chữ Hán");
  await expect(canvas).toBeVisible();
  await expect.poll(() => assets.length).toBe(1);
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Missing canvas");
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole("heading", { name: "Nhận dạng nét vẽ" })).toBeVisible();
  const candidates = page.getByRole("group", { name: "Chữ gợi ý" });
  const candidate = candidates.getByRole("button", { name: "一" });
  await expect(candidate).toBeVisible();
  // Ranked best first: the first chip is 一, brand-filled and marked best.
  await expect(candidates.getByRole("button").first()).toHaveAttribute("aria-label", "一 (giống nhất)");
  await expect(candidates.getByRole("button").first()).toHaveCSS("background-color", "rgb(217, 54, 62)");
  await candidate.click();
  // Selecting keeps the panel open now: the strokes clear, the character
  // appends to the query, and drawing can continue in the same panel.
  await expect(canvas).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Tra từ" })).toHaveValue("一");
  await expect(page.getByRole("combobox", { name: "Tra từ" })).not.toBeFocused();
  expect(await page.evaluate((key) => localStorage.getItem(key), historyKey)).toBeNull();
  await page.getByRole("button", { name: "Trở về nhập chữ" }).click();
  await expect(canvas).toHaveCount(0);
  await page.getByRole("button", { name: "Tra từ", exact: true }).click();
  await expect(page).toHaveURL(`/dictionary/${encodeURIComponent("一")}`);
});

test("handwriting two-stroke character ranks first among candidates", async ({ page }) => {
  await page.goto(browse);
  await page.getByRole("button", { name: "Viết", exact: true }).click();
  const canvas = page.getByLabel("Ô viết chữ Hán");
  await expect(canvas).toBeVisible();
  // Wait for the templates so candidates can be computed (no empty-state
  // text ships in the candidate panel).
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Viết xong, các chữ giống nhất sẽ hiện ở đây.")).toHaveCount(0);
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Missing canvas");
  const bounds = box;
  async function stroke(from: [number, number], to: [number, number]) {
    await page.mouse.move(bounds.x + bounds.width * from[0], bounds.y + bounds.height * from[1]);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width * to[0], bounds.y + bounds.height * to[1], { steps: 5 });
    await page.mouse.up();
  }
  // 人: stroke 1 top-center -> bottom-left, stroke 2 top-center -> bottom-right.
  await stroke([0.5, 0.12], [0.18, 0.88]);
  await stroke([0.52, 0.2], [0.82, 0.88]);
  const candidates = page.getByRole("group", { name: "Chữ gợi ý" });
  const candidate = candidates.getByRole("button", { name: "人" });
  await expect(candidate).toBeVisible();
  await expect(candidates.getByRole("button").first()).toHaveText("人");
});

test("handwriting reveals the second character only after the first is chosen", async ({ page }) => {
  await page.goto(browse);
  await page.getByRole("button", { name: "Viết", exact: true }).click();
  const canvas = page.getByLabel("Ô viết chữ Hán");
  await expect(canvas).toBeVisible();
  // Wait for the templates so candidates can be computed (no empty-state
  // text ships in the candidate panel).
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Viết xong, các chữ giống nhất sẽ hiện ở đây.")).toHaveCount(0);
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Missing canvas");
  const bounds = box;
  // Strokes traced from the templates themselves (64x64 box, see
  // tests/unit/handwriting.test.ts): 你 in the left half, 好 in the right.
  const ni: [number, number][][] = [
    [[19, 2], [20, 11], [14, 20], [7, 29], [0, 36]],
    [[16, 21], [17, 31], [16, 42], [15, 52], [15, 62]],
    [[38, 0], [40, 8], [36, 16], [32, 24], [26, 31]],
    [[35, 23], [43, 21], [52, 19], [58, 22], [53, 29]],
    [[40, 29], [44, 39], [44, 50], [43, 61], [33, 58]],
    [[30, 40], [29, 44], [28, 47], [27, 50], [26, 53]],
    [[52, 40], [56, 42], [59, 45], [62, 49], [63, 53]],
  ];
  const hao: [number, number][][] = [
    [[16, 5], [17, 18], [13, 31], [16, 42], [26, 51]],
    [[23, 22], [24, 31], [21, 40], [14, 49], [5, 54]],
    [[0, 29], [5, 30], [11, 28], [17, 27], [22, 25]],
    [[30, 15], [38, 14], [46, 12], [47, 17], [42, 23]],
    [[39, 23], [44, 33], [46, 44], [44, 55], [34, 55]],
    [[27, 34], [36, 33], [45, 32], [54, 31], [63, 32]],
  ];
  function place(strokes: [number, number][][], x0: number): [number, number][][] {
    return strokes.map((stroke) => stroke.map(([x, y]) =>
      [x0 + (x / 64) * 0.4, 0.05 + (y / 64) * 0.9] as [number, number]));
  }
  async function draw(strokes: [number, number][][]) {
    for (const points of strokes) {
      const [first, ...rest] = points;
      if (!first) throw new Error("Empty stroke");
      await page.mouse.move(bounds.x + bounds.width * first[0], bounds.y + bounds.height * first[1]);
      await page.mouse.down();
      for (const [x, y] of rest) {
        await page.mouse.move(bounds.x + bounds.width * x, bounds.y + bounds.height * y, { steps: 5 });
      }
      await page.mouse.up();
    }
  }
  await draw(place(ni, 0.05));
  await draw(place(hao, 0.55));
  const first = page.getByRole("group", { name: "Chữ gợi ý 1", exact: true });
  const second = page.getByRole("group", { name: "Chữ gợi ý 2", exact: true });
  await expect(first.getByRole("button", { name: "你" })).toBeVisible();
  await expect(first.getByRole("button").first()).toHaveText("你");
  // Sequential reveal: only the first character's row shows until it is
  // chosen — the second row stays hidden even though 好's strokes are
  // already on the canvas.
  await expect(second).toHaveCount(0);
  // Tapping 你 keeps the panel open, appends to the query, and reveals the
  // next row, leaving 好's strokes on the canvas for the next tap.
  await first.getByRole("button", { name: "你" }).click();
  await expect(canvas).toBeVisible();
  const input = page.getByRole("combobox", { name: "Tra từ" });
  await expect(input).toHaveValue("你");
  const remaining = page.getByRole("group", { name: "Chữ gợi ý", exact: true });
  await expect(remaining.getByRole("button", { name: "好" })).toBeVisible();
  await expect(remaining.getByRole("button").first()).toHaveText("好");
  await remaining.getByRole("button", { name: "好" }).click();
  await expect(input).toHaveValue("你好");
  await expect(canvas).toBeVisible();
});

const wordDetail = "/dictionary/64a74d3b06bb6bd3";

async function expectFrameless(field: Locator) {
  await expect(field).toHaveCSS("box-shadow", "none");
  await expect(field).toHaveCSS("outline-style", "none");
  const visibleBorder = await field.evaluate((element) => {
    const style = getComputedStyle(element);
    return ["top", "right", "bottom", "left"].some((side) =>
      parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0
      && style.getPropertyValue(`border-${side}-color`) !== "rgba(0, 0, 0, 0)",
    );
  });
  expect(visibleBorder).toBe(false);
}

// The search pill always carries its thin frame line, focused or not, and
// clicking into it shows no vertical marker.
async function expectThinFrame(pill: Locator) {
  await expect(pill).toHaveCSS("border-top-width", "1px");
  await expect(pill).not.toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
  expect(await pill.evaluate((element) => getComputedStyle(element, "::after").content)).toBe("none");
}

for (const { width, height } of [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test.describe(`search at ${width}px`, () => {
    test.use({ viewport: { width, height }, hasTouch: width === 390 });

    for (const surface of ["home", "detail"] as const) {
      test(`${surface} search keeps its thin frame and stays stable while typing`, async ({ page }) => {
        const home = surface === "home";
        await page.goto(home ? "/" : wordDetail);
        await page.evaluate(() => document.fonts.ready);
        const form = page.locator(`form[data-search-variant="${surface}"]`);
        const pill = form.locator("[data-search-pill]");
        const input = form.getByRole("combobox", { name: "Nhập chữ Hán, pinyin, tiếng Việt hoặc tiếng Anh" });
        const submit = form.getByRole("button", { name: "Tra từ", exact: true });
        const clear = form.getByRole("button", { name: "Xoá nội dung tra từ" });

        await expect(input).toHaveValue(home ? "" : "亲切");
        await expect(input).not.toBeFocused();
        await expect(clear).toHaveCount(home ? 0 : 1);
        if (home) {
          await expect(pill).not.toHaveAttribute("data-has-query");
        } else {
          await expect(pill).toHaveAttribute("data-has-query", "");
        }
        expect(await pill.evaluate((element) => getComputedStyle(element, "::after").content)).toBe("none");
        const formBox = (await form.boundingBox())!;
        const pillBox = (await pill.boundingBox())!;
        const { x, y, height: inputHeight } = (await input.boundingBox())!;

        if (home) {
          const hero = (await page.getByTestId("home-search-hero").boundingBox())!;
          const inset = width >= 640 ? 33 : 21;
          expect(Math.abs(formBox.x - hero.x - inset)).toBeLessThanOrEqual(2);
          expect(Math.abs(formBox.width - Math.min(672, hero.width - 2 * inset))).toBeLessThanOrEqual(2);
          await expect(pill).toHaveCSS("background-color", "rgb(255, 253, 249)");
          await expect(pill).not.toHaveCSS("box-shadow", "none");
        } else {
          await expect(form).toHaveAttribute("data-search-surface", "word-detail");
          const canvas = (await page.locator("[data-word-detail]").boundingBox())!;
          expect(Math.abs(formBox.width - canvas.width * (width >= 1200 ? 0.7 : 1))).toBeLessThanOrEqual(2);
          expect(Math.abs(formBox.x + formBox.width / 2 - (canvas.x + canvas.width / 2))).toBeLessThanOrEqual(2);
        }
        await expectThinFrame(pill);
        const expectedHeight = home
          ? (width < 1200 ? 48 : Math.min(64, Math.max(52, width * 0.03333)))
          : (width >= 1280 ? Math.min(60, Math.max(48, width * 0.03125)) : 56);
        expect(Math.abs(pillBox.height - expectedHeight)).toBeLessThanOrEqual(2);
        expect(inputHeight).toBeGreaterThanOrEqual(44);
        const submitBox = (await submit.boundingBox())!;
        expect(Math.min(submitBox.width, submitBox.height)).toBeGreaterThanOrEqual(44);

        async function expectTypingState(value: string) {
          await expect(input).toBeFocused();
          await expect(input).toHaveValue(value);
          await expect(clear).toHaveCount(value.length ? 1 : 0);
          await expectThinFrame(pill);
          await expectFrameless(input);
          expect(await form.boundingBox()).toEqual(formBox);
          expect(await pill.boundingBox()).toEqual(pillBox);
          expect(await input.boundingBox()).toMatchObject({ x, y, height: inputHeight });
        }

        await submit.focus();
        await expect(submit).toHaveCSS("outline-style", "none");
        await expect(submit).toHaveCSS("background-color", "rgb(253, 236, 236)");
        await page.keyboard.press("Tab");
        await expectTypingState(home ? "" : "亲切");
        if (!home) {
          await input.fill("");
          await expectTypingState("");
        }
        await input.pressSequentially(" ");
        await expectTypingState(" ");
        await expect(pill).toHaveAttribute("data-has-query", "");
        await input.fill("你好");
        await expectTypingState("你好");
        const clearBox = (await clear.boundingBox())!;
        expect(Math.min(clearBox.width, clearBox.height)).toBeGreaterThanOrEqual(44);

        if (width === 390) {
          await clear.tap();
        } else {
          await page.keyboard.press("Tab");
          await expect(clear).toBeFocused();
          await expect(clear).toHaveCSS("outline-style", "none");
          await expect(clear).toHaveCSS("background-color", "rgb(253, 236, 236)");
          await page.keyboard.press("Enter");
        }
        await expectTypingState("");
        await expect(pill).not.toHaveAttribute("data-has-query");
      });
    }
  });
}

for (const { path, surface } of [
  { path: "/", surface: "home" },
  { path: wordDetail, surface: "detail" },
]) {
  test(`${surface} search frame survives forced colors`, async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await page.goto(path);
    const form = page.locator(`form[data-search-variant="${surface}"]`);
    const pill = form.locator("[data-search-pill]");
    const input = form.getByRole("combobox");
    await form.getByRole("button", { name: "Tra từ", exact: true }).focus();
    await page.keyboard.press("Tab");
    await expect(input).toBeFocused();
    for (const value of ["", "你好"]) {
      await input.fill(value);
      await expectThinFrame(pill);
      await expectFrameless(input);
    }
  });
}

test("HSK browse keeps its search border and keyboard outline", async ({ page }) => {
  await page.goto(browse);
  const form = page.locator('form[data-search-variant="detail"]');
  const pill = form.locator("[data-search-pill]");
  const input = form.getByRole("combobox", { name: "Tra từ" });
  await expect(form).not.toHaveAttribute("data-search-surface");
  await form.getByRole("button", { name: "Tra từ", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(input).toBeFocused();
  await input.fill("你好");
  await expect(input).toHaveCSS("outline-style", "solid");
  await expect(input).toHaveCSS("outline-width", "2px");
  await expect(pill).toHaveCSS("border-top-width", "1px");
  await expect(pill).not.toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
  await expect(pill).not.toHaveCSS("box-shadow", "none");
  expect(await pill.evaluate((element) => getComputedStyle(element, "::after").content)).toBe("none");
});

for (const viewport of [{ width: 1920, height: 1080 }, { width: 390, height: 844 }]) {
  test(`handwriting canvas fills the search panel at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto(browse);
    await page.getByRole("button", { name: "Viết", exact: true }).click();
    const canvas = page.getByLabel("Ô viết chữ Hán");
    await expect(canvas).toBeVisible();
    const boxes = await page.evaluate(() => {
      const b = (el: Element | null) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      };
      const form = document.querySelector('form[data-search-variant="detail"]');
      const panel = [...document.querySelectorAll("section")].find((s) => s.querySelector("canvas"));
      const cv = document.querySelector("canvas");
      const section = panel?.querySelector(":scope > div");
      const actions = [...(panel?.querySelectorAll(":scope > div") ?? [])]
        .find((d) => d.textContent?.includes("Hoàn tác nét"));
      return { form: b(form), panel: b(panel ?? null), canvas: b(cv), section: b(section ?? null), actions: b(actions ?? null) };
    });
    if (!boxes.form || !boxes.panel || !boxes.canvas || !boxes.section || !boxes.actions) throw new Error("Missing handwriting boxes");
    // Panel spans the full search width (edge to edge, minus its 1px border).
    expect(Math.abs(boxes.panel.width - boxes.form.width)).toBeLessThanOrEqual(2);
    expect(Math.abs(boxes.panel.x - boxes.form.x)).toBeLessThanOrEqual(2);
    // Canvas fills the panel content area: full inner width, and its bottom
    // sits just above the action-button row.
    expect(Math.abs(boxes.canvas.width - (boxes.panel.width - 24))).toBeLessThanOrEqual(2);
    expect(Math.abs(boxes.canvas.x - (boxes.panel.x + 12))).toBeLessThanOrEqual(2);
    expect(boxes.canvas.height).toBeGreaterThan(200);
    // The recognition section sits 12px below the canvas (canvas margin 8px
    // + section margin 4px); the action buttons follow it.
    expect(Math.abs(boxes.section.y - (boxes.canvas.y + boxes.canvas.height) - 12)).toBeLessThanOrEqual(2);
    expect(boxes.actions.y).toBeGreaterThan(boxes.section.y + boxes.section.height);
    // The section is labeled and shows no empty-state text before drawing.
    await expect(page.getByRole("heading", { name: "Nhận dạng nét vẽ" })).toBeVisible();
    await expect(page.getByText("Viết xong, các chữ giống nhất sẽ hiện ở đây.")).toHaveCount(0);
    // Buttons keep the app-wide ghost style; the destructive clear action
    // is the only red one in the panel.
    await expect(page.getByRole("button", { name: "Hoàn tác nét" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Xoá nét" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Trở về nhập chữ" })).toBeVisible();
  });
}
