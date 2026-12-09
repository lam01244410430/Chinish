import { expect, test } from "@playwright/test";

const historyKey = "chinish.web.dictionary.history.v1";
const browse = "/dictionary?mode=results&level=1";

test("capture failures preserve typing and clear aborts stale search", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperties(window, {
      SpeechRecognition: { configurable: true, value: undefined },
      webkitSpeechRecognition: { configurable: true, value: undefined },
    });
  });
  await page.goto(browse);
  const input = page.getByRole("combobox", { name: "Tra từ" });
  const clear = page.getByRole("button", { name: "Xoá nội dung tra từ" });
  await expect(clear).toHaveCount(0);
  await input.fill("你好");
  await expect(page.getByRole("listbox", { name: "Gợi ý" }).getByRole("option")).toContainText("你好");
  await page.getByRole("button", { name: "Nói" }).click();
  await expect(page.getByRole("status")).toContainText("không hỗ trợ nhận dạng giọng nói");
  await expect(input).toHaveValue("你好");
  await clear.click();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("");
  await expect(clear).toHaveCount(0);
  await expect(page.getByRole("listbox", { name: "Gợi ý" }).getByRole("option")).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), historyKey)).toBeNull();
});

test("speech keeps drafts through denial, uses Mandarin, and inserts final transcripts only", async ({ page }) => {
  await page.addInitScript(() => {
    let starts = 0;
    class TestRecognition {
      lang = "";
      onerror = (_event: { error: string }) => undefined;
      onresult = (_event: { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string } }[] }) => undefined;
      start() {
        if (this.lang !== "zh-CN") throw new Error("Expected Mandarin");
        starts += 1;
        if (starts === 1) {
          setTimeout(() => this.onerror({ error: "not-allowed" }), 0);
        } else {
          this.onresult({ resultIndex: 0, results: [{ isFinal: false, 0: { transcript: "老师" } }] });
          setTimeout(() => this.onresult({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "学习" } }] }), 700);
        }
      }
      abort() {}
    }
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: TestRecognition });
  });
  await page.goto(browse);
  const input = page.getByRole("combobox", { name: "Tra từ" });
  await input.fill("你好");
  const mic = page.getByRole("button", { name: "Nói" });
  await mic.click();
  await expect(page.getByRole("status")).toContainText("Chưa cấp quyền");
  await mic.click();
  await expect(page.getByRole("status")).toContainText("Đang nghe");
  await expect(input).toHaveValue("你好");
  await expect(input).toHaveValue("学习");
  expect(await page.evaluate((key) => localStorage.getItem(key), historyKey)).toBeNull();
  await expect(page.getByRole("listbox", { name: "Gợi ý" }).getByRole("option")).toContainText("学习");
  await page.getByRole("listbox", { name: "Gợi ý" }).getByRole("option").click();
  await expect(page).toHaveURL("/dictionary/3f81c8bb2ca3acd4");
  await page.reload();
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "[]"), historyKey);
  expect(stored).toEqual([expect.objectContaining({ wordId: "3f81c8bb2ca3acd4", hanzi: "学习", pinyin: "xué xí" })]);
});

test("handwriting loads on demand and selection stays editable until submitted", async ({ page }) => {
  const assets: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("handwriting-templates")) assets.push(request.url());
  });
  await page.goto(browse);
  expect(assets).toHaveLength(0);
  await page.getByRole("button", { name: "Viết", exact: true }).click();
  const canvas = page.getByLabel("Ô viết chữ Hán");
  await expect(canvas).toBeVisible();
  await expect.poll(() => assets.length).toBe(1);
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Missing canvas");
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  const candidate = page.getByRole("group", { name: "Chữ gợi ý" }).getByRole("button", { name: "一", exact: true });
  await expect(candidate).toBeVisible();
  await candidate.click();
  await expect(canvas).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Tra từ" })).toHaveValue("一");
  await expect(page.getByRole("combobox", { name: "Tra từ" })).toBeFocused();
  expect(await page.evaluate((key) => localStorage.getItem(key), historyKey)).toBeNull();
  await page.getByRole("button", { name: "Tra từ", exact: true }).click();
  await expect(page).toHaveURL(/\/dictionary\/[0-9a-f]{16}$/);
});
