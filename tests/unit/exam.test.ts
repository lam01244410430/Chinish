import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { get } from "@vercel/blob";
import { db } from "@/server/db";
import { generateExam, gradeExam } from "@/server/exam-gen";
import { EXAM_SPECS, examClock } from "@/server/exam-spec";
import { getExam, nextSection, saveAnswers, startExam, startOfficialExam, submitExam } from "@/server/exams";
import { listOfficialPapers, officialExam, officialFile } from "@/server/official";
import { seededRng, type LessonWordData } from "@/server/exercises";
import { createUser } from "@/server/users";

vi.mock("@vercel/blob", () => ({ get: vi.fn() }));

const words: LessonWordData[] = Array.from({ length: 40 }, (_, i) => ({
  id: `w${i}`, simplified: `字${i}`, pinyin: `zi${i}`, meaningEn: `meaning ${i}`, meaningVi: `nghĩa ${i}`,
}));
const at = (minutes: number) => new Date(Date.UTC(2026, 0, 1, 0, minutes));

describe("examClock", () => {
  const sections = [{ minutes: 10 }, { minutes: 20 }];
  it("counts down inside the open section", () => {
    expect(examClock(sections, 0, at(0), at(4))).toMatchObject({ done: false, sectionIndex: 0, secondsLeft: 360 });
  });
  it("opens the next section when the time of the first runs out", () => {
    expect(examClock(sections, 0, at(0), at(10))).toMatchObject({ done: false, sectionIndex: 1, sectionStart: at(10), secondsLeft: 1200 });
  });
  it("is done once every section has run out", () => {
    expect(examClock(sections, 0, at(0), at(30)).done).toBe(true);
  });
  it("gives a section closed early its full time from the new start", () => {
    expect(examClock(sections, 1, at(3), at(22))).toMatchObject({ done: false, sectionIndex: 1, secondsLeft: 60 });
  });
});

describe("generateExam", () => {
  it.each(Object.entries(EXAM_SPECS).flatMap(([std, levels]) => Object.entries(levels).map(([level, spec]) => [std, Number(level), spec] as const)))(
    "HSK %s level %i has the section sizes of the spec and a valid key",
    (_std, level, spec) => {
      const { paper, keys } = generateExam(spec, words, words, seededRng(level), level <= 2 ? 3 : 4, level >= 4);
      expect(paper.sections.map((s) => s.items.length)).toEqual(spec.map((s) => s.questions));
      const items = paper.sections.flatMap((s) => s.items);
      expect(items.map((q) => q.number)).toEqual(items.map((_, i) => i + 1));
      for (const q of items) {
        if (q.type === "w_essay") expect(keys[q.number]).toBeUndefined();
        else if (q.options) {
          expect(q.options).toHaveLength(level <= 2 ? 3 : 4);
          expect(new Set(q.options.map((o) => JSON.stringify(o.label))).size).toBe(q.options.length);
          expect(q.options.map((o) => o.id)).toContain(keys[q.number]);
        } else expect(keys[q.number]).toBeTruthy();
      }
    },
  );

  it("grades only keyed questions", () => {
    const { paper, keys } = generateExam(EXAM_SPECS["3.0"][5]!, words, words, seededRng(1), 4, true);
    const result = gradeExam(paper, keys, { ...keys, "1": "wrong" });
    expect(result).toEqual([
      { kind: "listening", correct: 34, total: 35, ungraded: 0 },
      { kind: "reading", correct: 35, total: 35, ungraded: 0 },
      { kind: "writing", correct: 0, total: 0, ungraded: 2 },
    ]);
  });
});

