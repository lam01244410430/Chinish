import { expect, test, type Page } from "@playwright/test";

const screenshotDir = process.env.WIDE_SCREENSHOT_DIR;

async function capture(page: Page, filename: string) {
  if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/${filename}` });
}

async function expectNoHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test("dictionary routes fit small phones and capture wide layouts", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dictionary");
  await capture(page, "dictionary-blank-1440x900.png");

  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/dictionary");
  await expectNoHorizontalOverflow(page);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dictionary?q=xue&mode=results");
  await expect(page.getByTestId("search-results")).toBeVisible();
  await capture(page, "dictionary-browse-1440x900.png");

  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/dictionary?q=xue&mode=results");
  await expect(page.getByTestId("search-results")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "dictionary-browse-320x568.png");

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dictionary?q=${encodeURIComponent("我想学习中文")}`);
  await expect(page.getByRole("heading", { name: "Câu gốc" })).toBeVisible();
  await capture(page, "dictionary-sentence-1440x900.png");

  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(`/dictionary?q=${encodeURIComponent("我想学习中文")}`);
  await expect(page.getByRole("heading", { name: "Câu gốc" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "dictionary-sentence-320x568.png");
});

/** Sentence view (plan §2): untranslated spans, partial states, browse link, blank intro. */
test("sentence view: untranslated spans, partial states, browse link, blank intro", async ({ page }) => {
  // Unknown supplementary Han: no reading, no gloss — an untranslated span, Partial, Pinyin incomplete.
  await page.goto(`/dictionary?q=${encodeURIComponent("你好𠀀")}`);
  await expect(page.getByRole("heading", { name: "Từ trong cụm" })).toBeVisible();
  await expect(page.getByText("Nghĩa từng từ")).toBeVisible();
  await expect(page.getByText("Một phần")).toBeVisible();
  await expect(page.getByText("Chưa đủ pinyin")).toBeVisible();
  const untranslated = page.getByTestId("untranslated");
  await expect(untranslated).toHaveCount(1);
  await expect(untranslated).toHaveText("𠀀");
  await expect(untranslated).toHaveAttribute("aria-label", "𠀀 (Chưa dịch)");
  // The known word still links from the phrase list.
  await expect(page.locator(`a[href^="/dictionary/"]`, { hasText: "你好" }).first()).toBeVisible();
  // Browse link goes to the related-results browse.
  await page.getByRole("link", { name: "Xem kết quả liên quan" }).click();
  await expect(page).toHaveURL(/mode=results/);

  // Nothing translatable at all: no target card, no unavailable note.
  await page.goto(`/dictionary?q=${encodeURIComponent("𠀀")}`);
  await expect(page.getByText("Chưa có bản dịch cho câu này")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Bản dịch" })).toHaveCount(0);

  // Blank input: search and type tabs only, no intro note.
  await page.goto("/dictionary");
  await expect(page.getByText("Nhập một từ để bắt đầu tra.")).toHaveCount(0);

  // Narrow viewport: no horizontal overflow.
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(`/dictionary?q=${encodeURIComponent("你好𠀀")}`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("search box: fast Enter, out-of-order responses, IME composition, no-JS resolution", async ({ page }) => {
  // Fast Enter: submitting before the suggestion fetch resolves still goes through the server resolver.
  await page.goto("/dictionary");
  const search = page.getByRole("combobox", { name: "Nhập chữ Hán" });
  await search.fill("你好");
  await search.press("Enter");
  await expect(page).toHaveURL(`/dictionary/${encodeURIComponent("你好")}`);

  // Out-of-order: a delayed first response must not overwrite the newer suggestion.
  // The in-flight 学 fetch is aborted when the query changes, so its response
  // never arrives; the suggestion must stay on 学习. Track the abort itself
  // instead of sleeping: the assertion runs only after the stale request has
  // actually been cancelled.
  // Note: this exercises the abort (the first defense). The generation-counter
  // guard in search-box.tsx is defense-in-depth for a response that arrives
  // despite the abort; it cannot be triggered through the UI (any query change
  // aborts the in-flight fetch) and is verified by code review, not by this test.
  await page.goto("/dictionary");
  const search2 = page.getByRole("combobox", { name: "Nhập chữ Hán" });
  const delayedRequest = page.waitForRequest((req) => /[?&]q=%E5%AD%A6$/.test(req.url()));
  const aborted = page.waitForEvent("requestfailed", (req) => /[?&]q=%E5%AD%A6$/.test(req.url()));
  await page.route(
    (url) => url.pathname === "/api/search" && url.searchParams.get("mode") === "suggest" && url.searchParams.get("q") === "学",
    async (route) => {
      await new Promise((r) => setTimeout(r, 800));
      await route.continue().catch(() => undefined);
    },
  );
  await search2.fill("学");
  await delayedRequest; // debounce fired, delayed response in flight
  await search2.fill("学习");
  const suggestions = page.getByRole("listbox", { name: "Gợi ý" });
  await expect(suggestions.getByRole("option")).toContainText("xué xí");
  await aborted; // the stale 学 fetch was cancelled, so no stale response can win
  await expect(suggestions.getByRole("option")).toContainText("xué xí");
  await page.unrouteAll({ behavior: "wait" });

  // IME composition keeps the committed option hidden and prevents both native and app submits.
  const suggestionRequests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/api/search" && url.searchParams.get("mode") === "suggest") {
      suggestionRequests.push(url.searchParams.get("q") ?? "");
    }
  });
  await page.goto("/dictionary");
  const search3 = page.getByRole("combobox", { name: "Nhập chữ Hán" });
  await search3.fill("学习");
  const suggestions3 = page.getByRole("listbox", { name: "Gợi ý" });
  await expect(suggestions3.getByRole("option")).toContainText("xué xí");
  const requestCountBeforeComposition = suggestionRequests.length;
  const urlBeforeComposition = page.url();

  await search3.evaluate((el: HTMLInputElement) =>
    el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true, cancelable: true, data: "xuexi" })));
  await search3.press("ArrowDown");
  await expect(suggestions3).toHaveCount(0);
  await expect(search3).toHaveAttribute("aria-expanded", "false");
  await expect(search3).not.toHaveAttribute("aria-activedescendant", /.+/);
  await expect(search3).toBeFocused();

  await search3.fill("xuexi");
  await page.waitForTimeout(300);
  expect(suggestionRequests).toHaveLength(requestCountBeforeComposition);
  await expect(page).toHaveURL(urlBeforeComposition);
  await search3.evaluate((el: HTMLInputElement) => el.form?.requestSubmit());
  await expect(page).toHaveURL(urlBeforeComposition);
  await expect(search3).toBeFocused();

  // Some IMEs send compositionend before the legacy Enter event with keyCode 229.
  await search3.fill("学习");
  await search3.evaluate((el: HTMLInputElement) =>
    el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, cancelable: true, data: "学习" })));
  await search3.evaluate((el: HTMLInputElement) =>
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 229, which: 229, bubbles: true, cancelable: true })));
  await search3.evaluate((el: HTMLInputElement) => el.form?.requestSubmit());
  await expect(page).toHaveURL(urlBeforeComposition);
  await expect(search3).toBeFocused();

  // The next deliberate Enter after commitment resolves the exact entry.
  await expect(suggestions3.getByRole("option")).toContainText("xué xí");
  await expect(search3).not.toHaveAttribute("aria-activedescendant", /.+/);
  await search3.press("Enter");
  await expect(page).toHaveURL(`/dictionary/${encodeURIComponent("学习")}`);

  // Pointer activation remains available without a nested tab stop.
  await page.goto("/dictionary");
  const search4 = page.getByRole("combobox", { name: "Nhập chữ Hán" });
  await search4.fill("学习");
  const option = page.getByRole("listbox", { name: "Gợi ý" }).getByRole("option");
  await expect(option).toContainText("xué xí");
  await option.click();
  await expect(page).toHaveURL(`/dictionary/${encodeURIComponent("学习")}`);

  // A deliberate submit with a sentence still uses the server resolver.
  await page.goto("/dictionary");
  const search5 = page.getByRole("combobox", { name: "Nhập chữ Hán" });
  await search5.fill("你好，我正在学习中文。");
  await page.locator('form[role="search"] button[type="submit"]').click();
  await expect(page.getByRole("heading", { name: "Câu gốc" })).toBeVisible();
});

