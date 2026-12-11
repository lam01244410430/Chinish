import { describe, expect, it } from "vitest";
import { deriveDictionaryStreak, getDictionaryStreak, readStreakDays, recordDictionaryLookup } from "@/lib/dictionary-history";
import { toneOf } from "@/lib/pinyin";
import { assignExamplesToMeanings, buildSentenceView, dictionaryGloss, dictionaryMeaningLanguage, filterLegacyMeanings, highlightWordInExample, MAX_EXAMPLES_PER_MEANING, normalizeDictionaryQuery, normalizeDisplayPinyin, parseClassifierAnnotation, segmentKnownWords, searchGroup, wordCharacters } from "@/lib/dictionary";
import type { WordSummary } from "@/server/types";

const word = (id: string, simplified: string, pinyin: string, meaningVi: string | null = null, meaningEn: string | null = null): WordSummary => ({ id, simplified, traditional: simplified, pinyin, hanViet: null, meaningEn, meaningVi, hskLevel: null });

describe("dictionary presentation", () => {
  it("assigns examples to the first meaning using normalized Unicode word boundaries", () => {
    const study = { id: "study", translationVi: "Học sinh đang đọc.", translationEn: null };
    const table = { id: "table", translationVi: "Sách nằm trên bàn.", translationEn: null };
    const result = assignExamplesToMeanings([study, table], ["học (ở trường), tập", "an"], "vi");
    expect(result.byMeaning).toEqual([[study], []]);
    expect(result.general).toEqual([table]);
  });
  it("matches NFC-equivalent meanings and selects the requested translation language", () => {
    const example = { id: "cafe", translationVi: "café ngon", translationEn: "nice coffee" };
    expect(assignExamplesToMeanings([example], ["cafe\u0301"], "vi").byMeaning).toEqual([[example]]);
    expect(assignExamplesToMeanings([example], ["coffee"], "en").byMeaning).toEqual([[example]]);
    expect(assignExamplesToMeanings([example], ["coffee"], null)).toEqual({ byMeaning: [[]], general: [example] });
  });
  it("ignores gloss parts shorter than two Unicode code points", () => {
    const example = { id: "short", translationVi: "a", translationEn: null };
    expect(assignExamplesToMeanings([example], ["a"], "vi")).toEqual({ byMeaning: [[]], general: [example] });
  });
  it("caps each meaning at the configured limit and sends overflow to the general pool", () => {
    const examples = Array.from({ length: MAX_EXAMPLES_PER_MEANING + 1 }, (_, index) => ({
      id: `study-${index}`,
      translationVi: "học tập mỗi ngày",
      translationEn: "study every day",
    }));
    const result = assignExamplesToMeanings(examples, ["học; tập", "tập"], "vi");
    expect(result.byMeaning).toEqual([examples.slice(0, MAX_EXAMPLES_PER_MEANING), []]);
    expect(result.general).toEqual(examples.slice(MAX_EXAMPLES_PER_MEANING));
  });
  it("maps UI locales to the available dictionary meaning languages", () => {
    expect(["vi", "en", "zh", "fr"].map(dictionaryMeaningLanguage)).toEqual(["vi", "en", "en", null]);
  });
  it("never falls back to a different meaning language", () => {
    expect(dictionaryGloss("vi", "English gloss", "Nghĩa Việt")).toBe("Nghĩa Việt");
    expect(dictionaryGloss("vi", "English gloss", null)).toBeNull();
    expect(dictionaryGloss("en", "English gloss", "Nghĩa Việt")).toBe("English gloss");
    expect(dictionaryGloss("en", null, "Nghĩa Việt")).toBeNull();
    // Chinese UI is a Chinese–English dictionary (Lam 2026-12-11 18:30): zh reads the English gloss.
    expect(dictionaryGloss("zh", "English gloss", "Nghĩa Việt")).toBe("English gloss");
    expect(dictionaryGloss("fr", "English gloss", "Nghĩa Việt")).toBeNull();
  });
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
  it("normalizes queries: trims, NFC, caps at 100 units without splitting a surrogate pair", () => {
    expect(normalizeDictionaryQuery("  你好 ")).toBe("你好");
    expect(normalizeDictionaryQuery("é")).toBe("é");
    const long = "学".repeat(60) + "𠀀" + "学".repeat(60);
    const capped = normalizeDictionaryQuery(long);
    expect([...capped].length).toBeLessThanOrEqual(100);
    expect(capped).not.toMatch(/\uD800$/);
    expect(capped.length).toBeLessThanOrEqual(100);
  });
  it("builds a word-by-word gloss only from stored meanings", () => {
    const hello = word("a", "你好", "nǐ hǎo", "xin chào", "hello");
    const study = word("b", "学习", "xué xí", "học tập", "to study");
    const view = buildSentenceView("你好，学习", [
      { text: "你好", word: hello }, { text: "，" }, { text: "学习", word: study },
    ], "vi");
    expect(view.gloss).toBe("xin chào · học tập");
    expect(view.pinyinLine).toBe("nǐ hǎo xué xí");
    expect(view.partial).toBe(false);
    expect(view.hasKnownWords).toBe(true);
  });
  it("keeps all sentence tokens untranslated when no dictionary meaning language is available", () => {
    const view = buildSentenceView("你好，学习", [
      { text: "你好", word: word("a", "你好", "nǐ hǎo", "xin chào", "hello") },
      { text: "，" },
      { text: "学习", word: word("b", "学习", "xué xí", "học tập", "to study") },
    ], null);
    expect(view.gloss).toBeNull();
    expect(view.glossSegments).toEqual([
      { text: "你好", translated: false },
      { text: "学习", translated: false },
    ]);
    expect(view.pinyinLine).toBe("nǐ hǎo xué xí");
    expect(view.hasKnownReadings).toBe(true);
  });
  it("marks unknown Han and missing target glosses as untranslated", () => {
    const noVi = word("a", "你好", "nǐ hǎo", null, "hello");
    const view = buildSentenceView("你好未知", [
      { text: "你好", word: noVi }, { text: "未知" },
    ], "vi");
    expect(view.gloss).toBeNull();
    expect(view.partial).toBe(true);
    expect(view.glossSegments).toEqual([
      { text: "你好", translated: false },
      { text: "未知", translated: false },
    ]);
    expect(view.pinyinIncomplete).toBe(true);
    const partial = buildSentenceView("你好学习", [
      { text: "你好", word: noVi },
      { text: "学习", word: word("b", "学习", "xué xí", "học tập", "to study") },
    ], "vi");
    expect(partial.gloss).toBe("học tập");
    expect(partial.partial).toBe(true);
    expect(partial.glossSegments).toEqual([
      { text: "你好", translated: false },
      { text: "học tập", translated: true },
    ]);
  });
  it("keeps digits and Latin text as untranslated spans, drops only separators", () => {
    const you = word("a", "有", "yǒu", "có", "to have");
    const book = word("b", "书", "shū", "sách", "book");
    const view = buildSentenceView("我有3本书", [
      { text: "我" }, { text: "有", word: you }, { text: "3" }, { text: "本" }, { text: "书", word: book },
    ], "vi");
    expect(view.partial).toBe(true);
    expect(view.glossSegments).toEqual([
      { text: "我", translated: false },
      { text: "có", translated: true },
      { text: "3", translated: false },
      { text: "本", translated: false },
      { text: "sách", translated: true },
    ]);
    // Digits/Latin do not mark the pinyin line incomplete; unknown Han does.
    expect(view.pinyinIncomplete).toBe(true);
    const digitsOnly = buildSentenceView("3 books", [{ text: "3 books" }], "vi");
    expect(digitsOnly.glossSegments).toEqual([{ text: "3 books", translated: false }]);
    expect(digitsOnly.partial).toBe(true);
    expect(digitsOnly.pinyinIncomplete).toBe(false);
    const punct = buildSentenceView("你好，学习", [
      { text: "你好", word: word("c", "你好", "nǐ hǎo", "xin chào", "hello") }, { text: "，" }, { text: "学习", word: word("d", "学习", "xué xí", "học tập", "to study") },
    ], "vi");
    expect(punct.glossSegments).toEqual([
      { text: "xin chào", translated: true },
      { text: "học tập", translated: true },
    ]);
    expect(punct.partial).toBe(false);
  });
  it("hides legacy meanings only where the exact text is already a curated sense, per language", () => {
    const senses = [
      { meaningVi: "sự kiểm tra", meaningEn: "test" },
      { meaningVi: null, meaningEn: "to test" },
    ];
    expect(filterLegacyMeanings(senses, ["sự kiểm tra", "bài kiểm tra"], ["test", "bài thi"])).toEqual({
      vi: ["bài kiểm tra"],
      en: ["bài thi"],
    });
    // A VI-only curated sense must not hide the same text in EN, and vice versa.
    expect(filterLegacyMeanings([{ meaningVi: "kiểm tra", meaningEn: null }], ["kiểm tra"], ["kiểm tra"])).toEqual({
      vi: [],
      en: ["kiểm tra"],
    });
    expect(filterLegacyMeanings([], ["a"], ["b"])).toEqual({ vi: ["a"], en: ["b"] });
  });
  it("highlights literal occurrences of either spelling, longer first", () => {
    expect(highlightWordInExample("我在学习中文", "学习", "學習")).toEqual([
      { text: "我在", highlighted: false },
      { text: "学习", highlighted: true },
      { text: "中文", highlighted: false },
    ]);
    expect(highlightWordInExample("我在學習中文", "学习", "學習")).toEqual([
      { text: "我在", highlighted: false },
      { text: "學習", highlighted: true },
      { text: "中文", highlighted: false },
    ]);
    expect(highlightWordInExample("学习学习", "学习", "學習")).toEqual([
      { text: "学习", highlighted: true },
      { text: "学习", highlighted: true },
    ]);
    // Longer spelling wins when one is a prefix of the other.
    expect(highlightWordInExample("xABCy", "AB", "ABC")).toEqual([
      { text: "x", highlighted: false },
      { text: "ABC", highlighted: true },
      { text: "y", highlighted: false },
    ]);
    expect(highlightWordInExample("你好", "学习", "學習")).toEqual([{ text: "你好", highlighted: false }]);
    expect(highlightWordInExample("", "学习", "學習")).toEqual([]);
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

describe("source-backed dictionary projections", () => {
  it("extracts only complete classifier entries and keeps ordinary usage text", () => {
    const classifier = "LT:個|个[ge4]";
    const mixed = "lượng từ: 件[jian4], dùng với áo";
    const unknown = "CL:未知";
    expect(parseClassifierAnnotation(classifier)).toEqual([{ traditional: "個", simplified: "个", pinyinNumbered: "ge4" }]);
    expect(parseClassifierAnnotation("lượng từ: 件[Jian4]")).toEqual([{ traditional: "件", simplified: "件", pinyinNumbered: "jian4" }]);
    expect(parseClassifierAnnotation("CL:個|个[ge4],件[jian4]")).toHaveLength(2);
    expect(filterLegacyMeanings([], ["số phận; định mệnh", classifier, mixed], [unknown]))
      .toEqual({ vi: ["số phận; định mệnh", mixed], en: [unknown] });
    expect(dictionaryGloss("vi", null, classifier)).toBeNull();
    expect(normalizeDisplayPinyin(" Zhèn   yā Fǎn gé mìng Yùn dòng ")).toBe("zhèn yā fǎn gé mìng yùn dòng");
  });

  it("derives live UTC streaks and milestones from distinct days", () => {
    const items = ["2026-12-08T00:01:00.000Z", "2026-12-08T21:50:00.000Z", "2026-12-07T08:12:00.000Z", "2026-12-06T09:12:00.000Z"]
      .map((lookedUpAt) => ({ wordId: "1234567890abcdef", hanzi: "学", pinyin: "xué", lookedUpAt }));
    const lit = deriveDictionaryStreak(items, new Date("2026-12-08T22:00:00Z"));
    expect(lit).toMatchObject({ tier: 3, count: 3, previousCount: 2, litToday: true, milestoneJustReached: true, nextMilestone: 7, remainingDays: 4 });
    expect(lit.week.filter((day) => day.lit).map((day) => day.date)).toEqual(["2026-12-07", "2026-12-08"]);
    expect(deriveDictionaryStreak(items, new Date("2026-12-09T01:00:00Z"))).toMatchObject({ count: 3, litToday: false, milestoneJustReached: false });
    expect(deriveDictionaryStreak(items, new Date("2026-12-10T00:00:00Z"))).toMatchObject({ count: 0, hasHistory: true });
    expect(deriveDictionaryStreak([], new Date("2026-12-10T00:00:00Z"))).toMatchObject({ count: 0, hasHistory: false });
  });
});

describe("dictionary streak day keys", () => {
  const consecutiveDayKeys = (count: number, end: string): string[] => {
    const endMs = Date.parse(`${end}T00:00:00Z`);
    return Array.from({ length: count }, (_, index) => new Date(endMs - (count - 1 - index) * 86_400_000).toISOString().slice(0, 10));
  };

  it("keeps only valid calendar days, deduped and sorted", () => {
    expect(readStreakDays(null)).toEqual([]);
    expect(readStreakDays("not json")).toEqual([]);
    expect(readStreakDays("{}")).toEqual([]);
    expect(readStreakDays(JSON.stringify(["2026-12-08", "2026-12-06", "2026-12-08"]))).toEqual(["2026-12-06", "2026-12-08"]);
    expect(readStreakDays(JSON.stringify(["2026-02-30", "2026-13-01", "2026-1-5", "hello", 42, null]))).toEqual([]);
  });

  it("caps the day-key store at 400 days, pruning the oldest", () => {
    const keys = consecutiveDayKeys(401, "2026-12-05");
    const stored = readStreakDays(JSON.stringify(keys));
    expect(stored).toHaveLength(400);
    expect(stored[0]).toBe(keys[1]);
    expect(stored[399]).toBe(keys[400]);
  });

  it("reaches the 30/50/100/300 tiers from day keys alone", () => {
    const now = new Date("2026-12-08T22:00:00Z");
    expect(deriveDictionaryStreak([], now, consecutiveDayKeys(30, "2026-12-08")))
      .toMatchObject({ count: 30, tier: 30, litToday: true, milestoneJustReached: true, nextMilestone: 50, remainingDays: 20 });
    expect(deriveDictionaryStreak([], now, consecutiveDayKeys(50, "2026-12-08")))
      .toMatchObject({ count: 50, tier: 50, nextMilestone: 100, remainingDays: 50 });
    expect(deriveDictionaryStreak([], now, consecutiveDayKeys(100, "2026-12-08")))
      .toMatchObject({ count: 100, tier: 100, nextMilestone: 200, remainingDays: 100 });
    expect(deriveDictionaryStreak([], now, consecutiveDayKeys(300, "2026-12-08")))
      .toMatchObject({ count: 300, tier: 300, nextMilestone: null, remainingDays: 0 });
    expect(deriveDictionaryStreak([], now, consecutiveDayKeys(299, "2026-12-08")))
      .toMatchObject({ count: 299, tier: 200, nextMilestone: 300, remainingDays: 1 });
  });

  it("falls back to history when no usable day keys exist and ignores future days", () => {
    const items = ["2026-12-08T00:01:00.000Z", "2026-12-07T08:12:00.000Z", "2026-12-06T09:12:00.000Z"]
      .map((lookedUpAt) => ({ wordId: "1234567890abcdef", hanzi: "学", pinyin: "xué", lookedUpAt }));
    const now = new Date("2026-12-08T22:00:00Z");
    expect(deriveDictionaryStreak(items, now, [])).toMatchObject({ count: 3, tier: 3 });
    expect(deriveDictionaryStreak(items, now, ["2099-01-01"])).toMatchObject({ count: 3, tier: 3 });
    expect(deriveDictionaryStreak([], now, ["2026-12-08", "2026-12-09"])).toMatchObject({ count: 1, litToday: true, hasHistory: true });
    expect(deriveDictionaryStreak([], new Date("2026-12-09T00:00:01Z"), ["2026-12-08"])).toMatchObject({ count: 1, litToday: false });
  });

  it("records one streak day per lookup day through the recorder", () => {
    recordDictionaryLookup({ id: "1234567890abcdef", simplified: "学", pinyin: "xué" }, "native");
    recordDictionaryLookup({ id: "1234567890abcdef", simplified: "学", pinyin: "xué" }, "native");
    recordDictionaryLookup({ id: "abcdef1234567890", simplified: "习", pinyin: "xí" }, "native");
    expect(getDictionaryStreak()).toMatchObject({ count: 1, litToday: true, hasHistory: true });
  });
});
