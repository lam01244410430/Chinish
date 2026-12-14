import { randomUUID } from "node:crypto";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { expect, test, type Page } from "@playwright/test";
import { idOf, keyOf } from "../../src/lib/dictionary-identity";

const db = new PrismaClient();
const tag = randomUUID();
const email = `dictionary-${tag}@example.test`;
const password = "local-dictionary-e2e";
const spelling = "词典测试";
const reading = "ci2 dian3 ce4 shi4";
const wordId = idOf(keyOf({ trad: "詞典測試", simp: spelling, pinyin: reading }));
const captureDir = process.env.ADMIN_SCREENSHOT_DIR;
let adminId: string;

test.beforeAll(async () => {
  const admin = await db.user.create({
    data: { email, passwordHash: await bcrypt.hash(password, 10), name: "Dictionary Editor", role: "ADMIN" },
  });
  adminId = admin.id;
});

test.afterAll(async () => {
  await db.lessonAttempt.deleteMany({ where: { userId: adminId } });
  await db.lessonProgress.deleteMany({ where: { userId: adminId } });
  const createdWords = await db.adminAuditLog.findMany({
    where: { actorId: adminId, action: "dictionary.word.create" }, select: { targetId: true },
  });
  const wordIds = [wordId, ...createdWords.map(({ targetId }) => targetId)];
  const childAudits = await db.adminAuditLog.findMany({
    where: { actorId: adminId, targetType: { in: ["wordSense", "example", "wordRelation"] } },
    select: { targetId: true },
  });
  await db.adminAuditLog.deleteMany({ where: { actorId: adminId } });
  await db.dictionaryOverride.deleteMany({
    where: { OR: [{ key: { in: [...wordIds, ...childAudits.map(({ targetId }) => targetId)] } }, { entity: "term", key: tag }] },
  });
  await db.hskTerm.deleteMany({ where: { id: tag } });
  await db.word.deleteMany({ where: { id: { in: wordIds } } });
  await db.user.deleteMany({ where: { email } });
  await db.$disconnect();
});

async function signIn(page: Page, baseURL: string, target = "/admin/dictionary") {
  await page.context().addCookies([{ name: "locale", value: "en", url: baseURL }]);
  await page.goto(target);
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL("/admin");
  await page.goto(target);
  await expect(page).toHaveURL(target);
}

test("dictionary filters and import history are real, accessible, and available on desktop and mobile", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signIn(page, baseURL!);
  const form = page.locator("form[action='/admin/dictionary']");
  await form.getByRole("searchbox").fill("xue2 xi2");
  await form.getByLabel("HSK level").selectOption("1");
  await form.getByLabel("Part of speech").selectOption("verb");
  await form.getByRole("button", { name: "Apply filters" }).click();
  const table = page.getByRole("table", { name: "Dictionary entries" });
  await expect(table.getByRole("row").filter({ hasText: "学习" })).toContainText("xué xí");
  const match = table.getByRole("link", { name: "Edit 学习", exact: true });
  const editor = (await match.getAttribute("href"))!;
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    for (const [name, url, heading] of [
      ["list", "/admin/dictionary?q=xue2+xi2&hsk=1&pos=verb", "Dictionary"],
      ["editor", editor, "Edit 学习"],
      ["imports", "/admin/imports", "Imports"],
    ] as const) {
      await page.goto(url);
      await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if (name === "editor") {
        const preview = page.getByRole("link", { name: "Preview public page" });
        await expect(preview).toHaveAttribute("href", "/dictionary/%E5%AD%A6%E4%B9%A0?p=xue2+xi2&t=%E5%AD%B8%E7%BF%92");
      }
      if (name === "imports") {
        await expect(page.getByTestId("import-total-hanViet")).toContainText(/[1-9]/);
        await expect(page.getByTestId("import-total-hanziTree")).toContainText(/[1-9]/);
        await expect(page.getByRole("table", { name: "Import history" })).toContainText("4ff9e3915ce87baaecd7ebe263085573a4ea3192");
      }
      if (captureDir) await page.screenshot({
        path: path.join(captureDir, `dictionary-${name}-${width === 390 ? "390" : "desktop"}.png`),
        fullPage: true, animations: "disabled",
      });
    }
  }
});

