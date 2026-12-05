import { describe, expect, it } from "vitest";
import { toneOf } from "@/lib/pinyin";
import { segmentKnownWords, searchGroup } from "@/lib/dictionary";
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
