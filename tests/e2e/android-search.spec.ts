import path from "node:path";
import { expect, test } from "@playwright/test";

test("Android word details show the originating query or the word opened from history", async ({ page }) => {
  await page.route("http://chinish.test/**", (route) => {
    const file = new URL(route.request().url()).pathname.slice(1) || "index.html";
    if (file.startsWith("generated/") || file === "favicon.ico") return route.fulfill({ status: 404 });
    return route.fulfill({ path: path.resolve("mobile/www", file) });
  });
  await page.addInitScript(() => {
    const word = (id: string, simplified: string, pinyin: string, vi: string, en: string) => ({
      id, simplified, traditional: simplified, pinyin, vi: [vi], en: [en], pos: [], examples: [],
    });
    const hello = word("hello", "你好", "nǐ hǎo", "xin chào", "hello");
    const one = word("one", "一", "yī", "một", "one");
    Object.assign(window, {
      Capacitor: {
        async nativePromise(_plugin: string, method: string, options: { query?: string; id?: string }) {
          if (method === "search") {
            const words = options.query === "nihao" ? [hello] : options.query === "一" ? [one] : [];
            return { value: { words, more: false } };
          }
          if (method === "detail") return { value: options.id === hello.id ? hello : one };
          if (method === "cards") return { value: [] };
          if (method === "practice") return { value: [hello] };
          throw new Error("Unexpected Android method: " + method);
        },
      },
    });
  });
  await page.goto("http://chinish.test/");
  await page.evaluate(() => document.documentElement.classList.add("themed"));

  const search = page.getByRole("searchbox");
  const result = (word: string) => page.locator(".result").filter({ hasText: word });
  const home = page.getByRole("button", { name: "Từ điển", exact: true });
  await search.click();
  await search.fill("nihao");
  await result("你好").click();
  await expect(page.getByRole("heading", { name: "你好", exact: true })).toBeVisible();
  await expect(search).toHaveValue("nihao");

  await home.click();
  await page.getByRole("button", { name: "Viết chữ Hán" }).click();
  const canvas = page.locator(".handwriting canvas");
  await expect(canvas).toBeVisible();
  const bounds = (await canvas.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width * 0.2, bounds.y + bounds.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.8, bounds.y + bounds.height * 0.5, { steps: 8 });
  await page.mouse.up();
  await page.getByRole("button", { name: "一", exact: true }).click();
  await expect(result("一")).toBeVisible();
  await expect(search).toHaveValue("一");

  await home.click();
  await page.getByRole("button", { name: "Lịch sử tra từ" }).click();
  await result("你好").click();
  await expect(page.getByRole("heading", { name: "你好", exact: true })).toBeVisible();
  await expect(search).toHaveValue("你好");

  await home.click();
  await search.click();
  const recent = page.locator(".recent-row");
  await expect(recent.getByRole("button", { name: "你好", exact: true })).toHaveText("你好");
  await recent.getByRole("button", { name: "Xoá 你好 khỏi tra cứu gần đây" }).click();
  await expect(recent).toHaveCount(0);
  await home.click();
  await search.click();
  await expect(recent).toHaveCount(0);
  await home.click();
  await page.getByRole("button", { name: "Lịch sử tra từ" }).click();
  await expect(result("你好")).toBeVisible();

  await home.click();
  const banners = page.getByRole("region", { name: "Gợi ý học tập" });
  const dot = banners.getByRole("button", { name: "Hiện gợi ý 2" });
  await dot.click();
  await expect(dot).toHaveAttribute("aria-current", "true");
  await banners.getByRole("button", { name: /Flashcard/ }).click();
  await expect(page.getByRole("heading", { name: "Flashcard", exact: true })).toBeVisible();

  await home.click();
  await page.getByRole("button", { name: "Tôi · Khách" }).click();
  await expect(page.getByRole("heading", { name: "Tôi", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Từ đã lưu" })).toBeVisible();
  await page.getByRole("button", { name: "English", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Me", exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("button", { name: "Me · Guest" })).toBeVisible();
});
