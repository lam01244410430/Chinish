import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

const createdEmails: string[] = [];
test.afterAll(async () => {
  if (createdEmails.length) await db.user.deleteMany({ where: { email: { in: createdEmails } } });
});

/** Mock exam: start a paper, answer, close sections, see the result. Needs a seeded database. */
test("mock exam from start to result", async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/signup?next=/exam");
  await page.waitForLoadState("networkidle");
  const email = `e2e-exam-${Date.now()}@example.com`;
  createdEmails.push(email);
  await page.getByLabel("Email").fill(email);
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

  await page.locator("aside").getByRole("button", { name: "15", exact: true }).click();
  const choice = page.getByTestId("exam-opt-A");
  await expect(choice).toHaveCSS("font-size", "16px");
  await page.getByRole("button", { name: "Cỡ chữ" }).click();
  await expect(choice).toHaveCSS("font-size", "18px");
  await page.getByRole("button", { name: "Cỡ chữ" }).click();
  await expect(choice).toHaveCSS("font-size", "20px");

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

/** Listening plays at most twice at normal speed, and the count survives a reload. */
test("listening plays at most twice at normal speed", async ({ page }) => {
  await page.addInitScript(() => {
    const played: { text: string; rate: number }[] = [];
    Object.assign(window, { __played: played });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: class {
        text: string;
        rate = 1;
        onstart: (() => void) | null = null;
        constructor(text: string) { this.text = text; }
      },
    });
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        getVoices: () => [{ lang: "zh-CN", name: "Mandarin test voice" }],
        speak: (u: { text: string; rate: number; onstart?: (() => void) | null }) => {
          played.push({ text: u.text, rate: u.rate });
          u.onstart?.();
        },
        cancel: () => undefined, addEventListener: () => undefined, removeEventListener: () => undefined,
      },
    });
  });

  await page.goto("/signup?next=/exam");
  await page.waitForLoadState("networkidle");
  const email = `e2e-exam-play-${Date.now()}@example.com`;
  createdEmails.push(email);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu").fill("password123");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(page).toHaveURL(/\/exam$/);
  await page.getByTestId("exam-start-3.0-1").click();
  await expect(page.getByTestId("exam-room")).toBeVisible();

  // Autoplay on question 1 counts as the first heard play, at normal speed.
  await expect.poll(() => page.evaluate(() => (window as unknown as { __played: { rate: number }[] }).__played.length)).toBe(1);
  expect(await page.evaluate(() => (window as unknown as { __played: { rate: number }[] }).__played[0]?.rate)).toBe(1);
  await expect(page.getByRole("button", { name: "Nghe (còn 1 lần)" })).toBeVisible();

  // One manual replay uses the second play; the button then disables.
  await page.getByRole("button", { name: "Nghe (còn 1 lần)" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __played: { rate: number }[] }).__played.length)).toBe(2);
  await expect(page.getByRole("button", { name: "Nghe (còn 0 lần)" })).toBeDisabled();

  // The count survives a reload: no autoplay, button still disabled. The
  // disabled button proves the count persisted; the absence window below
  // proves playback did not fire anyway — autoplay runs on mount when plays
  // remain, so a 1s window with no playback after the reload is the check
  // a poll cannot express (absence cannot be proven by polling for a match).
  await page.reload();
  await expect(page.getByRole("button", { name: "Nghe (còn 0 lần)" })).toBeDisabled();
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => (window as unknown as { __played: { rate: number }[] }).__played.length)).toBe(0);
});

test("exam lists filter by HSK standard and use neutral start buttons", async ({ page }) => {
  const email = `e2e-exam-standards-${Date.now()}@example.com`;
  createdEmails.push(email);

  await page.goto("/signup?next=/exam");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu").fill("password123");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/exam");

  const expectStandard = async (standard: "2.0" | "3.0") => {
    const activeTab = page.getByRole("link", { name: standard, exact: true });
    await expect(activeTab).toHaveAttribute("aria-current", "page");
    await expect(activeTab).toHaveAttribute("href", `/exam?standard=${standard}`);

    const officialStandards = await page.locator('[data-testid="official-papers"] [data-standard]').evaluateAll((rows) =>
      rows.map((row) => row.getAttribute("data-standard")),
    );
    expect(officialStandards.length).toBeGreaterThan(0);
    expect(officialStandards.every((value) => value === standard)).toBe(true);
    await expect(page.locator('[data-testid="official-papers"] .btn-primary')).toHaveCount(0);

    const generated = page.getByTestId("generated-papers");
    await expect(generated).toHaveAttribute("data-standard", standard);
    const generatedIds = await generated.locator('button[data-testid^="exam-start-"]').evaluateAll((buttons) =>
      buttons.map((button) => button.getAttribute("data-testid")),
    );
    expect(generatedIds.length).toBeGreaterThan(0);
    expect(generatedIds.every((id) => id?.startsWith(`exam-start-${standard}-`))).toBe(true);
    await expect(generated.locator(".btn-primary")).toHaveCount(0);
  };

  await expectStandard("3.0");
  await page.goto("/exam?standard=invalid");
  await expectStandard("3.0");
  await page.getByRole("link", { name: "2.0", exact: true }).click();
  await expect(page).toHaveURL(/\/exam\?standard=2\.0$/);
  await expectStandard("2.0");

  await page.getByRole("combobox", { name: "Lọc theo cấp độ" }).click();
  await page.getByRole("option", { name: "HSK 4", exact: true }).click();
  await expect(page).toHaveURL(/\/exam\?standard=2\.0&level=4$/);
  const generated = page.getByTestId("generated-papers");
  await expect(generated.locator('button[data-testid^="exam-start-"]')).toHaveCount(1);
  await expect(generated.getByTestId("exam-start-2.0-4")).toBeVisible();
  await expect(page.getByTestId("official-papers").getByRole("heading", { level: 3 }).first()).toHaveText("HSK 4 · 2.0");

  for (const series of ["HSKK", "TOCFL", "BCT", "YCT"]) {
    await page.getByRole("navigation", { name: "Kỳ thi" }).getByRole("link", { name: series, exact: true }).click();
    await expect(page.getByRole("heading", { name: "Chưa có đề thi" })).toBeVisible();
    await expect(generated).toHaveCount(0);
  }
  await page.getByRole("navigation", { name: "Kỳ thi" }).getByRole("link", { name: "HSK", exact: true }).click();
  await expect(generated.getByTestId("exam-start-2.0-4")).toBeVisible();
});
