import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

/** HSK badges (plan §3): browse rows, suggestion, phrase word links and the
 *  detail header all show the level; a null level shows no chip. Needs a seeded database. */
test("HSK badges render on browse, suggestion, phrase words and detail header", async ({ page }) => {
  const study = await db.word.findFirstOrThrow({ where: { simplified: "学习", pinyinMarks: "xué xí" } });
  const indefinite = await db.word.findFirstOrThrow({ where: { simplified: "不定", pinyinMarks: "bù dìng" } });
  const pingpong = await db.word.findFirstOrThrow({ where: { simplified: "乒乓", pinyinMarks: "pīng pāng" } });

  // Browse list: the row link carries the badge; the null-level row has none.
  await page.goto(`/dictionary?q=${encodeURIComponent("学习")}&mode=results`);
  await expect(page.locator(`a[href="/dictionary/${encodeURIComponent("学习")}"]`)).toContainText("HSK 1");
  await page.goto(`/dictionary?q=${encodeURIComponent("不定")}&mode=results`);
  await expect(page.locator(`a[href="/dictionary/${encodeURIComponent("不定")}"]`)).toContainText("HSK 7-9");
  await page.goto(`/dictionary?q=${encodeURIComponent("乒乓")}&mode=results`);
  // Positive assertion first: a negated text check passes vacuously on a missing row.
  await expect(page.locator(`a[href="/dictionary/${encodeURIComponent("乒乓")}"]`)).toContainText("乒乓");
  await expect(page.locator(`a[href="/dictionary/${encodeURIComponent("乒乓")}"]`)).not.toContainText(/HSK [0-9]/);

  // The row ID agrees with the API: the first browse row for 学习 is the API's first item.
  const api = await page.request.get(`/api/search?q=${encodeURIComponent("学习")}&page=1`);
  const data = await api.json();
  expect(data.items[0].id).toBe(study.id);
  expect(data.items[0].hskLevel).toBe(1);

  // Suggestion: traditional spelling and badge on the first line.
  await page.goto("/dictionary");
  const search = page.getByRole("combobox", { name: "Nhập chữ Hán" });
  await search.fill("學習");
  const suggestions = page.getByRole("listbox", { name: "Gợi ý" });
  const option = suggestions.getByRole("option");
  await expect(option).toHaveCount(1);
  await expect(option).toContainText("學習");
  await expect(option).toContainText("HSK 1");
  // A simplified-only word shows the same spelling once, with its badge.
  await search.fill("学习");
  await expect(option).toContainText("学习");
  await expect(option).toContainText("HSK 1");

  // Phrase word links carry the badge; they name the specific entry
  // (?p=&t=), which canonical-redirects to the bare primary URL.
  await page.goto(`/dictionary?q=${encodeURIComponent("学习你好")}`);
  await expect(page.locator(`a[href^="/dictionary/${encodeURIComponent("学习")}?p="]`)).toContainText("HSK 1");

  // Detail header: badge for a leveled word and no label or chip for a null level.
  await page.goto(`/dictionary/${study.id}`);
  const studyHeader = page.locator("section", { has: page.getByRole("heading", { level: 1 }) });
  await expect(studyHeader).toContainText("HSK 1");
  for (const locale of ["vi", "en", "zh"]) {
    await page.context().addCookies([{ name: "locale", value: locale, url: new URL(page.url()).origin }]);
    await page.goto(`/dictionary/${pingpong.id}`);
    const pingpongHeader = page.locator("section", { has: page.getByRole("heading", { level: 1 }) });
    await expect(pingpongHeader).toContainText("乒乓");
    await expect(pingpongHeader).not.toContainText(/HSK|Ngoài HSK|Not in HSK|非HSK/);
  }

  // A long row at 320px still shows its badge without horizontal overflow.
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(`/dictionary?q=${encodeURIComponent("学习")}&mode=results`);
  await expect(page.locator(`a[href="/dictionary/${encodeURIComponent("学习")}"]`)).toContainText("HSK 1");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
