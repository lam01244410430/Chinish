import { describe, expect, it } from "vitest";
import { classifySenses, EVIDENCE_RULE_KEYS, hasHanCharacter } from "@/lib/word-type-evidence";

describe("dictionary word-type evidence", () => {
  it.each([
    ["cedict", "a phrase (idiom)", "idiom"],
    ["cedict", "a phrase (proverb)", "proverb"],
    ["cedict", "the sound (onom.)", "onomatopoeia"],
    ["cedict", "onomatopoeia for a bird", "onomatopoeia"],
    ["cedict", "classifier for books", "classifier"],
    ["cedict", "interjection expressing surprise", "interjection"],
    ["cedict", "sentence-final particle indicating a question", "particle"],
    ["cedict", "(preposition) in front of", "preposition"],
    ["cvdict", "một cụm từ (thành ngữ)", "idiom"],
    ["cvdict", "một câu (tục ngữ)", "proverb"],
    ["cvdict", "tiếng kêu (từ tượng thanh)", "onomatopoeia"],
    ["cvdict", "âm thanh (tượng thanh)", "onomatopoeia"],
    ["cvdict", "lượng từ cho sách", "classifier"],
    ["cvdict", "(lượng từ) từ chỉ đơn vị đếm", "classifier"],
    ["cvdict", "lượng từ: đơn vị đo", "classifier"],
    ["cvdict", "(thán từ) biểu thị sự ngạc nhiên", "interjection"],
    ["cvdict", "thán từ biểu thị sự ngạc nhiên", "interjection"],
    ["cvdict", "trợ từ biểu thị câu hỏi", "particle"],
    ["cvdict", "(liên từ) nhưng", "conjunction"],
    ["cvdict", "(giới từ) ở phía trước", "preposition"],
    ["cvdict", "(phó từ) đột nhiên", "adverb"],
    ["cvdict", "cắt (động từ)", "verb"],
  ] as const)("classifies %s sense %s as %s", (source, sense, type) => {
    expect(classifySenses(source, [sense]).types).toContain(type);
  });

  it("does not treat a classifier reference list as evidence", () => {
    expect(classifySenses("cvdict", ["lượng từ: 雙|双[shuang1] cái"]).types).not.toContain("classifier");
  });

  it("excludes global POS-name and CL/LT-reference senses", () => {
    for (const sense of ["conjunction", "liên từ", "连词", "介词", "感叹词", "thán từ (loại từ)", "(grammar label) conjunction", "(idiom)", "(onom.)", "(tượng thanh)"]) {
      expect(classifySenses("cvdict", [sense]).types).toEqual([]);
      expect(classifySenses("cvdict", [sense]).exclusions).toContain("global.pos-name-only");
    }
    expect(classifySenses("cedict", ["classifier for books; CL: 本[ben3]"]).types).toEqual([]);
    expect(classifySenses("cvdict", ["lượng từ cho sách LT: 本[ben3]"]).types).toEqual([]);
  });

  it("does not classify particle physics or broaden case-sensitive rules", () => {
    expect(classifySenses("cedict", ["(particle physics)"]).types).toEqual([]);
    expect(classifySenses("cedict", ["(Idiom) expression", "Classifier for books"]).types).toEqual([]);
    expect(classifySenses("cedict", ["question particle"]).types).toEqual([]);
    expect(classifySenses("cedict", ["question particle used to ask a question"]).types).toContain("particle");
  });

  it("only treats a bare leading particle as a grammatical usage description", () => {
    expect(classifySenses("cedict", ["particle board", "particle accelerator", "particle flow"]).types)
      .not.toContain("particle");
    expect(classifySenses("cedict", ["particle used between an adverb and a verb"]).types)
      .toContain("particle");
    expect(classifySenses("cedict", ["particle introducing a relative clause or passive"]).types)
      .toContain("particle");
    expect(classifySenses("cedict", ["(particle equivalent to 啊 after a vowel…)"]).types)
      .toContain("particle");
  });

  it("ends a CVDICT verb sense exactly with the supplied POS suffix", () => {
    expect(classifySenses("cvdict", ["làm (động từ) thêm"]).types).toEqual([]);
    expect(classifySenses("cvdict", ["làm (động từ)"]).types).toContain("verb");
  });

  it("keeps rule keys explicit for import-log hit counts", () => {
    expect(EVIDENCE_RULE_KEYS).toContain("cedict.particle");
    expect(EVIDENCE_RULE_KEYS).toContain("cvdict.classifier");
    expect(EVIDENCE_RULE_KEYS).toContain("global.cl-lt-reference");
    expect(EVIDENCE_RULE_KEYS).toContain("wiktionary.adverb");
  });

  it("requires a Han character before applying type evidence", () => {
    expect(hasHanCharacter("mua")).toBe(false);
    expect(hasHanCharacter("□")).toBe(false);
    expect(hasHanCharacter("㳘")).toBe(true);
    expect(hasHanCharacter("甬")).toBe(true);
  });
});
