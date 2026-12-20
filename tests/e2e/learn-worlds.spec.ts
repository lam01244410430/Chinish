import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const createdEmails: string[] = [];
test.use({ contextOptions: { reducedMotion: "no-preference" } });

test.beforeEach(async ({ page }) => {
  const email = `learn-worlds-${randomUUID()}@example.com`;
  createdEmails.push(email);
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu").fill("password123");
  await page.getByRole("button", { name: "Tạo tài khoản", exact: true }).click();
  await expect(page).toHaveURL(/\/learn/);
});

test.afterAll(async () => {
  await db.user.deleteMany({ where: { email: { in: createdEmails } } });
  await db.$disconnect();
});

test("terrain stages and worlds preserve their baked colours", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "Làng khởi đầu", exact: true })).toBeVisible();
  await expect(page.getByText("Mở cổng làng", { exact: true })).toBeVisible();
  await expect(page.getByText("Sống trong làng", { exact: true })).toBeVisible();
  await expect(page.getByText("Vượt ải HSK 1", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /Học tiếp.*Chương 1 · Bài 1/ })).toHaveAttribute("href", "/learn/lesson/hsk1-u1-l1");
  const banners = page.getByTestId("chapter-banner");
  const terrains = page.getByTestId("chapter-terrain");
  const nodes = page.getByTestId("lesson-node");
  const firstChapter = page.locator('[data-chapter="1"]').getByTestId("lesson-node");
  const firstLesson = firstChapter.first();
  await expect(firstLesson.getByRole("link", { name: "Bài 1", exact: true })).toHaveAttribute("aria-current", "step");
  await expect(firstLesson.locator(".learn-node-label")).toHaveText("Bài 1 · Nhà gấu");
  for (const [index, place] of ["Ruộng lúa", "Giếng làng", "Cổng làng", "Kho thóc"].entries()) {
    const lesson = firstChapter.nth(index + 1);
    await expect(lesson).toHaveAttribute("data-status", "locked");
    await expect(lesson).toContainText("Đã khóa");
    await expect(lesson).not.toContainText(place);
    await expect(lesson.locator(".learn-node-circle img")).toHaveCount(1);
  }
  await expect(nodes.locator(".learn-node-circle img")).toHaveCount(50);
  await expect(firstChapter.nth(4)).toHaveAttribute("data-boss", "true");
  await expect(firstChapter.nth(4)).not.toContainText("Ải cuối chương");

  await expect(banners).toHaveCount(10);
  await expect(terrains).toHaveCount(10);
  await expect(terrains.nth(0)).toHaveCSS("background-image", /hsk1-sparse-open\.png/);
  await expect(terrains.nth(4)).toHaveCSS("background-image", /hsk1-growing-open\.png/);
  await expect(terrains.nth(9)).toHaveCSS("background-image", /hsk1-golden-open\.png/);

  const meanRGB = (index: number) => terrains.nth(index).evaluate(async (terrain) => {
    const source = getComputedStyle(terrain).backgroundImage.slice(5, -2);
    const image = new Image();
    image.src = source;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 56;
    canvas.height = 62;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const totals = [0, 0, 0];
    for (let i = 0; i < pixels.length; i += 4) {
      for (let channel = 0; channel < 3; channel++) totals[channel]! += pixels[i + channel]!;
    }
    return totals.map((total) => Math.round(total / (canvas.width * canvas.height)));
  });

  const [green, golden] = await Promise.all([meanRGB(0), meanRGB(9)]);
  expect(green[1]!).toBeGreaterThan(green[0]! + 40);
  expect(golden[0]!).toBeGreaterThan(golden[1]! + 20);
  expect(golden[1]!).toBeGreaterThan(golden[2]! + 70);

  for (const [label, level, place, bossTag, unitCount, lessonCount, scenarioTitle] of [
    ["HSK 5", 5, "Quảng trường", "Trùm chương", 22, 107, "Trung tâm chuyên nghiệp"],
    ["HSK 7-9", 7, "Bãi xương", "Trùm cuối — Địa ngục", 113, 564, "Tháp bậc thầy"],
  ] as const) {
    const levelLink = page.getByRole("link", { name: label, exact: true });
    await levelLink.click();
    await expect(page).toHaveURL(new RegExp(`/learn\\?level=${level}$`));
    await expect(levelLink).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name: scenarioTitle, exact: true })).toBeVisible();
    await expect(page.getByText("Hoàn thành cấp trước để mở bài đầu tiên của cấp này.", { exact: true })).toBeVisible();
    await expect(page.locator(".learn-chapter-picker")).toBeVisible();
    await expect(banners).toHaveCount(unitCount);
    await expect(terrains).toHaveCount(unitCount);
    await expect(page.getByText("Sắp ra mắt", { exact: true })).toHaveCount(0);
    await expect(nodes).toHaveCount(lessonCount);
    await expect(page.locator('[data-testid="lesson-node"][data-status="locked"]')).toHaveCount(lessonCount);
    await expect(nodes.getByRole("link")).toHaveCount(0);
    await expect(page.getByTestId("learn-panda")).toHaveCount(0);
    await expect(firstChapter.first()).toContainText("Bài 1");
    await expect(firstChapter.first()).toContainText("Đã khóa");
    await expect(firstChapter.first()).not.toContainText(place);
    await expect(nodes.nth(5).locator(".learn-node-place")).toHaveCount(0);
    await expect(page.locator(".learn-node-place")).toHaveCount(0);
    await expect(page.locator(".learn-boss-tag")).toHaveCount(0);
    await expect(nodes.locator(".learn-node-circle img")).toHaveCount(lessonCount);
    await expect(firstChapter.nth(4)).toHaveAttribute("data-boss", "true");
    await expect(firstChapter.nth(4)).not.toContainText(bossTag);

    const [r, g, b] = await meanRGB(0);
    if (level === 5) {
      expect(r!).toBeGreaterThan(g! + 20);
      expect(b!).toBeGreaterThan(g! + 15);
    } else {
      expect(r!).toBeGreaterThan(g! + 40);
      expect(g!).toBeGreaterThan(b!);
    }
  }
});