test("sense edits refresh untouched summaries without discarding a draft", async ({ page, baseURL }) => {
  const id = `mirrored-summary-${tag}`;
  const previous = "gốc từ loại metadatastartqa";
  const replacement = "nghĩa mới metadatanewqa";
  await db.word.create({ data: {
    id, simplified: "葡萄", traditional: "葡萄", pinyinNumbered: "pu2 tao2", pinyinMarks: "pú táo", pinyinPlain: "putao",
    pos: [], meaningEn: [], glossEn: [], meaningVi: [previous], glossVi: ["goc tu loai metadatastartqa"],
    searchVi: "goc tu loai metadatastartqa", source: "chinish",
    senses: { create: { ordinal: 1, meaningVi: previous, source: "chinish", sourceRef: "" } },
  } });
  try {
    await signIn(page, baseURL!, `/admin/dictionary/${id}`);
    const wordForm = page.locator("[data-slot='card']").filter({ has: page.getByRole("heading", { name: "Word details", exact: true }) });
    const pos = wordForm.getByLabel("Parts of speech (comma-separated)");
    const summary = wordForm.getByLabel("Vietnamese meanings (one per line)");
    const search = async (q: string) => {
      const response = await page.request.get("/api/search", { params: { q } });
      expect(response.ok()).toBe(true);
      return ((await response.json()).items as { id: string }[]).map((item) => item.id);
    };

    await pos.fill("noun");
    await wordForm.getByRole("button", { name: "Save", exact: true }).click();
    await expect(wordForm.getByRole("status")).toHaveText("Changes saved.");
    expect(await search("metadatastartqa")).toContain(id);

    const sense = page.locator("details").filter({ has: page.locator("summary").filter({ hasText: "Sense 1:" }) });
    await sense.locator("summary").click();
    await sense.getByLabel("Vietnamese meaning", { exact: true }).fill(replacement);
    await sense.getByRole("button", { name: "Save", exact: true }).click();
    await expect(sense.locator("summary")).toContainText(replacement);
    expect(await search("metadatastartqa")).not.toContain(id);
    expect(await search("metadatanewqa")).toContain(id);

    await pos.fill("adjective");
    await wordForm.getByRole("button", { name: "Save", exact: true }).click();
    await expect.poll(() => db.word.findUnique({ where: { id }, select: { pos: true } })).toEqual({ pos: ["adjective"] });
    await expect(summary).toHaveValue(replacement);
    expect(await search("metadatastartqa")).not.toContain(id);
    expect(await search("metadatanewqa")).toContain(id);

    await summary.fill(`${replacement} `);
    await wordForm.getByRole("button", { name: "Save", exact: true }).click();
    await expect(wordForm.getByRole("status")).toHaveText("Changes saved.");

    const nextMeaning = "nghĩa mới hơn metadatafinalqa";
    await sense.getByLabel("Vietnamese meaning", { exact: true }).fill(nextMeaning);
    await sense.getByRole("button", { name: "Save", exact: true }).click();
    await expect(sense.locator("summary")).toContainText(nextMeaning);
    await pos.fill("verb");
    await wordForm.getByRole("button", { name: "Save", exact: true }).click();
    await expect.poll(() => db.word.findUnique({ where: { id }, select: { pos: true } })).toEqual({ pos: ["verb"] });
    await expect(summary).toHaveValue(nextMeaning);
    expect(await search("metadatanewqa")).not.toContain(id);
    expect(await search("metadatafinalqa")).toContain(id);

    const draft = "bản nháp chưa lưu";
    const latestMeaning = "nghĩa mới nhất metadatalatestqa";
    await summary.fill(draft);
    await sense.getByLabel("Vietnamese meaning", { exact: true }).fill(latestMeaning);
    await sense.getByRole("button", { name: "Save", exact: true }).click();
    await expect(sense.locator("summary")).toContainText(latestMeaning);
    await expect(summary).toHaveValue(draft);
    expect(await search("metadatalatestqa")).toContain(id);
  } finally {
    await db.dictionaryOverride.deleteMany({ where: { key: id } });
    await db.word.delete({ where: { id } });
  }
});

test("a CRLF summary refreshes after a mirrored sense edit without a reload", async ({ page, baseURL }) => {
  const id = `mirrored-crlf-${tag}`;
  const previous = "dòng cũ metadataoldcrlf\r\ndòng tiếp theo";
  const replacement = "nghĩa mới metadatafreshcrlf";
  await db.word.create({ data: {
    id, simplified: "葡萄", traditional: "葡萄", pinyinNumbered: "pu2 tao2", pinyinMarks: "pú táo", pinyinPlain: "putao",
    pos: [], meaningEn: [], glossEn: [], meaningVi: [previous], glossVi: [],
    senses: { create: { ordinal: 1, meaningVi: previous, source: "chinish", sourceRef: "" } },
    source: "chinish",
  } });
  try {
    await signIn(page, baseURL!, `/admin/dictionary/${id}`);
    const wordForm = page.locator("[data-slot='card']").filter({ has: page.getByRole("heading", { name: "Word details", exact: true }) });
    const summary = wordForm.getByLabel("Vietnamese meanings (one per line)");
    await expect(summary).toHaveValue(previous.replace("\r\n", "\n"));
    const sense = page.locator("details").filter({ has: page.locator("summary").filter({ hasText: "Sense 1:" }) });
    await sense.locator("summary").click();
    await sense.getByLabel("Vietnamese meaning", { exact: true }).fill(replacement);
    await sense.getByRole("button", { name: "Save", exact: true }).click();
    await expect(sense.locator("summary")).toContainText(replacement);

    await wordForm.getByLabel("Parts of speech (comma-separated)").fill("noun");
    await wordForm.getByRole("button", { name: "Save", exact: true }).click();
    await expect(wordForm.getByRole("status")).toHaveText("Changes saved.");
    expect(await db.word.findUnique({ where: { id }, select: { pos: true, meaningVi: true } }))
      .toEqual({ pos: ["noun"], meaningVi: [replacement] });
    await expect(summary).toHaveValue(replacement);
  } finally {
    await db.dictionaryOverride.deleteMany({ where: { key: id } });
    await db.word.delete({ where: { id } });
  }
});

