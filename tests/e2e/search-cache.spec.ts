import { expect, test } from "@playwright/test";

/** Search-box client cache (plan §7): warm backspace sends zero HTTP
 * requests and the cache key is the normalized query. Needs a seeded
 * database.
 *
 * No speculative prefetch: router.prefetch() on the dynamic detail route
 * issues no request without a loading boundary (probed 2026-12-06: 0
 * requests), and adding one breaks the no-JavaScript detail resolution —
 * the streamed page content only reveals itself via JS. The cache plus the
 * fast server resolver is the performance story; the dead prefetch was
 * removed rather than shipped as a no-op. */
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
