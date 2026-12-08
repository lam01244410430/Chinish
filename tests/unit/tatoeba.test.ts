import { describe, expect, it } from "vitest";
import { buildTatoebaExamples, normalizeTatoebaPinyin, parseTatoebaSubset, sortTatoebaExamples, tatoebaPinyinMarks, type TatoebaSentence } from "@/lib/tatoeba";
import { normalizeTatoebaHansColumn } from "../../scripts/tatoeba-hans";

const sentence = (cmnId: string, overrides: Partial<TatoebaSentence> = {}): TatoebaSentence => ({
  cmnId,
  cmnText: "学习",
  cmnAuthor: "author",
  hans: "学习",
  latn: "xue2 xi2",
  vieId: `vie-${cmnId}`,
  vieText: "học tập",
  vieAuthor: "translator",
  viaEngId: "",
  engId: "",
  engText: "",
  engAuthor: "",
  ...overrides,
});

describe("Tatoeba import", () => {
  it("parses quoted tabs, quotes and newlines in the checked-in subset format", () => {
    const values = ["1", '甲\t"乙"\n丙', "author", "甲", "jia3 yi3", "2", "dịch", "translator", "", "", "", ""];
    const encode = (value: string) => /[\t"\r\n]/.test(value) ? `"${value.replace(/"/g, "\"\"")}"` : value;
    expect(parseTatoebaSubset(`${values.map(encode).join("\t")}\n`)[0]).toMatchObject({
      cmnId: "1",
      cmnText: '甲\t"乙"\n丙',
      cmnAuthor: "author",
      vieText: "dịch",
    });
  });

  it("normalizes only the Hans column while preserving quoted fields", () => {
    const values = ["42", '甲\t"乙"\n丙', "author", "臺灣，奬菸麼於時乾", "tai2 wan1", "2", "dịch", "translator", "", "", "", ""];
    const encode = (value: string) => /[\t"\r\n]/.test(value) ? `"${value.replace(/"/g, "\"\"")}"` : value;
    const original = `${values.map(encode).join("\t")}\n`;
    const before = parseTatoebaSubset(original)[0]!;
    const normalized = normalizeTatoebaHansColumn(original);
    const after = parseTatoebaSubset(normalized)[0]!;

    expect(after.hans).toBe("台湾，奖烟么于时干");
    expect({ ...after, hans: before.hans }).toEqual(before);
    expect(normalized).toBe(`${[...values.slice(0, 3), "台湾，奖烟么于时干", ...values.slice(4)].map(encode).join("\t")}\n`);
  });

  it("normalizes umlaut spellings and converts numbered syllables to tone marks", () => {
    expect(normalizeTatoebaPinyin("nü3 nu:3 Ü4 U:2")).toBe("nv3 nv3 V4 V2");
    expect(tatoebaPinyinMarks("Xue2 xi2, Nü3!")).toBe("Xué xí, Nǚ!");
    expect(tatoebaPinyinMarks("lv3xing2")).toBe("lǚxíng");
    expect(tatoebaPinyinMarks("nu:3er2")).toBe("nǚér");
  });

  it("preserves English translator source references for direct and via-English sentences", () => {
    const [direct] = buildTatoebaExamples([
      { id: "word", simplified: "学", pinyinNumbered: "xue2", hskLevel: 1 },
    ], [sentence("76", {
      cmnText: "学",
      hans: "学",
      latn: "xue2",
      vieId: "5678",
      engId: "123",
      engText: "study",
      engAuthor: "EnglishAuthor",
    })]).rows;
    expect(direct?.translationEn).toBe("study");
    expect(direct?.sourceRef).toContain("eng#123 EnglishAuthor");

    const [viaEnglish] = buildTatoebaExamples([
      { id: "word", simplified: "学", pinyinNumbered: "xue2", hskLevel: 1 },
    ], [sentence("77", {
      cmnText: "学",
      hans: "学",
      latn: "xue2",
      vieId: "5679",
      viaEngId: "456",
      engId: "456",
      engAuthor: "EnglishAuthor",
    })]).rows;
    expect(viaEnglish?.sourceRef.match(/eng#456/g)).toHaveLength(1);
  });

  it("sorts ambiguous candidates by id and prefers HSK-levelled words", () => {
    const result = buildTatoebaExamples([
      { id: "a", simplified: "学习", pinyinNumbered: "xue2 xi2", hskLevel: null },
      { id: "z", simplified: "学习", pinyinNumbered: "xue2 xi2", hskLevel: 1 },
    ], [sentence("19")]);
    expect(result.rows.map(({ wordId }) => wordId)).toEqual(["z"]);
    expect(result.rows[0]?.pinyin).toBe("xué xí");
  });

  it("matches readings at their Han positions when the sentence is aligned", () => {
    const result = buildTatoebaExamples([
      { id: "shi", simplified: "似", pinyinNumbered: "shi4", hskLevel: null },
      { id: "si-hu", simplified: "似乎", pinyinNumbered: "si4 hu1", hskLevel: null },
    ], [sentence("71", {
      cmnText: "喬治似乎是個好男孩",
      hans: "喬治似乎是個好男孩",
      latn: "Qiao2 zhi4 si4hu1 shi4 ge5 hao3 nan2 hai2",
    })]);
    expect(result.rows.map(({ wordId }) => wordId)).toEqual(["si-hu"]);
    expect(result.alignedSentences).toBe(1);
    expect(result.fallbackSentences).toBe(0);
  });

  it("matches whole pinyin segments without attaching 学 or 习 inside 学习", () => {
    const result = buildTatoebaExamples([
      { id: "xue", simplified: "学", pinyinNumbered: "xue2", hskLevel: 1 },
      { id: "xi", simplified: "习", pinyinNumbered: "xi2", hskLevel: 1 },
      { id: "xue-xi", simplified: "学习", pinyinNumbered: "xue2 xi2", hskLevel: 1 },
    ], [sentence("76", {
      cmnText: "我不喜欢学习。",
      hans: "我不喜欢学习。",
      latn: "Wo3 bu4 xi3huan5 xue2xi2.",
    })]);
    expect(result.rows.map(({ wordId }) => wordId)).toEqual(["xue-xi"]);
  });

  it("does not match 开盒 inside the larger Da3kai1 segment", () => {
    const result = buildTatoebaExamples([
      { id: "kai-he", simplified: "开盒", pinyinNumbered: "kai1 he2", hskLevel: null },
    ], [sentence("77", {
      cmnText: "打开盒子",
      hans: "打开盒子",
      latn: "Da3kai1 he2zi5",
    })]);
    expect(result.rows).toEqual([]);
  });

  it("selects the aligned pronunciation of 长 and retains run matching for misaligned text", () => {
    const result = buildTatoebaExamples([
      { id: "chang", simplified: "长", pinyinNumbered: "chang2", hskLevel: 1 },
      { id: "zhang", simplified: "长", pinyinNumbered: "zhang3", hskLevel: 3 },
    ], [
      sentence("72", { cmnText: "长", hans: "长", latn: "Chang2" }),
      sentence("73", { cmnText: "长", hans: "长", latn: "Zhang3" }),
      sentence("74", { cmnText: "我长和", hans: "我长和", latn: "Wo3 Taro Chang2" }),
    ]);
    expect(result.rows.map(({ id }) => id)).toEqual([
      "tatoeba-72-chang",
      "tatoeba-74-chang",
      "tatoeba-73-zhang",
    ]);
    expect(result.alignedSentences).toBe(2);
    expect(result.fallbackSentences).toBe(1);
  });

  it("keeps marked Wǒmen together in fallback matching", () => {
    const result = buildTatoebaExamples([
      { id: "men", simplified: "们", pinyinNumbered: "men5", hskLevel: 1 },
      { id: "wo-men", simplified: "我们", pinyinNumbered: "wo3men5", hskLevel: 1 },
    ], [sentence("83", { cmnText: "我们", hans: "我们", latn: "Wǒmen" })]);
    expect(result.rows.map(({ wordId }) => wordId)).toEqual(["wo-men"]);
    expect(result.alignedSentences).toBe(0);
    expect(result.fallbackSentences).toBe(1);
  });

  it("deduplicates sentence text that differs only by punctuation, symbols, or whitespace", () => {
    const result = buildTatoebaExamples([
      { id: "word", simplified: "你好", pinyinNumbered: "ni3 hao3", hskLevel: 1 },
    ], [
      sentence("2", { cmnText: "你好！", hans: "你好", latn: "ni3 hao3" }),
      sentence("1", { cmnText: "你 好。", hans: "你好", latn: "ni3 hao3" }),
    ]);

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.id).toBe("tatoeba-1-word");
    expect(result.rows[0]?.textZh).toBe("你好");
    expect(result.attachmentsBeforeCap).toBe(1);
  });

  it("prefers direct translations and then the lowest sentence ID for duplicate text", () => {
    const result = buildTatoebaExamples([
      { id: "word", simplified: "你好", pinyinNumbered: "ni3 hao3", hskLevel: 1 },
    ], [
      sentence("1", { cmnText: "你好？", hans: "你好", latn: "ni3 hao3", viaEngId: "101", engId: "101" }),
      sentence("20", { cmnText: "你好！", hans: "你好", latn: "ni3 hao3" }),
      sentence("10", { cmnText: "你好。", hans: "你好", latn: "ni3 hao3" }),
    ]);

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ id: "tatoeba-10-word", source: "tatoeba" });
  });

  it("uses the simplified Hans transcription for traditional source text", () => {
    const result = buildTatoebaExamples([
      { id: "word", simplified: "你好", pinyinNumbered: "ni3 hao3", hskLevel: 1 },
    ], [
      sentence("1", { cmnText: "你好嗎？", hans: "你好吗？", latn: "ni3 hao3 ma5" }),
    ]);

    expect(result.rows.map(({ textZh }) => textZh)).toEqual(["你好吗？"]);
  });

  it("merges simplified and traditional twins and keeps the simplified original", () => {
    const result = buildTatoebaExamples([
      { id: "word", simplified: "你好", pinyinNumbered: "ni3 hao3", hskLevel: 1 },
    ], [
      sentence("1", { cmnText: "你好嗎？", hans: "你好吗？", latn: "ni3 hao3 ma5" }),
      sentence("2", { cmnText: "你好吗？", hans: "你好吗？", latn: "ni3 hao3 ma5" }),
    ]);

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ id: "tatoeba-2-word", textZh: "你好吗？" });
  });

  it("orders same-source sentences by Hans length before original script or sentence ID", () => {
    const result = buildTatoebaExamples([
      { id: "word", simplified: "你好", pinyinNumbered: "ni3 hao3", hskLevel: 1 },
    ], [
      sentence("20", { cmnText: "你好嗎", hans: "你好吗", latn: "ni3 hao3 ma5" }),
      sentence("1", { cmnText: "你好吗呀", hans: "你好吗呀", latn: "ni3 hao3 ma5 ya5" }),
    ]);

    expect(result.rows.map(({ id }) => id)).toEqual(["tatoeba-20-word", "tatoeba-1-word"]);
  });

  it("applies the per-word cap after punctuation duplicates are removed", () => {
    const duplicates = Array.from({ length: 11 }, (_, index) => sentence(String(index + 1), {
      cmnText: "学习甲",
      hans: "学习甲",
      latn: "xue2 xi2 jia3",
    }));
    const distinct = Array.from({ length: 10 }, (_, index) => {
      const text = `学习${String.fromCodePoint(0x4e00 + index)}`;
      return sentence(String(index + 12), { cmnText: text, hans: text, latn: "xue2 xi2 jia3" });
    });
    const result = buildTatoebaExamples([
      { id: "word", simplified: "学", pinyinNumbered: "xue2", hskLevel: 1 },
    ], [...duplicates, ...distinct]);
    const normalized = result.rows.map(({ textZh }) => textZh.replace(/[\p{P}\p{S}\s]/gu, ""));

    expect(result.attachmentsBeforeCap).toBe(11);
    expect(result.attachmentsAfterCap).toBe(10);
    expect(normalized).toHaveLength(10);
    expect(new Set(normalized).size).toBe(10);
  });

  it("does not match 早上 inside the marked Zǎoshanghǎo segment", () => {
    const result = buildTatoebaExamples([
      { id: "zao-shang", simplified: "早上", pinyinNumbered: "zao3shang5", hskLevel: 1 },
      { id: "zao-shang-hao", simplified: "早上好", pinyinNumbered: "zǎoshanghǎo", hskLevel: 1 },
    ], [sentence("84", { cmnText: "早上好！", hans: "早上好", latn: "Zǎoshanghǎo" })]);
    expect(result.rows.map(({ wordId }) => wordId)).toEqual(["zao-shang-hao"]);
  });

  it("drops contained matches from fallback sentences", () => {
    const result = buildTatoebaExamples([
      { id: "you", simplified: "有", pinyinNumbered: "you3", hskLevel: 1 },
      { id: "you-friend", simplified: "友", pinyinNumbered: "you3", hskLevel: 1 },
      { id: "peng-you", simplified: "朋友", pinyinNumbered: "peng2you5", hskLevel: 1 },
      { id: "nan-peng-you", simplified: "男朋友", pinyinNumbered: "nan2peng2you5", hskLevel: 1 },
    ], [
      sentence("85", { cmnText: "你有男朋友吗？", hans: "你有男朋友吗？", latn: "Nǐ yǒu nánpéngyou ma?" }),
      sentence("86", { cmnText: "你有男朋友吗？", hans: "你有男朋友吗？", latn: "Nǐ yǒu nán péngyou ma?" }),
    ]);
    expect(result.rows.map(({ wordId }) => wordId)).toEqual([
      "nan-peng-you",
      "you",
    ]);
    expect(result.fallbackSentences).toBe(2);
  });

  it("matches tone-marked dictionary readings against aligned numbered syllables", () => {
    const result = buildTatoebaExamples([
      { id: "bu-tai", simplified: "不太", pinyinNumbered: "bù tài", hskLevel: 2 },
    ], [
      sentence("75", {
        cmnText: "我不太饿",
        hans: "我不太饿",
        latn: "Wo3 bu4 tai4 e4",
      }),
      sentence("76", {
        cmnText: "我不太想饿",
        hans: "我不太想饿",
        latn: "Wo3 bu4tai4 xiang3 e4",
      }),
    ]);
    expect(result.rows.map(({ wordId }) => wordId)).toEqual(["bu-tai", "bu-tai"]);
  });

  it("matches joined marked readings by letters and non-neutral tones", () => {
    const result = buildTatoebaExamples([
      { id: "fei-wang", simplified: "飞往", pinyinNumbered: "fēiwǎng", hskLevel: 2 },
    ], [
      sentence("78", { cmnText: "飞往", hans: "飞往", latn: "fei1wang3" }),
      sentence("79", { cmnText: "他飞往", hans: "他飞往", latn: "Ta1 fei1 wang3" }),
      sentence("80", { cmnText: "飞往", hans: "飞往", latn: "fei1wang2" }),
      sentence("81", { cmnText: "飛往", hans: "飞往", latn: "Fei1 Wang3 Taro1" }),
    ]);
    expect(result.rows.map(({ id }) => id)).toEqual([
      "tatoeba-78-fei-wang",
      "tatoeba-79-fei-wang",
    ]);
    expect(result.alignedSentences).toBe(3);
    expect(result.fallbackSentences).toBe(1);
  });

  it("ignores neutral tones when matching marked dictionary readings", () => {
    const result = buildTatoebaExamples([
      { id: "dong-xi", simplified: "东西", pinyinNumbered: "dōngxi", hskLevel: 1 },
    ], [sentence("82", { cmnText: "东西", hans: "东西", latn: "dong1xi5" })]);
    expect(result.rows.map(({ wordId }) => wordId)).toEqual(["dong-xi"]);
  });

  it("falls back to lowercase readings and retains the specified direct-first cap order", () => {
    const result = buildTatoebaExamples([
      { id: "word", simplified: "学", pinyinNumbered: "xue2", hskLevel: 1 },
    ], [
      sentence("20", { hans: "学甲", cmnText: "学甲", latn: "Xue2" }),
      sentence("3", { hans: "学乙", cmnText: "学乙", latn: "Xue2" }),
      sentence("10", { hans: "学丙", cmnText: "学丙", latn: "Xue2" }),
      ...Array.from({ length: 9 }, (_, index) => {
        const text = `学${String.fromCodePoint(0x4e00 + index)}`;
        return sentence(String(index + 30), {
          hans: text,
          cmnText: text,
          latn: "Xue2",
          viaEngId: String(index + 1),
          engId: String(index + 1),
          engText: "study",
        });
      }),
    ]);
    expect(result.attachmentsBeforeCap).toBe(12);
    expect(result.attachmentsAfterCap).toBe(10);
    expect(result.rows.slice(0, 3).map(({ id }) => id)).toEqual([
      "tatoeba-3-word",
      "tatoeba-10-word",
      "tatoeba-20-word",
    ]);
    expect(result.rows.slice(3).every(({ source }) => source === "tatoeba-via-en")).toBe(true);
  });

  it("sorts persisted examples by source, Unicode length and numeric sentence id", () => {
    const examples = [
      { id: "via", textZh: "短", source: "tatoeba-via-en", sourceRef: "cmn#1" },
      { id: "direct-long", textZh: "较长", source: "tatoeba", sourceRef: "cmn#2" },
      { id: "direct-later", textZh: "短", source: "tatoeba", sourceRef: "cmn#20" },
      { id: "direct-first", textZh: "短", source: "tatoeba", sourceRef: "cmn#3" },
      { id: "legacy", textZh: "短", source: "other", sourceRef: null },
    ];
    expect(sortTatoebaExamples(examples).map(({ id }) => id)).toEqual([
      "direct-first",
      "direct-later",
      "direct-long",
      "via",
      "legacy",
    ]);
  });
});
