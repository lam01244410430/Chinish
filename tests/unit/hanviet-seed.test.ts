import { describe, expect, it } from "vitest";
import {
  expandCharRows,
  isLocalDatabaseUrl,
  planWordUpdates,
  type DbWord,
  type SeedWordInput,
} from "@/lib/hanviet-seed";

const dbWord = (partial: Partial<DbWord> & Pick<DbWord, "id" | "simplified">): DbWord => ({
  traditional: partial.simplified,
  pinyinMarks: "xué xí",
  pinyinNumbered: "xue2 xi2",
  hskLevel: null,
  hanviet: null,
  ...partial,
});

const seedWord = (partial: Partial<SeedWordInput> & Pick<SeedWordInput, "hanzi" | "hanviet">): SeedWordInput => ({
  pinyin: "xué xí",
  traditional: null,
  status: "certain",
  hsk: null,
  ...partial,
});

describe("expandCharRows", () => {
  it("expands pinyin-keyed readings and drops internal fields", () => {
    const { rows, skippedEmpty } = expandCharRows([
      {
        char: "行", traditional: "行", hanviet: ["hành", "hàng"],
        hanviet_by_pinyin: { xing2: "hành", hang2: "hàng/hạng" }, status: "certain",
      },
      {
        char: "栅", traditional: "柵", hanviet: ["sách"],
        hanviet_by_pinyin: {}, status: "rule-inferred",
      },
      {
        char: "空", traditional: null, hanviet: [],
        hanviet_by_pinyin: { kong1: " " }, status: "provisional",
      },
    ]);
    expect(skippedEmpty).toBe(1);
    expect(rows).toEqual([
      { char: "行", pinyin: "hang2", hanviet: "hàng/hạng", kind: "pinyin", status: "certain", source: "internal" },
      { char: "行", pinyin: "xing2", hanviet: "hành", kind: "pinyin", status: "certain", source: "internal" },
      { char: "栅", pinyin: "", hanviet: "sách", kind: "general", status: "rule-inferred", source: "internal" },
    ]);
  });
});

