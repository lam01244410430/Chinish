import { expect, test, type Page } from "@playwright/test";
import path from "node:path";

const origin = "https://mobile.chinish.test";
const mobile = path.resolve("mobile/www");
const mime: Record<string, string> = {
  ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".svg": "image/svg+xml",
};

async function openMobile(page: Page, hasCards = false) {
  await page.route(origin + "/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.startsWith("/generated/")) {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      return;
    }
    const relative = pathname === "/" ? "index.html" : pathname.slice(1);
    await route.fulfill({ path: path.join(mobile, relative), contentType: mime[path.extname(relative)] });
  });
  await page.addInitScript((seeded) => {
    const cards = seeded ? ["一", "二", "三"].map((simplified, id) => ({
      word: { id: String(id), simplified, pinyin: "yi", vi: ["ví dụ"], en: [] },
      due: new Date(0).toISOString(),
    })) : [];
    document.addEventListener("DOMContentLoaded", () => document.documentElement.classList.add("themed"));
    Object.assign(window, {
      Capacitor: {
        nativePromise: async (_plugin: string, method: string, options: { query?: string }) => ({
          value: method === "cards" ? cards : method === "pack" ? { id: "test", rows: { word: 0, example: 0, hsk: 0 } }
            : method === "search" ? {
              words: options.query === "nihao" ? [{ id: "hello", simplified: "你好", pinyin: "nǐ hǎo", vi: ["xin chào"], en: [] }] : [],
              more: false,
            } : null,
        }),
      },
      chinishSrs: { rate: () => ({ due: new Date(Date.now() + 60_000) }) },
    });
  }, hasCards);
  await page.goto(origin);
}

function expectPose(page: Page, pose: string) {
  return expect.poll(() => page.locator(`img[src="assets/brand/${pose}.svg"]`).evaluate(
    (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
  )).toBe(true);
}

test("offline avatar selection updates the header, persists, and loads all options", async ({ page }) => {
  await openMobile(page);
  await expectPose(page, "wave");
  await page.getByRole("searchbox").fill("chinish-no-match");
  await expect(page.getByText("Không tìm thấy từ phù hợp.")).toBeVisible();
  await expectPose(page, "empty");
  await page.getByRole("button", { name: /Ảnh đại diện: Mực/ }).click();
  const picker = page.getByRole("region", { name: "Chọn ảnh đại diện" });
  await expect(picker.getByRole("heading")).toBeFocused();
  await expect(picker.getByRole("button")).toHaveCount(12);
  await expect.poll(() => picker.locator("img").evaluateAll(
    (images: HTMLImageElement[]) => images.every((img) => img.complete && img.naturalWidth > 0),
  )).toBe(true);
  await picker.getByRole("button", { name: "Tre" }).click();
  await expect(picker.getByRole("button", { name: "Tre" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: /Ảnh đại diện: Tre/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: /Ảnh đại diện: Tre/ })).toBeVisible();
  await expect(picker.getByRole("button", { name: "Tre" })).toHaveAttribute("aria-pressed", "true");
  await expect(picker.getByRole("button", { name: "Mực" })).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Ôn tập" }).click();
  await expect(page.getByText(/Chưa có thẻ nào/)).toBeVisible();
  await expectPose(page, "empty");
});

test("review ratings show retry, success, and queue completion poses", async ({ page }) => {
  await openMobile(page, true);
  await page.getByRole("button", { name: "Ôn tập" }).click();
  for (const [rating, message, pose] of [
    ["Học lại", "Thử lại nhé!", "thinking"],
    ["Ổn", "Bạn nhớ đúng rồi!", "happy"],
    ["Dễ", "Bạn đã ôn hết thẻ đến hạn!", "celebrate"],
  ] as const) {
    await page.getByRole("button", { name: "Xem đáp án" }).click();
    await page.getByRole("button", { name: rating, exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: message })).toBeVisible();
    await expectPose(page, pose);
  }
});

for (const action of ["enter", "submit", "compositionend"]) {
  test(`dictionary searches the composed text on ${action}`, async ({ page }) => {
    await openMobile(page);
    const input = page.getByRole("searchbox");
    await input.focus();
    await input.dispatchEvent("compositionstart");
    await input.fill("nihao");
    await expectPose(page, "wave");
    if (action === "enter") {
      await input.dispatchEvent("keydown", { key: "Enter", isComposing: true, cancelable: true });
    } else if (action === "submit") {
      await input.evaluate((node: HTMLInputElement) =>
        node.form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
      );
    } else {
      await input.dispatchEvent("compositionend", { data: "nihao" });
    }
    await expect(page.getByRole("button", { name: /你好/ })).toBeVisible();
    await expect(input).toBeFocused();
  });
}

test("candidate Enter is not canceled and the committed value is searched", async ({ page }) => {
  await openMobile(page);
  const input = page.getByRole("searchbox");
  await input.focus();
  await input.dispatchEvent("compositionstart");
  await input.fill("niha");
  const allowed = await input.evaluate((node: HTMLInputElement) => {
    const key = new KeyboardEvent("keydown", { key: "Enter", cancelable: true });
    Object.defineProperty(key, "keyCode", { value: 229 });
    const allowed = node.dispatchEvent(key);
    node.value = "nihao";
    node.dispatchEvent(new CompositionEvent("compositionend", { data: node.value }));
    return allowed;
  });
  expect(allowed).toBe(true);
  await expect(page.getByRole("button", { name: /你好/ })).toBeVisible();
  await expect(input).toBeFocused();
});

test("Enter outside composition searches and blurs the field", async ({ page }) => {
  await openMobile(page);
  const input = page.getByRole("searchbox");
  await input.fill("nihao");
  await input.press("Enter");
  await expect(page.getByRole("button", { name: /你好/ })).toBeVisible();
  await expect(input).not.toBeFocused();
});