test("sentence view: Han audio, locale-matched glosses, pinyin line, supplementary Listen", async ({ page }) => {
  // Han miss with a known reading: Listen is offered and the pinyin line shows.
  await page.goto(`/dictionary?q=${encodeURIComponent("你好𠀀")}`);
  const sourceCard = page.locator("section", { has: page.getByRole("heading", { name: "Câu gốc" }) });
  await expect(sourceCard.getByRole("button", { name: "Nghe" })).toBeVisible();
  await expect(sourceCard.locator("p.mt-3")).toHaveCount(1);
  await expect(sourceCard.locator("p.mt-3")).toContainText("nǐ hǎo");
  // No Google Translate section without a key: the gloss view stands alone.
  await expect(page.getByText("Bản dịch Google Translate")).toHaveCount(0);

  // Latin miss: no Han in the source, so no Listen button.
  await page.goto(`/dictionary?q=${encodeURIComponent("zzzzqqqq")}`);
  await expect(page.getByRole("button", { name: "Nghe" })).toHaveCount(0);
  await expect(page.getByText("Chưa có bản dịch cho câu này")).toHaveCount(0);

  // All-unknown supplementary-plane Han: no pinyin line, but Listen IS offered (D3).
  await page.goto(`/dictionary?q=${encodeURIComponent("𠀀")}`);
  const aloneCard = page.locator("section", { has: page.getByRole("heading", { name: "Câu gốc" }) });
  await expect(aloneCard.getByRole("button", { name: "Nghe" })).toBeVisible();
  await expect(aloneCard.locator("p.mt-3")).toHaveCount(0);

  // 佤 has no Vietnamese gloss on any of its rows, so VI leaves it untranslated.
  await page.goto(`/dictionary?q=${encodeURIComponent("佤好")}`);
  await expect(page.getByTestId("untranslated")).toContainText("佤");
  await expect(page.getByText("Wa ethnic group")).toHaveCount(0);
  // The header locale pill always shows VI/EN/中文; only the page content must follow the locale.
  await expect(page.locator("main").getByText("EN", { exact: true })).toHaveCount(0);
  const phraseRow = page.locator("li", { hasText: "佤" }).first();
  await expect(phraseRow).toContainText("Wǎ");
});