describe("exam attempt", () => {
  const email = `exam-${Date.now()}@example.com`;
  let userId = "";
  beforeAll(async () => {
    userId = (await createUser({ email, password: "password123" })).id;
  });
  afterAll(async () => {
    await db.user.deleteMany({ where: { email } });
  });

  const keysOf = async (id: string) => (await db.examAttempt.findUniqueOrThrow({ where: { id } })).keys as Record<string, string>;

  it("hides the key while running, closes sections for good, and grades on submit", async () => {
    const { attemptId } = await startExam(userId, "3.0", 1, 7, at(0));
    const running = await getExam(userId, attemptId, at(1));
    expect(running).toMatchObject({ status: "running", sectionIndex: 0, secondsLeft: 11 * 60 });
    expect(running).not.toHaveProperty("keys");
    const keys = await keysOf(attemptId);

    // Question 21 belongs to the reading section, which is not open yet.
    expect(await saveAnswers(userId, attemptId, { "1": keys["1"]!, "21": keys["21"]! }, at(1))).toEqual({ saved: [1] });
    expect(await nextSection(userId, attemptId, 0, at(2))).toMatchObject({ status: "running", sectionIndex: 1, secondsLeft: 20 * 60 });
    // Listening is closed now.
    expect(await saveAnswers(userId, attemptId, { "2": keys["2"]!, "21": keys["21"]! }, at(3))).toEqual({ saved: [21] });

    const done = await submitExam(userId, attemptId, at(4));
    expect(done.status).toBe("submitted");
    if (done.status !== "submitted") return;
    expect(done.result).toEqual([
      { kind: "listening", correct: 1, total: 20, ungraded: 0 },
      { kind: "reading", correct: 1, total: 20, ungraded: 0 },
    ]);
    expect(done.keys).toEqual(keys);
    await expect(saveAnswers(userId, attemptId, { "22": "A" }, at(5))).rejects.toThrow("already submitted");
  });

  it("seals future sections while running and reveals them when they open", async () => {
    const { attemptId } = await startExam(userId, "3.0", 1, 7, at(0));
    const running = await getExam(userId, attemptId, at(1));
    if (running.status !== "running") throw new Error("expected running");
    const [listening, reading] = running.paper.sections;
    // The open section is fully visible; its question count and metadata stay intact for every section.
    expect(listening!.items[0]).toHaveProperty("type");
    expect(running.paper.sections.map((s) => s.items.length)).toEqual([20, 20]);
    // Future sections expose nothing but the question numbers.
    for (const item of reading!.items) expect(Object.keys(item).sort()).toEqual(["number", "type"]);
    expect(JSON.stringify(reading)).not.toContain("字");
    // Once the section opens, its content is there.
    const opened = await nextSection(userId, attemptId, 0, at(2));
    if (opened.status !== "running") throw new Error("expected running");
    expect(opened.paper.sections[1]!.items[0]).toHaveProperty("number");
    expect(Object.keys(opened.paper.sections[1]!.items[0]!).length).toBeGreaterThan(2);
  });

  it("submits by itself when the time is over", async () => {
    const { attemptId } = await startExam(userId, "2.0", 1, 7, at(0));
    expect(await getExam(userId, attemptId, at(16))).toMatchObject({ status: "running", sectionIndex: 1, secondsLeft: 16 * 60 });
    expect(await getExam(userId, attemptId, at(33))).toMatchObject({ status: "submitted", submittedAt: at(32) });
  });

  it("does not show another user's attempt", async () => {
    const { attemptId } = await startExam(userId, "3.0", 1);
    await expect(getExam("someone-else", attemptId)).rejects.toThrow("not found");
  });
});

describe("generateExam distractors", () => {
  it("never offers a word that shares a secondary sense with the answer", () => {
    const eat = { id: "a", simplified: "吃", pinyin: "chī", meaningEn: "to eat", meaningVi: "ăn", glosses: ["en:to eat", "vi:ăn"] };
    const meal = { id: "b", simplified: "吃饭", pinyin: "chī fàn", meaningEn: "to have a meal", meaningVi: "ăn cơm", glosses: ["en:to have a meal", "en:to eat", "vi:ăn cơm"] };
    for (let seed = 0; seed < 20; seed++) {
      const { paper } = generateExam([{ kind: "reading", questions: 6, minutes: 1 }], [eat], [eat, meal, ...words], seededRng(seed), 4, false);
      for (const q of paper.sections[0]!.items) expect(JSON.stringify(q)).not.toContain("吃饭");
    }
  });
});

describe("generateExam listening", () => {
  it("does not read out a word with two readings", () => {
    const long = { id: "p1", simplified: "长", pinyin: "cháng", meaningEn: "long", meaningVi: "dài" };
    const grow = { id: "p2", simplified: "长", pinyin: "zhǎng", meaningEn: "to grow", meaningVi: "lớn lên" };
    const { paper } = generateExam([{ kind: "listening", questions: 30, minutes: 1 }], [long, ...words.slice(0, 5)], [grow, ...words], seededRng(3), 4, false);
    expect(paper.sections[0]!.items.map((q) => q.audioText)).not.toContain("长");
  });
});

