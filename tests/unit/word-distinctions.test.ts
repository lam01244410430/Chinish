import { describe, expect, it } from "vitest";
import {
  canonicalDistinction,
  orientDistinction,
  planDistinctionImport,
  type DictionaryWordRefRow,
} from "../../src/lib/word-distinctions";

const words: DictionaryWordRefRow[] = [
  { id: "w-jue", simplified: "觉得", traditional: "覺得", pinyinNumbered: "jue2 de5" },
  { id: "w-ren", simplified: "认为", traditional: "認為", pinyinNumbered: "ren4 wei2" },
  { id: "w-xing", simplified: "行", traditional: "行", pinyinNumbered: "xing2" },
  { id: "w-hang", simplified: "行", traditional: "行", pinyinNumbered: "hang2" },
  { id: "w-ke", simplified: "可以", traditional: "可以", pinyinNumbered: "ke3 yi3" },
];

describe("word distinction pair handling", () => {
  it("stores the pair canonically and swaps the notes with it", () => {
    const row = canonicalDistinction({
      wordAId: "w-ren", wordBId: "w-jue", same: "giống",
      aNote: "note của 认为", bNote: "note của 觉得", source: "test", ordinal: 3,
    });
    expect(row).toMatchObject({
      wordAId: "w-jue", wordBId: "w-ren",
      aNote: "note của 觉得", bNote: "note của 认为",
    });
  });

  it("orients a stored row so the viewed word and its note come first", () => {
    const row = {
      id: "d1", wordAId: "w-jue", wordBId: "w-ren", same: "giống",
      aNote: "note của 觉得", bNote: "note của 认为", source: "test", ordinal: 0,
    };
    expect(orientDistinction(row, "w-jue")).toMatchObject({
      otherId: "w-ren", currentNote: "note của 觉得", otherNote: "note của 认为",
    });
    expect(orientDistinction(row, "w-ren")).toMatchObject({
      otherId: "w-jue", currentNote: "note của 认为", otherNote: "note của 觉得",
    });
  });
});

describe("word distinction import plan", () => {
  it("resolves hanzi, canonicalises direction and classifies against stored rows", () => {
    const entry = {
      wordA: "认为", wordB: "觉得", same: "giống",
      aNote: "note của 认为", bNote: "note của 觉得", ordinal: 5,
    };
    const first = planDistinctionImport([entry], words, [], "external");
    expect(first.counts).toMatchObject({ input: 1, planned: 1, create: 1, skipped: 0 });
    expect(first.planned[0]).toMatchObject({
      wordAId: "w-jue", wordBId: "w-ren", aNote: "note của 觉得",
      bNote: "note của 认为", source: "external", ordinal: 5, state: "create",
    });

    const stored = first.planned.map(({ state: _state, ...row }) => row);
    const again = planDistinctionImport([entry], words, stored, "external");
    expect(again.counts).toMatchObject({ alreadySame: 1, create: 0, update: 0 });

    const changed = planDistinctionImport(
      [{ ...entry, same: "giống khác" }], words, stored, "external",
    );
    expect(changed.counts).toMatchObject({ update: 1 });
  });

  it("skips ambiguous, unmatched, duplicate, empty and self pairs without guessing", () => {
    const plan = planDistinctionImport([
      { wordA: "行", wordB: "可以", same: "giống" },
      { wordA: "不存在词", wordB: "可以", same: "giống" },
      { wordA: "觉得", wordB: "认为", same: "giống" },
      { wordA: "认为", wordB: "觉得", same: "trùng cặp" },
      { wordA: "觉得", wordB: "可以", same: "  ", aNote: null, bNote: null },
      { wordA: "觉得", wordB: "觉得", same: "giống" },
    ], words, [], "external");
    expect(plan.counts).toMatchObject({
      input: 6, planned: 1, skipped: 5,
      ambiguous: 1, unmatched: 1, duplicate: 1, empty: 1, selfPair: 1,
    });
    expect(plan.skipped.map((row) => row.index)).toEqual([0, 1, 3, 4, 5]);
  });

  it("pins an ambiguous spelling with numbered pinyin or id", () => {
    const plan = planDistinctionImport([
      { wordA: { simplified: "行", pinyinNumbered: "hang2" }, wordB: { id: "w-ke" }, aNote: "hàng" },
    ], words, [], "external");
    expect(plan.counts).toMatchObject({ planned: 1, skipped: 0 });
    expect(plan.planned[0]).toMatchObject({ wordAId: "w-hang", wordBId: "w-ke", aNote: "hàng" });
  });

  it("defaults ordinal to file order and trims empty text to null", () => {
    const plan = planDistinctionImport([
      { wordA: "觉得", wordB: "认为", same: " giống ", aNote: " " },
    ], words, [], "external");
    expect(plan.planned[0]).toMatchObject({ ordinal: 0, same: "giống", aNote: null });
  });
});

describe("ambiguous spelling tie-break", () => {
  it("prefers the HSK candidate, then traditional == simplified", () => {
    const rows: DictionaryWordRefRow[] = [
      { id: "w-xing", simplified: "行", traditional: "行", pinyinNumbered: "xing2", hskLevel: 2 },
      { id: "w-hang", simplified: "行", traditional: "行", pinyinNumbered: "hang2", hskLevel: null },
      { id: "w-ke", simplified: "可以", traditional: "可以", pinyinNumbered: "ke3 yi3", hskLevel: 1 },
    ];
    const plan = planDistinctionImport(
      [{ wordA: "行", wordB: "可以", same: "giống", aNote: "a", bNote: "b" }],
      rows, [], "test",
    );
    expect(plan.counts).toMatchObject({ planned: 1, ambiguous: 0 });
    expect([plan.planned[0]!.wordAId, plan.planned[0]!.wordBId]).toContain("w-xing");
  });
});