describe("planWordUpdates", () => {
  it("matches by simplified, pinyin and traditional", () => {
    const plan = planWordUpdates(
      [seedWord({ hanzi: "学习", hanviet: "học tập", traditional: "學習", hsk: 1 })],
      [dbWord({ id: "a", simplified: "学习", traditional: "學習", hskLevel: 1 })],
    );
    expect(plan.planned).toEqual([
      { wordId: "a", simplified: "学习", hanviet: "học tập", status: "certain", alreadySame: false },
    ]);
    expect(plan.counts).toMatchObject({ matchedInputs: 1, toUpdate: 1, alreadySame: 0 });
  });

  it("resolves ambiguity by HSK priority, then traditional == simplified, else skips", () => {
    const words = [
      dbWord({ id: "hsk", simplified: "面", traditional: "麵", pinyinMarks: "miàn", pinyinNumbered: "mian4", hskLevel: 2 }),
      dbWord({ id: "plain", simplified: "面", traditional: "面", pinyinMarks: "miàn", pinyinNumbered: "mian4" }),
    ];
    const byHsk = planWordUpdates(
      [seedWord({ hanzi: "面", hanviet: "diện", pinyin: "miàn", hsk: 2 })], words,
    );
    expect(byHsk.planned[0]?.wordId).toBe("hsk");

    const noHsk = words.map((word) => ({ ...word, hskLevel: null }));
    const bySameScript = planWordUpdates(
      [seedWord({ hanzi: "面", hanviet: "diện", pinyin: "miàn" })], noHsk,
    );
    expect(bySameScript.planned[0]?.wordId).toBe("plain");

    const stillAmbiguous = [
      { ...noHsk[0]!, traditional: "麵" },
      { ...noHsk[1]!, traditional: "麪" },
    ];
    const skipped = planWordUpdates(
      [seedWord({ hanzi: "面", hanviet: "diện", pinyin: "miàn" })], stillAmbiguous,
    );
    expect(skipped.planned).toEqual([]);
    expect(skipped.counts.ambiguousSkipped).toBe(1);
  });

  it("applies one reading to identical-key duplicates differing only in pinyin case", () => {
    const plan = planWordUpdates(
      [seedWord({ hanzi: "白云", hanviet: "bạch vân", pinyin: "bái yún", traditional: "白雲" })],
      [
        dbWord({ id: "a", simplified: "白云", traditional: "白雲", pinyinMarks: "Bái yún", pinyinNumbered: "Bai2 yun2" }),
        dbWord({ id: "b", simplified: "白云", traditional: "白雲", pinyinMarks: "bái yún", pinyinNumbered: "bai2 yun2" }),
      ],
    );
    expect(plan.planned.map((update) => update.wordId)).toEqual(["a", "b"]);
    expect(plan.counts).toMatchObject({ matchedInputs: 1, plannedWords: 2, ambiguousSkipped: 0 });
  });

  it("skips conflicting readings for one word unless HSK or same-script decides", () => {
    const words = [dbWord({ id: "a", simplified: "面", pinyinMarks: "miàn", pinyinNumbered: "mian4" })];
    const conflict = planWordUpdates([
      seedWord({ hanzi: "面", hanviet: "diện", pinyin: "miàn", traditional: "面" }),
      seedWord({ hanzi: "面", hanviet: "miến", pinyin: "miàn", traditional: "面" }),
    ], words);
    expect(conflict.planned).toEqual([]);
    expect(conflict.counts.ambiguousSkipped).toBe(2);

    const decided = planWordUpdates([
      seedWord({ hanzi: "面", hanviet: "diện", pinyin: "miàn", traditional: "面", hsk: 2 }),
      seedWord({ hanzi: "面", hanviet: "miến", pinyin: "miàn", traditional: "麵" }),
    ], words);
    expect(decided.planned[0]?.hanviet).toBe("diện");
  });

  it("counts unmatched, pinyin mismatch, protected and already-same rows", () => {
    const words = [
      dbWord({ id: "a", simplified: "学习", traditional: "學習", hanviet: "học tập" }),
      dbWord({ id: "b", simplified: "银行", traditional: "銀行", pinyinMarks: "yín háng", pinyinNumbered: "yin2 hang2" }),
      dbWord({ id: "c", simplified: "行", pinyinMarks: "xíng", pinyinNumbered: "xing2" }),
      dbWord({ id: "d", simplified: "行", traditional: "行", pinyinMarks: "háng", pinyinNumbered: "hang2" }),
    ];
    const plan = planWordUpdates([
      seedWord({ hanzi: "学习", hanviet: "học tập" }),
      seedWord({ hanzi: "银行", hanviet: "ngân hàng", pinyin: "yín háng" }),
      seedWord({ hanzi: "不存在", hanviet: "bất tồn tại", pinyin: "bù cún zài" }),
      seedWord({ hanzi: "行", hanviet: "hành", pinyin: "zǒu" }),
    ], words, new Set(["b"]));
    expect(plan.counts).toMatchObject({
      input: 4, matchedInputs: 1, unmatched: 1, pinyinMismatch: 1,
      protectedSkipped: 1, alreadySame: 1, toUpdate: 0,
    });
  });
});

describe("isLocalDatabaseUrl", () => {
  it("accepts loopback only", () => {
    expect(isLocalDatabaseUrl("postgresql://u:p@localhost:5432/db")).toBe(true);
    expect(isLocalDatabaseUrl("postgresql://u:p@127.0.0.1:5432/db")).toBe(true);
    expect(isLocalDatabaseUrl("postgresql://u:p@[::1]:5432/db")).toBe(true);
    expect(isLocalDatabaseUrl("postgresql://u:p@db.example.com/db")).toBe(false);
    expect(isLocalDatabaseUrl("not a url")).toBe(false);
  });
});