test("admin edits, assigns, validates, audits, and deletes dictionary records", async ({ page, baseURL }) => {
  page.setDefaultTimeout(10_000);
  await signIn(page, baseURL!, "/admin/dictionary/new");
  await page.getByLabel("Simplified", { exact: true }).fill(spelling);
  await page.getByLabel("Traditional", { exact: true }).fill("詞典測試");
  await page.getByLabel("Numbered pinyin").fill(reading);
  await page.getByLabel("English meanings (one per line)").fill("dictionary test");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(`/admin/dictionary/${wordId}`);
  await expect(page.getByText("Protected from reimport")).toBeVisible();

  const wordForm = page.locator("section, [data-slot='card']").filter({ has: page.getByRole("heading", { name: "Word details", exact: true }) });
  await wordForm.getByLabel("English meanings (one per line)").fill("updated dictionary test");
  await wordForm.getByRole("button", { name: "Save", exact: true }).click();
  await expect(wordForm.getByRole("status")).toHaveText("Changes saved.");

  const detail = (summary: string | RegExp) => page.locator("details").filter({ has: page.locator("summary").filter({ hasText: summary }) });
  const openDetail = async (summary: string | RegExp) => {
    const entry = detail(summary);
    if ((await entry.getAttribute("open")) === null) await entry.locator("summary").click();
    await expect(entry).toHaveAttribute("open");
    return entry;
  };
  const save = async (form: ReturnType<typeof detail>) => {
    await form.getByRole("button", { name: "Save", exact: true }).click();
    await expect(form.getByRole("status")).toHaveText("Changes saved.");
  };
  const addSense = await openDetail("Add sense");
  await addSense.getByRole("button", { name: "Save", exact: true }).click();
  await expect(addSense.getByRole("alert")).toContainText("Check the required fields");
  await addSense.getByLabel("English meaning", { exact: true }).fill("original meaning");
  await save(addSense);
  const editSense = await openDetail(/Sense 1: original meaning/);
  await editSense.getByLabel("English meaning", { exact: true }).fill("edited meaning");
  await editSense.getByRole("button", { name: "Save", exact: true }).click();
  await expect(detail(/Sense 1: edited meaning/)).toBeVisible();

  const addExample = await openDetail("Add example");
  await addExample.getByLabel("Chinese sentence").fill("这是一个测试。");
  await addExample.getByLabel("Sense", { exact: true }).selectOption({ label: "Sense 1: edited meaning" });
  await save(addExample);
  const editExample = await openDetail("这是一个测试。");
  await editExample.getByLabel("English translation").fill("This is a test.");
  await save(editExample);

  const reference = await db.word.findFirstOrThrow({ where: { simplified: "学习", hskLevel: 1 }, select: { id: true } });
  const addRelation = await openDetail("Add relation");
  await addRelation.getByLabel("Related word ID").fill(reference.id);
  await save(addRelation);
  const editRelation = await openDetail(/Synonym: 学习/);
  await editRelation.getByLabel("Relation type").selectOption("ANTONYM");
  await editRelation.getByRole("button", { name: "Save", exact: true }).click();
  await expect(detail(/Antonym: 学习/)).toBeVisible();

  const term = await db.hskTerm.findFirstOrThrow({ where: { wordId: reference.id } });
  await db.hskTerm.create({ data: {
    id: tag, wordId: reference.id, level: term.level, levelLabel: term.levelLabel, pinyinRaw: term.pinyinRaw,
    simplifiedRaw: term.simplifiedRaw, traditionalRaw: term.traditionalRaw, pos: term.pos, cedictKeys: term.cedictKeys,
  } });
  const assign = await openDetail("Assign an existing HSK term");
  await assign.getByLabel("HSK term ID").fill(tag);
  await assign.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(page.getByText(tag, { exact: true })).toBeVisible();
  expect((await db.word.findUniqueOrThrow({ where: { id: wordId } })).hskLevel).toBe(term.level);
  page.on("dialog", (dialog) => dialog.accept());
  await wordForm.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(wordForm.getByRole("alert")).toContainText("still in use");

  const example = await db.example.findFirstOrThrow({ where: { wordId } });
  const updatedSense = await openDetail(/Sense 1: edited meaning/);
  await updatedSense.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(updatedSense).toHaveCount(0);
  expect((await db.example.findUniqueOrThrow({ where: { id: example.id } })).senseId).toBeNull();
  const antonym = await openDetail(/Antonym: 学习/);
  await antonym.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(antonym).toHaveCount(0);
  await editExample.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(editExample).toHaveCount(0);
  await page.goto(`/admin/dictionary/${reference.id}`);
  const reassign = await openDetail("Assign an existing HSK term");
  await reassign.getByLabel("HSK term ID").fill(tag);
  await reassign.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(page.getByText(tag, { exact: true })).toBeVisible();
  expect((await db.word.findUniqueOrThrow({ where: { id: wordId } })).hskLevel).toBeNull();
  await page.goto(`/admin/dictionary/${wordId}`);
  const lesson = await db.lesson.findFirstOrThrow({ select: { id: true } });
  const attempt = await db.lessonAttempt.create({ data: {
    userId: adminId, lessonId: lesson.id, total: 1,
    exercises: { exercises: [], keys: [{ type: "mc_meaning", wordIds: [wordId], correct: wordId }] },
  } });
  await wordForm.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(wordForm.getByRole("alert")).toContainText("unfinished lessons");
  const later = new Date(attempt.startedAt.getTime() + 1_000);
  await db.lessonAttempt.create({ data: {
    userId: adminId, lessonId: lesson.id, total: 1, correct: 1, score: 1, passed: true,
    exercises: { exercises: [], keys: [] }, startedAt: later, completedAt: later,
  } });
  await wordForm.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page).toHaveURL("/admin/dictionary");
  expect(await db.word.findUnique({ where: { id: wordId } })).toBeNull();
  const staleSubmit = await page.request.post(`/api/lessons/${lesson.id}/submit`, { data: { attemptId: attempt.id } });
  expect(staleSubmit.ok()).toBe(true);
  expect(await staleSubmit.json()).toMatchObject({ passed: false, total: 1 });
  expect(await db.dictionaryOverride.findUnique({ where: { entity_key: { entity: "word", key: wordId } } })).toMatchObject({ deleted: true });
  const audits = await db.adminAuditLog.findMany({ where: { actorId: adminId } });
  expect(audits.map(({ action }) => action)).toEqual(expect.arrayContaining([
    "dictionary.word.create", "dictionary.word.update", "dictionary.word.delete", "dictionary.term.assign",
    "dictionary.sense.create", "dictionary.sense.update", "dictionary.sense.delete",
    "dictionary.example.create", "dictionary.example.update", "dictionary.example.delete",
    "dictionary.relation.create", "dictionary.relation.update", "dictionary.relation.delete",
  ]));

  const openNewWord = async () => {
    await page.goto("/admin/dictionary/new");
    await page.getByLabel("Simplified", { exact: true }).fill(spelling);
    await page.getByLabel("Traditional", { exact: true }).fill("詞典測試");
    await page.getByLabel("Numbered pinyin").fill(reading);
    await page.getByRole("button", { name: "Save", exact: true }).click();
  };
  await openNewWord();
  await expect(page).toHaveURL(`/admin/dictionary/${wordId}`);
  const suggest = async (query: string) => {
    const response = await page.request.get(`/api/search?mode=suggest&q=${encodeURIComponent(query)}`);
    expect(response.ok()).toBe(true);
    return response.json();
  };
  const renamed = "词典测试甲";
  expect(await suggest(renamed)).toMatchObject({ items: [] });
  await wordForm.getByLabel("Simplified", { exact: true }).fill(renamed);
  await wordForm.getByRole("button", { name: "Save", exact: true }).click();
  await expect(wordForm.getByRole("status")).toHaveText("Changes saved.");
  expect(await suggest(renamed)).toMatchObject({ items: [{ id: wordId }] });
  await openNewWord();
  await expect(page).toHaveURL(/\/admin\/dictionary\/[a-f0-9-]{36}$/);
  expect(await db.word.findUnique({ where: { id: wordId } })).toMatchObject({ simplified: "词典测试甲" });
  await openNewWord();
  await expect(page).toHaveURL("/admin/dictionary/new");
  await expect(wordForm.getByRole("alert")).toContainText("already exists");
});
