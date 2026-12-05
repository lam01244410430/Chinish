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
  await page.goto("/dictionary");
  const search2 = page.getByRole("combobox", { name: "Nhập chữ Hán" });
  await page.route(
    (url) => url.pathname === "/api/search" && url.searchParams.get("mode") === "suggest" && url.searchParams.get("q") === "学",
    async (route) => {
      await new Promise((r) => setTimeout(r, 800));
      await route.continue().catch(() => undefined);
    },
  );
  await search2.fill("学");
  await page.waitForTimeout(350); // debounce fired, delayed response in flight
  await search2.fill("学习");
  const suggestions = page.getByRole("listbox", { name: "Gợi ý" });
  await expect(suggestions.getByRole("option")).toContainText("xué xí");
  await page.waitForTimeout(900); // the delayed 学 response has now arrived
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

test("dictionary resolves without JavaScript", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto(`/dictionary?q=${encodeURIComponent("你好")}`);
  await expect(page).toHaveURL(/\/dictionary\/[a-z0-9]+$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("你好");
  await ctx.close();
});
