import path from "node:path";
import { expect, test } from "@playwright/test";

test("Android word details show the originating query or the word opened from history", async ({ page }) => {
  await page.clock.install();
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
    const good = word("good", "好", "hǎo", "tốt", "good");
    const bad = word("bad", "坏", "huài", "xấu", "bad");
    Object.assign(window, {
      Capacitor: {
        async nativePromise(_plugin: string, method: string, options: { query?: string; id?: string }) {
          if (method === "search") {
            const words = options.query === "nihao" ? [hello] : options.query === "一" ? [one]
              : options.query === "hao" ? [good] : [];
            return { value: { words, more: false } };
          }
          if (method === "detail") {
            if (options.id === hello.id) return { value: hello };
            if (options.id === one.id) return { value: one };
            if (options.id === good.id) return { value: { ...good, pos: ["proper noun", "transliteration"],
              senses: [{ ordinal: 1, pos: "adjective", meaningVi: "tốt; hay", meaningEn: null,
                definitionZh: "优点多的；使人满意的。", grammarPattern: null }],
              examples: [{ zh: "今天天气很好。", pinyin: "Jīntiān tiānqì hěn hǎo.", vi: "Hôm nay thời tiết rất đẹp.", en: null, reference: null, sense: 1 }],
              synonyms: [hello], antonyms: [bad],
              distinctions: [{ other: hello, same: "đều dùng để chào hỏi",
                currentNote: "好 là tính từ chỉ tính chất tốt.",
                otherNote: "你好 là lời chào cố định.", ordinal: 0 }] } };
            return { value: { ...bad, vi: [], pos: ["adjective"] } };
          }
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
  await expect(search).toBeFocused();
  await expect(search).toHaveCSS("outline-style", "none");
  await expect(search).toHaveCSS("box-shadow", "none");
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
  const signIn = page.getByRole("link", { name: "Đăng nhập", exact: true });
  await expect(signIn).toHaveAttribute("href", "https://chinish.vercel.app/login");
  const avatar = page.getByRole("button", { name: "Tôi", exact: true });
  await expect(avatar.locator("img")).toHaveJSProperty("complete", true);
  expect(await avatar.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await avatar.click();
  await expect(page.getByRole("heading", { name: "Tôi", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Từ đã lưu" })).toBeVisible();
  await page.getByRole("button", { name: "English", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Me", exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("button", { name: "Me", exact: true })).toBeVisible();
  const post = page.locator(".community-post").first();
  const menu = post.getByRole("button", { name: "Post options" });
  await expect(menu).toHaveCSS("border-top-width", "0px");
  await menu.click();
  await expect(post.getByRole("button", { name: "Report", exact: true })).toBeVisible();
  await expect(post.getByRole("button", { name: "Block", exact: true })).toBeVisible();
  await post.getByRole("heading").click();
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await menu.click();
  await post.getByRole("button", { name: "Report", exact: true }).click();
  await expect(post.getByText("Report saved on this device; not sent.")).toBeVisible();

  const highlights = page.getByRole("region", { name: "Study highlights" });
  const play = highlights.getByRole("button", { name: "Play highlights" });
  const pause = highlights.getByRole("button", { name: "Pause highlights" });
  if (await pause.isVisible()) await pause.click();
  const active = highlights.locator('.banner-dot[aria-current="true"]');
  const before = await active.getAttribute("aria-label");
  await play.click();
  await expect(pause).toBeFocused();
  await page.clock.fastForward(7000);
  await expect(active).not.toHaveAttribute("aria-label", before!);

  await search.fill("hao");
  await result("好").click();
  await expect(page.getByRole("heading", { name: /Adjective/ })).toBeVisible();
  await expect(page.getByText("1.", { exact: true })).toHaveCount(0);
  await expect(page.getByText("tốt; hay")).toBeVisible();
  await expect(page.getByText("优点多的；使人满意的。")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Distinguishing 好 ⇄ 你好" })).toBeVisible();
  await expect(page.getByText("SAME", { exact: true })).toBeVisible();
  await expect(page.getByText("đều dùng để chào hỏi")).toBeVisible();
  await expect(page.getByText("DIFFERENT", { exact: true })).toBeVisible();
  const distinctionColumns = page.locator(".distinction-column");
  await expect(distinctionColumns).toHaveCount(2);
  await expect(distinctionColumns.nth(0)).toContainText("好 là tính từ");
  await expect(distinctionColumns.nth(1)).toContainText("你好 là lời chào");
  await expect(page.getByText("今天天气很好。")).toBeVisible();
  await expect(page.getByText("Jīntiān tiānqì hěn hǎo.")).toBeVisible();
  await expect(page.getByText("Hôm nay thời tiết rất đẹp.")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Synonyms/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Antonyms/ })).toBeVisible();
  await result("坏").click();
  await expect(page.getByRole("heading", { name: "坏", exact: true })).toBeVisible();
  await expect(page.locator(".tags").getByText("Adjective", { exact: true })).toBeVisible();
  await expect(search).toHaveValue("坏");
});
