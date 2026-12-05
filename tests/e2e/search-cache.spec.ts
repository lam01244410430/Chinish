import { expect, test } from "@playwright/test";

/** Search-box client cache and prefetch (plan §7): warm backspace sends zero
 * HTTP requests, the cache key is the normalized query, and at most one
 * speculative navigation happens per suggestion. Needs a seeded database. */
test("suggestion cache: warm backspace and trailing space send no new request", async ({ page }) => {
  const suggestUrls: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/api/search?mode=suggest")) suggestUrls.push(req.url());
  });
  await page.goto("/dictionary");
  const search = page.getByRole("combobox", { name: "Nhập chữ Hán" });
  const suggestions = page.getByRole("listbox", { name: "Gợi ý" });

  await search.fill("你好");
  await expect(suggestions.getByRole("option")).toContainText("你好");
  expect(suggestUrls).toHaveLength(1);

  // Warm the cache for a second query, then retype the first: zero new requests.
  await search.fill("学习");
  await expect(suggestions.getByRole("option")).toContainText("学习");
  expect(suggestUrls).toHaveLength(2);
  await search.fill("你好");
  await expect(suggestions.getByRole("option")).toContainText("你好");
  // Long enough for a fetch to have fired (200ms debounce) if the cache had missed.
  await page.waitForTimeout(400);
  expect(suggestUrls).toHaveLength(2);

  // A trailing-space query normalizes to the same cache key: still no new request.
  await search.fill("你好 ");
  await expect(suggestions.getByRole("option")).toContainText("你好");
  await page.waitForTimeout(400);
  expect(suggestUrls).toHaveLength(2);
});

test("suggest endpoint: at most one item, blank returns empty", async ({ page }) => {
  const one = await page.request.get("/api/search?mode=suggest&q=%E4%BD%A0%E5%A5%BD");
  expect(one.ok()).toBe(true);
  const oneData = await one.json();
  expect(oneData.items).toHaveLength(1);
  expect(oneData.items[0].simplified).toBe("你好");
  const blank = await page.request.get("/api/search?mode=suggest&q=%20%20");
  expect(blank.ok()).toBe(true);
  expect((await blank.json()).items).toEqual([]);
  const miss = await page.request.get("/api/search?mode=suggest&q=zzzzqqqqxxxx");
  expect(miss.ok()).toBe(true);
  expect((await miss.json()).items).toEqual([]);
});

test("prefetch runs at most once per suggestion", async ({ page }) => {
  await page.goto("/dictionary");
  const search = page.getByRole("combobox", { name: "Nhập chữ Hán" });
  await search.fill("你好");
  const suggestions = page.getByRole("listbox", { name: "Gợi ý" });
  const option = suggestions.getByRole("option");
  await expect(option).toContainText("你好");
  const suggest = await page.request.get("/api/search?mode=suggest&q=%E4%BD%A0%E5%A5%BD");
  const wordId = (await suggest.json()).items[0].id as string;

  // Hover and focus the same option repeatedly: the prefetch dedup must keep it to one navigation.
  const prefetches: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes(`/dictionary/${wordId}`)) prefetches.push(req.url());
  });
  const button = option.locator("button");
  await button.hover();
  await button.focus();
  await button.hover();
  await button.focus();
  await page.waitForTimeout(500);
  expect(prefetches.length).toBeLessThanOrEqual(1);
});
