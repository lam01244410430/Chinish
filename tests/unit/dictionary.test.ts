import { describe, expect, it } from "vitest";
import { toneOf } from "@/lib/pinyin";
import { segmentKnownWords, searchGroup, wordCharacters } from "@/lib/dictionary";
import type { WordSummary } from "@/server/types";

const word = (id: string, simplified: string, pinyin: string): WordSummary => ({ id, simplified, traditional: simplified, pinyin, meaningEn: null, meaningVi: null, hskLevel: null });

describe("dictionary presentation", () => {
  it("recognizes all five tones including uppercase and umlauts", () => {
    expect(["mā", "má", "mǎ", "mà", "ma"].map(toneOf)).toEqual([1, 2, 3, 4, 5]);
    expect(toneOf("Lǜ")).toBe(4);
    expect(toneOf("Ń")).toBe(2);
  });
  it("keeps the longest known words and preserves unknown text", () => {
    const entries = [word("a", "学", "xué"), word("b", "学习", "xué xí")];
    expect(segmentKnownWords("学习？未知", entries)).toEqual([
      { text: "学习", word: entries[1] }, { text: "？未知" },
    ]);
  });
  it("separates exact, contained, pinyin and meaning matches", () => {
    expect(searchGroup(word("a", "学", "xué"), "学")).toBe("exact");
    expect(searchGroup(word("a", "学习", "xué xí"), "学")).toBe("contains");
    expect(searchGroup(word("a", "学习", "xué xí"), "xuexi")).toBe("pinyin");
    expect(searchGroup(word("a", "学习", "xué xí"), "study")).toBe("meaning");
  });
});

it("uses selected traditional glyphs, matching links and source pronunciations", () => {
  const entries = [
    { ...word("study", "学", "xué"), traditional: "學" },
    { ...word("practice", "习", "xí"), traditional: "習" },
  ];
  const phrase = { ...word("phrase", "学习", "xué xí"), traditional: "學習" };
  expect(wordCharacters(phrase, entries, true)).toEqual([
    { char: "學", entry: entries[0], pinyin: "xué" },
    { char: "習", entry: entries[1], pinyin: "xí" },
  ]);
  expect(wordCharacters(phrase, entries, false).map((c) => c.char)).toEqual(["学", "习"]);
});

it("uses only matching-script entries when word syllables cannot be aligned", () => {
  const phrase = { ...word("phrase", "学习", ""), traditional: "學習" };
  const wrongScript = { ...word("wrong", "學", "unrelated"), traditional: "学" };
  const matching = { ...word("study", "学", "xué"), traditional: "學" };
  expect(wordCharacters(phrase, [wrongScript, matching], true)).toEqual([
    { char: "學", entry: matching, pinyin: "xué" },
    { char: "習", entry: null, pinyin: undefined },
  ]);
});