describe("official papers", () => {
  let userId: string;
  beforeAll(async () => {
    // The papers themselves are not in the repository; an audio file marks a paper as installed.
    const dir = mkdtempSync(path.join(tmpdir(), "official-"));
    for (const id of ["hsk2-4", "hsk3-2"]) {
      mkdirSync(path.join(dir, id));
      writeFileSync(path.join(dir, id, "audio.mp3"), "");
    }
    process.env.OFFICIAL_PAPERS_DIR = dir;
    userId = (await createUser({ email: `official-${Date.now()}@example.com`, password: "password123" })).id;
  });
  afterAll(async () => {
    delete process.env.OFFICIAL_PAPERS_DIR;
    await db.user.delete({ where: { id: userId } });
  });

  it("lists every level of both standards with the published section sizes", async () => {
    const papers = await listOfficialPapers();
    expect(papers.map((p) => p.id)).toEqual([1, 2, 3, 4, 5, 6].flatMap((l) => [`hsk2-${l}`]).concat([1, 2, 3, 4, 5, 6].map((l) => `hsk3-${l}`)));
    for (const p of papers) {
      expect(p.sections.map((s) => [s.kind, s.questions])).toEqual(EXAM_SPECS[p.standard][p.level]!.map((s) => [s.kind, s.questions]));
      expect(p.available).toBe(p.id === "hsk2-4" || p.id === "hsk3-2");
    }
  });

  it("numbers questions without gaps and keys every objective question", async () => {
    const { paper, keys } = (await officialExam("hsk2-4"))!;
    const items = paper.sections.flatMap((s) => s.items);
    expect(items.map((q) => q.number)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
    expect(items.filter((q) => q.sheet !== "text").every((q) => keys[q.number])).toBe(true);
    expect(items.filter((q) => q.sheet === "text").some((q) => keys[q.number])).toBe(false);
    expect(items.find((q) => q.number === 1)!.sheet).toBe("tf");
    expect(keys[56]).toMatch(/^[ABC]{3}$/);
  });

  it("does not start a paper whose files are missing", async () => {
    await expect(startOfficialExam(userId, "hsk3-1")).rejects.toThrow("Unknown exam");
  });

  it("keeps the key and the reference answers back until the paper is handed in", async () => {
    const { attemptId } = await startOfficialExam(userId, "hsk3-2", at(0));
    const running = await getExam(userId, attemptId, at(1));
    expect(running.paper.official?.id).toBe("hsk3-2");
    expect(running).not.toHaveProperty("keys");
    expect(JSON.stringify(running.paper)).not.toContain("key");

    const { keys } = (await officialExam("hsk3-2"))!;
    await saveAnswers(userId, attemptId, { 1: keys[1]!, 2: "?" }, at(1));
    await nextSection(userId, attemptId, 0, at(2));
    await nextSection(userId, attemptId, 1, at(3));
    await saveAnswers(userId, attemptId, { 60: keys[60]! }, at(4));
    const done = await submitExam(userId, attemptId, at(5));
    expect(done.status).toBe("submitted");
    if (done.status !== "submitted") return;
    expect(done.result.map((r) => [r.kind, r.correct, r.total])).toEqual([["listening", 1, 25], ["reading", 0, 25], ["writing", 1, 10]]);
  });

  it("serves only page images and the recording", () => {
    expect(officialFile("hsk3-2", "page-01.png")).toMatchObject({ type: "image/png", afterExam: false, blobPath: "official/hsk3-2/page-01.png" });
    expect(officialFile("hsk3-2", "after-01.png")?.afterExam).toBe(true);
    expect(officialFile("hsk3-2", "../hsk2-4/audio.mp3")).toBeNull();
    expect(officialFile("nope", "audio.mp3")).toBeNull();
  });
});

describe("official paper Blob storage", () => {
  it("uses the installed marker to expose only uploaded papers", async () => {
    const previousDir = process.env.OFFICIAL_PAPERS_DIR;
    const previousStore = process.env.BLOB_STORE_ID;
    const previousToken = process.env.BLOB_READ_WRITE_TOKEN;
    try {
      delete process.env.OFFICIAL_PAPERS_DIR;
      process.env.BLOB_STORE_ID = "store_test";
      delete process.env.BLOB_READ_WRITE_TOKEN;
      vi.mocked(get).mockResolvedValue({
        statusCode: 200,
        stream: new Response(JSON.stringify({ ids: ["hsk3-1"] })).body!,
        headers: new Headers(),
        blob: {} as never,
      });
      await vi.resetModules();
      const { listOfficialPapers: listFromBlob, officialExam: examFromBlob } = await import("@/server/official");
      const papers = await listFromBlob();
      expect(papers.filter((paper) => paper.available).map((paper) => paper.id)).toEqual(["hsk3-1"]);
      expect(await examFromBlob("hsk2-1")).toBeNull();
      expect(get).toHaveBeenCalledWith("official/installed.json", { access: "private" });
    } finally {
      if (previousDir === undefined) delete process.env.OFFICIAL_PAPERS_DIR;
      else process.env.OFFICIAL_PAPERS_DIR = previousDir;
      if (previousStore === undefined) delete process.env.BLOB_STORE_ID;
      else process.env.BLOB_STORE_ID = previousStore;
      if (previousToken === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
      else process.env.BLOB_READ_WRITE_TOKEN = previousToken;
    }
  });

  it("prefers the disk directory when it is set, even with a Blob store configured", async () => {
    const previousDir = process.env.OFFICIAL_PAPERS_DIR;
    const previousStore = process.env.BLOB_STORE_ID;
    const dir = mkdtempSync(path.join(tmpdir(), "official-disk-"));
    mkdirSync(path.join(dir, "hsk3-1"));
    writeFileSync(path.join(dir, "hsk3-1", "audio.mp3"), "");
    try {
      process.env.OFFICIAL_PAPERS_DIR = dir;
      process.env.BLOB_STORE_ID = "store_test";
      vi.mocked(get).mockClear();
      await vi.resetModules();
      const { listOfficialPapers: listFromDisk } = await import("@/server/official");
      expect((await listFromDisk()).filter((paper) => paper.available).map((paper) => paper.id)).toEqual(["hsk3-1"]);
      expect(get).not.toHaveBeenCalled();
    } finally {
      if (previousDir === undefined) delete process.env.OFFICIAL_PAPERS_DIR;
      else process.env.OFFICIAL_PAPERS_DIR = previousDir;
      if (previousStore === undefined) delete process.env.BLOB_STORE_ID;
      else process.env.BLOB_STORE_ID = previousStore;
    }
  });
});
