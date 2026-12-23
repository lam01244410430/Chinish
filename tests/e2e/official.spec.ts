import { expect, test } from "@playwright/test";

/** Official paper: published pages and recording beside our answer sheet, key shown after handing in. */
test("official paper from start to result", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/signup?next=/exam");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email").fill(`e2e-official-${Date.now()}@example.com`);
  await page.getByLabel("Mật khẩu").fill("password123");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(page).toHaveURL(/\/exam$/);
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("official-papers")).not.toContainText("chinesetest.cn");

  // The key pages stay closed until this user has handed the paper in.
  expect((await page.request.get("/api/official/hsk3-1/after-01.png")).status()).toBe(403);

  await page.getByTestId("exam-start-hsk3-1").click();
  await expect(page.getByTestId("exam-room")).toBeVisible();
  await expect(page.getByTestId("official-source")).toHaveCount(0);
  await expect(page.getByTestId("official-audio")).toHaveAttribute("src", "/api/official/hsk3-1/audio.mp3");
  await expect(page.getByRole("radiogroup", { name: "Câu trả lời cho câu 1", exact: true })).toBeVisible();
  const firstPage = page.getByTestId("official-pages").locator("img").first();
  await expect.poll(() => firstPage.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

  const ranged = await page.request.get("/api/official/hsk3-1/audio.mp3", { headers: { range: "bytes=0-99" } });
  expect(ranged.status()).toBe(206);
  expect(ranged.headers()["content-range"]).toMatch(/^bytes 0-99\/\d+$/);
  expect((await ranged.body()).length).toBe(100);

  // Question 1 of the HSK 3.0 level 1 sample paper has the published answer C.
  await page.getByTestId("sheet-1-C").click();
  await page.reload();
  await expect(page.getByTestId("sheet-1-C")).toHaveAttribute("aria-checked", "true");
  const closeSection = page.getByTestId("exam-close-section");
  await closeSection.click();
  await expect(page.getByText("Còn 19 câu chưa trả lời.")).toBeVisible();
  const dialog = page.getByRole("dialog", { name: "Kết thúc phần này? Bạn không thể quay lại sau khi sang phần tiếp theo." });
  await expect(dialog).toBeVisible();
  const cancel = dialog.getByRole("button", { name: "Huỷ", exact: true });
  const confirm = page.getByTestId("exam-confirm");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(confirm).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(cancel).toBeHidden();
  await expect(closeSection).toBeFocused();
  await closeSection.click();
  await confirm.click();

  // Reading: the recording is gone and the sheet starts at question 21.
  await expect(page.getByTestId("official-audio")).toHaveCount(0);
  await expect(page.getByTestId("sheet-21-A")).toBeVisible();
  await page.getByTestId("exam-close-section").click();
  await page.getByTestId("exam-confirm").click();

  await expect(page.getByTestId("exam-result")).toBeVisible();
  await expect(page.getByTestId("exam-total")).toHaveText("1/40");
  await expect(page.getByTestId("official-source")).toHaveCount(0);
  expect((await page.request.get("/api/official/hsk3-1/after-01.png")).status()).toBe(200);
  expect(errors).toEqual([]);
});
