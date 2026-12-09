import { expect, test } from "@playwright/test";

const fateId = "b5e0b7b682ffb8da";
const fatePath = `/dictionary/${fateId}`;
const historyKey = "chinish.web.dictionary.history.v1";

for (const width of [1440, 390]) {
  test(`uses sourced detail content at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(fatePath);
    await expect(page.locator("input[name=q]")).toHaveValue("命运");
    await expect(page.getByRole("link", { name: "Quay lại", exact: true })).toHaveAttribute("href", "/dictionary");
    const categories = page.getByTestId("word-type-navigation-scroll");
    await expect(categories.getByRole("link", { name: "Từ vựng" })).toHaveAttribute("aria-current", "true");
    await expect(page.getByTestId("traditional-word")).toHaveText("命運");
    const meaning = page.locator("#pos-noun").filter({ hasText: "số phận; định mệnh" });
    await expect(meaning).toBeVisible();
    await expect(meaning.locator("ol > li")).toHaveCount(1);
    await expect(meaning.locator('p[lang="vi"]')).toHaveCSS("font-size", width === 1440 ? "19px" : "18px");
    await expect(meaning.locator('p[lang="vi"]')).toHaveCSS("font-weight", "700");
    await expect(meaning).not.toContainText("LT:");
    await expect(meaning.locator('p[lang="zh-Hans"]')).toHaveCount(0);
    if (width === 1440) {
      expect(await page.locator(".word-detail-grid").evaluate((grid) => getComputedStyle(grid).gridTemplateColumns))
        .toBe("216px 792px 320px");
      await expect(page.locator('.word-detail-nav-sidebar a[href="#pos-noun"]')).toHaveAttribute("aria-current", "true");
    }
    await expect(page.locator("#classifiers a")).toHaveAttribute("href", "/dictionary/5ec98750aec66186");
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
    const unlock = meaning.getByRole("button", { name: /^(Mở khóa|Thu gọn)$/ });
    await unlock.click();
    await expect(unlock).toHaveAttribute("aria-expanded", "true");
    await expect(meaning.getByText("Nội dung chung của từ")).toBeVisible();
    await expect(page.getByText("Chưa có ví dụ", { exact: true })).toHaveCount(1);
    await expect(page.getByText("Danh mục từ", { exact: true })).toHaveCount(0);
    await expect(page.locator(".word-detail-nav")).toHaveCount(1);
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