test("real progress reaches the HSK 1 finale and unlocks the plain HSK 2 path", async ({ page }) => {
  const user = await db.user.findUniqueOrThrow({ where: { email: createdEmails.at(-1)! } });
  const progress = Array.from({ length: 50 }, (_, index) => ({
    userId: user.id,
    lessonId: `hsk1-u${Math.floor(index / 5) + 1}-l${(index % 5) + 1}`,
    status: "completed",
    bestScore: [1, 0.9, 0.8][index % 3]!,
  }));
  await db.lessonProgress.createMany({ data: progress.slice(0, 24) });
  await page.goto("/learn?level=1");
  const fifth = page.locator('[data-chapter="5"]');
  await expect(fifth.getByTestId("chapter-banner")).toHaveAttribute("data-current", "true");
  await expect(fifth.getByTestId("learn-panda")).toHaveAttribute("src", "/learn/panda/happy.svg");

  await db.lessonProgress.createMany({ data: progress.slice(24, 49) });
  await page.reload();
  const tenth = page.locator('[data-chapter="10"]');
  await expect(tenth.getByTestId("chapter-banner")).toHaveAttribute("data-current", "true");
  await expect(tenth.getByTestId("chapter-banner")).toContainText("4/5 bài");
  await expect(tenth.getByTestId("learn-panda")).toHaveAttribute("src", "/learn/panda/celebrate.svg");
  await expect(tenth.getByTestId("lesson-node").last()).toContainText("Trùm cuối HSK 1");

  const completed = page.locator('[data-chapter="1"]');
  await expect(completed.getByText("Bài 1 · Nhà gấu")).toBeVisible();
  for (const [index, count] of [3, 2, 1].entries()) {
    await expect(completed.getByTestId("lesson-node").nth(index).getByRole("img", { name: `${count}/3` })).toBeVisible();
  }

  await db.lessonProgress.create({ data: progress[49]! });
  await page.goto("/learn?level=2");
  await expect(page.getByTestId("chapter-banner")).toHaveCount(16);
  await expect(page.getByTestId("chapter-terrain")).toHaveCount(16);
  await expect(page.getByTestId("lesson-node")).toHaveCount(77);
  await expect(page.getByRole("link", { name: "Bài 1", exact: true })).toHaveAttribute("href", "/learn/lesson/hsk2-u1-l1");
  const chapterPicker = page.getByRole("combobox", { name: "Chọn chương" });
  await expect(chapterPicker).toBeVisible();
  await chapterPicker.selectOption({ label: "Chương 2/16" });
  await expect(chapterPicker).toHaveValue("2");
  await page.setViewportSize({ width: 1366, height: 1000 });
  await chapterPicker.selectOption({ label: "Chương 16/16" });
  await expect(chapterPicker).toHaveValue("16");
  await page.getByRole("button", { name: "Đi", exact: true }).click();
  const finalChapter = page.getByRole("region", { name: "Chương 16", exact: true });
  await expect(finalChapter).toBeFocused();
  await expect(finalChapter.getByTestId("chapter-banner")).toBeInViewport();
  await expect(page.locator(".learn-node-place")).toHaveCount(0);
  await expect(page.getByText("Sắp ra mắt", { exact: true })).toHaveCount(0);

  await page.getByRole("link", { name: "HSK 3", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Trường học và công sở", exact: true })).toBeVisible();
  await expect(page.getByTestId("chapter-banner")).toHaveCount(20);
  await expect(page.getByTestId("chapter-terrain")).toHaveCount(0);
  await expect(page.getByTestId("lesson-node")).toHaveCount(98);
  await expect(page.locator(".learn-chapter-picker")).toBeVisible();
  await expect(page.getByText("Sắp ra mắt", { exact: true })).toHaveCount(0);
  await expect(page.locator(".learn-world-note")).toHaveCount(0);
});

test("scrub reverses and motion off clears the animation while chapter jumping still works", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const toggle = page.getByRole("switch", { name: "Chuyển động nền" });
  const first = page.locator(".learn-chapter-inner").first();
  const boundary = page.locator("[data-chapter='2']");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Dọc", exact: true }).click();
  await page.waitForTimeout(600);
  await page.evaluate(() => scrollTo(0, 0));
  // The toggle can be on before ScrollTrigger applies the boundary opacity at the top.
  await expect.poll(() => first.evaluate((chapter) =>
    chapter.style.getPropertyValue("--exit-opacity"))).not.toBe("");

  let previousSample: { opacity: string; time: number } | undefined;
  await expect.poll(async () => {
    const sample = await first.evaluate((chapter) => ({
      opacity: getComputedStyle(chapter).opacity,
      time: performance.now(),
    }));
    const stable = previousSample !== undefined
      && sample.opacity === previousSample.opacity
      && sample.time - previousSample.time >= 200;
    previousSample = sample;
    return stable;
  }, { intervals: [250] }).toBe(true);

  const midpoint = await boundary.evaluate((chapter) => chapter.getBoundingClientRect().top + scrollY - innerHeight / 2);
  const start = await first.evaluate((chapter) => Number(getComputedStyle(chapter).opacity));
  await page.evaluate((y) => scrollTo(0, y), midpoint);
  await expect.poll(() => first.evaluate((chapter) => Number(getComputedStyle(chapter).opacity))).toBeCloseTo(0.7, 1);
  await expect.poll(() => boundary.locator(".learn-chapter-inner").evaluate((chapter) =>
    Number(getComputedStyle(chapter).opacity))).toBeCloseTo(0.65, 1);
  await page.evaluate(() => scrollTo(0, 0));
  await expect.poll(() => first.evaluate((chapter) => Number(getComputedStyle(chapter).opacity))).toBeCloseTo(start, 2);

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(toggle).toBeEnabled();
  await expect(page.getByTestId("learn-scroll-hint")).toBeHidden();
  await expect(page.locator(".learn-boss-tag")).toHaveCount(0);
  const boss = await first.getByTestId("lesson-node").nth(4).boundingBox();
  const nextBanner = await boundary.getByTestId("chapter-banner").boundingBox();
  expect(boss!.y + boss!.height).toBeLessThan(nextBanner!.y);
  await page.getByRole("button", { name: "Tới Chương 10", exact: true }).click();
  const lastChapter = page.getByRole("region", { name: "Chương 10", exact: true });
  await expect(lastChapter).toBeFocused();
  await expect(lastChapter.getByTestId("chapter-banner")).toBeInViewport();
  const inners = page.locator(".learn-chapter-inner");
  expect(await inners.evaluateAll((chapters) => chapters.map((chapter) => {
    const style = getComputedStyle(chapter);
    return [style.opacity, style.transform];
  }))).toEqual(Array.from({ length: 10 }, () => ["1", "none"]));

  await page.reload();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(first).toHaveCSS("opacity", "1");
  await expect(page.locator(".learn-node[data-status='unlocked'] .learn-node-circle")).toHaveCSS("animation-name", "none");
});

test("390px shows a compact map without overflow or panda", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Dọc", exact: true }).click();
  await expect(page.getByTestId("learn-panda")).toBeHidden();
  await expect(page.locator(".learn-node-place").first()).toBeHidden();
  await expect(page.locator(".learn-node-label").first()).toBeVisible();
  const dot = page.getByRole("button", { name: "Tới Chương 1", exact: true });
  await expect(dot).toHaveCSS("width", "44px");
  await expect(dot).toHaveCSS("height", "44px");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
