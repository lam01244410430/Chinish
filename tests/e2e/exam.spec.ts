import { expect, test } from "@playwright/test";

/** Mock exam: start a paper, answer, close sections, see the result. Needs a seeded database. */
test("mock exam from start to result", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/signup?next=/exam");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email").fill(`e2e-exam-${Date.now()}@example.com`);
  await page.getByLabel("Mật khẩu").fill("password123");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(page).toHaveURL(/\/exam$/);
  await page.waitForLoadState("networkidle");

  await page.getByTestId("exam-start-3.0-1").click();
  await expect(page.getByTestId("exam-room")).toBeVisible();
  await expect(page.getByTestId("exam-timer")).toHaveText(/^1[12]:\d\d$/);

  // Listening: answer question 1, then check the answer survives a reload.
  await page.getByTestId("exam-opt-T").click();
  await expect(page.getByRole("button", { name: "1 Đã trả lời" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "1 Đã trả lời" })).toBeVisible();

  await page.getByTestId("exam-close-section").click();
  await expect(page.getByText("Còn 19 câu chưa trả lời.")).toBeVisible();
  await page.getByTestId("exam-confirm").click();

  // Reading opens at question 21 with its own clock.
  await expect(page.getByTestId("exam-number")).toHaveText("21");
  await expect(page.getByTestId("exam-timer")).toHaveText(/^(20:00|19:\d\d)$/);
  await page.getByTestId("exam-close-section").click();
  await page.getByTestId("exam-confirm").click();

  await expect(page.getByTestId("exam-result")).toBeVisible();
  await expect(page.getByTestId("exam-total")).toHaveText(/^[01]\/40$/);
  expect(errors).toEqual([]);
});
