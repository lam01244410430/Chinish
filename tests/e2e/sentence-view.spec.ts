import { expect, test } from "@playwright/test";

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

  // Nothing translatable at all: the unavailable state.
  await page.goto(`/dictionary?q=${encodeURIComponent("𠀀")}`);
  await expect(page.getByText("Chưa có bản dịch cho câu này")).toBeVisible();

  // Blank input: introductory state.
  await page.goto("/dictionary");
  await expect(page.getByText("Nhập một từ để bắt đầu tra.")).toBeVisible();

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
  await expect(page).toHaveURL(/\/dictionary\/[a-z0-9]+$/);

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

  // IME composition: no suggestion while composing, one after composition ends.
  await page.goto("/dictionary");
  const search3 = page.getByRole("combobox", { name: "Nhập chữ Hán" });
  await search3.click();
  await search3.evaluate((el: HTMLInputElement) =>
    el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true, cancelable: true })));
  await search3.fill("ni");
  await expect(page.getByRole("listbox", { name: "Gợi ý" })).toHaveCount(0);
  await search3.evaluate((el: HTMLInputElement) =>
    el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, cancelable: true, data: "ni" })));
  await search3.fill("nihao");
  await expect(page.getByRole("listbox", { name: "Gợi ý" }).getByRole("option")).toContainText("你好");
});

test("sentence view: Han audio, opposite-language badge, pinyin line, supplementary Listen", async ({ page }) => {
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
  await expect(page.getByText("Chưa có bản dịch cho câu này")).toBeVisible();

  // All-unknown supplementary-plane Han: no pinyin line, but Listen IS offered (D3).
  await page.goto(`/dictionary?q=${encodeURIComponent("𠀀")}`);
  const aloneCard = page.locator("section", { has: page.getByRole("heading", { name: "Câu gốc" }) });
  await expect(aloneCard.getByRole("button", { name: "Nghe" })).toBeVisible();
  await expect(aloneCard.locator("p.mt-3")).toHaveCount(0);

  // A phrase word with no Vietnamese gloss shows the English gloss with an EN badge.
  // 佤 has no Vietnamese gloss on any of its rows, so the segmenter can only pick an EN-only entry.
  await page.goto(`/dictionary?q=${encodeURIComponent("佤好")}`);
  await expect(page.getByText("Wa ethnic group")).toBeVisible();
  const phraseRow = page.locator("li", { hasText: "Wa ethnic group" });
  await expect(phraseRow.getByText("EN", { exact: true })).toBeVisible();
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
  await expect(page).toHaveURL(new RegExp(`mode=results&page=${last}(?:&|$)`));
  await expect(page.locator('[data-testid="search-results"] li')).not.toHaveCount(0);
});

test("dictionary resolves without JavaScript", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto(`/dictionary?q=${encodeURIComponent("你好")}`);
  await expect(page).toHaveURL(/\/dictionary\/[a-z0-9]+$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("你好");
  await ctx.close();
});