test("browse out-of-range page links back to the last page", async ({ page }) => {
  await page.goto(`/dictionary?q=${encodeURIComponent("好")}&mode=results&page=9999`);
  const message = page.getByText(/vượt quá trang cuối/);
  await expect(message).toBeVisible();
  const last = (await message.textContent())!.match(/\((\d+)\)/)![1]!;
  const back = page.getByRole("link", { name: "Về trang cuối" });
  await expect(back).toBeVisible();
  await back.click();
  // Wait for the target URL itself: the generic /page=\d+/ pattern also
  // matches the current page=9999 and would pass without any navigation.
  await expect(page).toHaveURL(new RegExp(`[?&]page=${last}(?:&|$)`));
  const lastPageUrl = new URL(page.url());
  expect(lastPageUrl.searchParams.get("mode")).toBe("results");
  expect(lastPageUrl.searchParams.get("q")).toBe("好");
  await expect(page.locator('[data-testid="search-results"] li')).not.toHaveCount(0);
});

test("dictionary resolves without JavaScript", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto("/dictionary");
  await page.getByRole("combobox", { name: "Nhập chữ Hán" }).fill("你好");
  await page.locator('form[role="search"] button[type="submit"]').click();
  await expect(page).toHaveURL(`/dictionary/${encodeURIComponent("你好")}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("你好");
  await ctx.close();
});

test("search bar: centered max width, aligned controls, dropdown alignment, no overflow", async ({ page }) => {
  // Desktop: the search form is centered and capped at 3xl; its input fills
  // the space left after the submit button and gap.
  await page.goto("/dictionary");
  const search = page.getByRole("combobox", { name: "Nhập chữ Hán" });
  const form = page.getByRole("search");
  const button = page.getByRole("button", { name: "Tra từ" });
  const inputBox = await search.boundingBox();
  const formBox = await form.boundingBox();
  const buttonBox = await button.boundingBox();
  expect(inputBox).not.toBeNull();
  expect(formBox).not.toBeNull();
  expect(buttonBox).not.toBeNull();
  expect(Math.round(formBox!.width)).toBeLessThanOrEqual(768);
  expect(Math.round(formBox!.x + formBox!.width / 2)).toBe(640);
  // input + gap (8px) + button == form width
  expect(Math.round(inputBox!.width + 8 + buttonBox!.width)).toBe(Math.round(formBox!.width));
  expect(inputBox!.height).toBe(44);
  expect(buttonBox!.height).toBe(44);
  // .input styling with the icon padding from pl-11!
  const style = await search.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { paddingLeft: cs.paddingLeft, borderRadius: cs.borderRadius, borderWidth: cs.borderWidth };
  });
  expect(style.paddingLeft).toBe("44px");
  expect(style.borderRadius).toBe("12px");
  expect(style.borderWidth).toBe("1px");

  // Suggestion dropdown aligns exactly with the input.
  await search.fill("你好");
  const listbox = page.getByRole("listbox", { name: "Gợi ý" });
  await expect(listbox.getByRole("option")).toContainText("你好");
  const listBox = await listbox.boundingBox();
  expect(listBox).not.toBeNull();
  expect(Math.round(listBox!.x)).toBe(Math.round(inputBox!.x));
  expect(Math.round(listBox!.width)).toBe(Math.round(inputBox!.width));

  // Phone: no horizontal overflow at 390px and at 320px.
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/dictionary");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }

  // Home pill (52px at 1440px) keeps the input and its controls the same height (48px).
  // The search icon is an in-flow button in the pill, not an overlaid icon,
  // so the input needs no 44px icon padding (the old pl-11).
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const homeSearch = page.getByRole("combobox", { name: "Nhập chữ Hán" });
  const homeButton = page.getByRole("button", { name: "Tra từ" });
  const homeInputBox = await homeSearch.boundingBox();
  const homeButtonBox = await homeButton.boundingBox();
  const homeStyle = await homeSearch.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { fontSize: cs.fontSize, paddingTop: cs.paddingTop, paddingLeft: cs.paddingLeft };
  });
  expect(homeInputBox?.height).toBe(48);
  expect(homeButtonBox?.height).toBe(48);
  expect(homeStyle.fontSize).toBe("18px");
  expect(homeStyle.paddingTop).toBe("0px");
  expect(homeStyle.paddingLeft).toBe("4px");
});
