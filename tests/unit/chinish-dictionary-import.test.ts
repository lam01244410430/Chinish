import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  entryPosList,
  entrySenses,
  marksToNumbered,
  parseRelationRefs,
  parseSupplementaryClasses,
  pickCandidate,
  planImport,
  readEntries,
  type ChinishEntry,
  type ExistingWord,
} from "../../scripts/import-chinish-dictionary";

const entry = (partial: Partial<ChinishEntry>): ChinishEntry => ({
  hanzi: "糖水",
  pinyin: "táng shuǐ",
  sheet: "Danh từ",
  nghia_vi_checked:
    "nước đường; đồ uống ngọt; món tráng miệng ngọt kiểu Quảng Đông (tong sui)",
  zh_explain: "表示糖水溶液，也指广式甜汤甜品。",
  example_zh: "饭后喝一碗糖水吧。",
  example_pinyin: "Fànhòu hē yì wǎn tángshuǐ ba.",
  example_vi: "Sau bữa ăn uống một bát chè ngọt nhé.",
  ...partial,
});

const word = (partial: Partial<ExistingWord>): ExistingWord => ({
  id: "w1",
  simplified: "糖水",
  traditional: "糖水",
  pinyinNumbered: "tang2 shui3",
  pos: [],
  meaningVi: [],
  glossVi: [],
  searchVi: "",
  ...partial,
});

const emptyDb = {
  words: [] as ExistingWord[],
  senses: [],
  examples: [],
  relations: [],
  maxOrdinalByWord: new Map<string, number>(),
};

it("reads plain and gzip NDJSON independently of the filename", () => {
  const dir = mkdtempSync(join(tmpdir(), "chinish-import-"));
  try {
    const entries = [entry({}), entry({ hanzi: "茶" })];
    const ndjson = entries.map((row) => JSON.stringify(row)).join("\n");
    const plain = join(dir, "plain.ndjson.gz");
    const gzip = join(dir, "compressed.ndjson");
    writeFileSync(plain, ndjson);
    writeFileSync(gzip, gzipSync(ndjson));
    expect(readEntries(plain)).toEqual(entries);
    expect(readEntries(gzip)).toEqual(entries);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("marksToNumbered", () => {
  it("converts tone marks, neutral tone, ü and keeps capitalisation", () => {
    expect(marksToNumbered("táng shuǐ")).toBe("tang2 shui3");
    expect(marksToNumbered("Bó nà sī Lǐ")).toBe("Bo2 na4 si1 Li3");
    expect(marksToNumbered("wǒ men")).toBe("wo3 men5");
    expect(marksToNumbered("lǜ")).toBe("lu:4");
    expect(marksToNumbered("Biàn")).toBe("Bian4");
    expect(marksToNumbered("biàn")).toBe("bian4");
  });

  it("splits joined syllables and passes numbered pinyin through", () => {
    expect(marksToNumbered("bùlì yú")).toBe("bu4 li4 yu2");
    expect(marksToNumbered("chénglǐ")).toBe("cheng2 li3");
    expect(marksToNumbered("bai3ke4")).toBe("bai3 ke4");
    expect(marksToNumbered("bù guǎn , hǎo")).toBe("bu4 guan3 hao3");
  });
});

describe("entrySenses", () => {
  it("uses explicit senses verbatim: 糖水 merged glosses stay one sense", () => {
    expect(
      entrySenses(
        entry({
          senses: [
            "nước đường; đồ uống ngọt; món tráng miệng ngọt kiểu Quảng Đông (tong sui)",
          ],
        }),
      ),
    ).toEqual([
      "nước đường; đồ uống ngọt; món tráng miệng ngọt kiểu Quảng Đông (tong sui)",
    ]);
  });

  it("uses explicit senses verbatim: 讨厌 is two senses", () => {
    expect(
      entrySenses(
        entry({
          hanzi: "讨厌",
          nghia_vi_checked: "ghét, không ưa; đáng ghét, phiền phức",
          senses: ["ghét, không ưa", "đáng ghét, phiền phức"],
        }),
      ),
    ).toEqual(["ghét, không ưa", "đáng ghét, phiền phức"]);
  });

  it("trims explicit senses and drops blanks", () => {
    expect(
      entrySenses(entry({ senses: ["  ghét  ", "", "   ", "phiền phức"] })),
    ).toEqual(["ghét", "phiền phức"]);
  });

  it("falls back to the whole meaning as one sense, never splitting ';'", () => {
    // No senses field (sense data not yet applied to the chunk).
    expect(entrySenses(entry({}))).toEqual([
      "nước đường; đồ uống ngọt; món tráng miệng ngọt kiểu Quảng Đông (tong sui)",
    ]);
    // Empty / all-blank senses fall back the same way.
    expect(entrySenses(entry({ senses: [] }))).toHaveLength(1);
    expect(entrySenses(entry({ senses: ["", "  "] }))).toHaveLength(1);
    expect(
      entrySenses(
        entry({ nghia_vi_checked: "ghét, không ưa; đáng ghét, phiền phức" }),
      ),
    ).toEqual(["ghét, không ưa; đáng ghét, phiền phức"]);
  });
});

describe("classification", () => {
  it("maps sheet, phan_loai_chinh and supplementary classes", () => {
    expect(entryPosList(entry({}))).toEqual(["noun"]);
    expect(
      entryPosList(
        entry({ sheet: "Chưa phân loại", phan_loai_chinh: ["Tên riêng"] }),
      ),
    ).toEqual(["proper noun"]);
    expect(
      entryPosList(entry({ sheet: "Động từ", phan_loai_bo_sung: "Tính từ" })),
    ).toEqual(["verb", "adjective"]);
    expect(parseSupplementaryClasses("Tên riêng (địa danh)")).toEqual([
      "Tên riêng",
    ]);
    expect(parseSupplementaryClasses("phó từ / danh từ (phương ngữ)")).toEqual([
      "Phó từ",
      "Danh từ",
    ]);
    expect(parseSupplementaryClasses("cụm động từ")).toEqual([]);
    expect(
      entryPosList(entry({ sheet: "Chưa phân loại", phan_loai_chinh: [] })),
    ).toEqual([]);
  });
});

describe("parseRelationRefs", () => {
  it("tokenizes and drops parenthetical notes", () => {
    expect(parseRelationRefs("厌恶、反感")).toEqual(["厌恶", "反感"]);
    expect(parseRelationRefs("玩弄 (gần nghĩa)；戏弄")).toEqual([
      "玩弄",
      "戏弄",
    ]);
    expect(parseRelationRefs("")).toEqual([]);
  });
});

describe("planImport", () => {
  it("retains senses from excluded rows when a limit splits a word", () => {
    const entries = [entry({ senses: ["nước đường"] }), entry({ senses: ["chè ngọt"] })];
    const words = [word({})];
    const first = planImport(entries, { ...emptyDb, words }, { createMissing: false });
    const existing = { ...emptyDb, words, senses: first.senses };
    const limited = planImport(entries, existing, { createMissing: false, limit: 1 });
    expect(limited.senses).toHaveLength(1);
    expect(limited.staleSenseIds).toEqual([first.senses[1]!.id]);
    expect(limited.replacedSenseIds).toEqual([]);
  });

  it("replaces only stale curated senses of resolved words without prune", () => {
    const words = [word({}), word({ id: "w2", simplified: "茶", pinyinNumbered: "cha2" })];
    const entries = [entry({ senses: ["nước đường"] })];
    const current = planImport(entries, { ...emptyDb, words }, { createMissing: false }).senses[0]!;
    const senses = [
      current,
      { ...current, id: "old", ordinal: 2, meaningVi: "old gloss" },
      { ...current, id: "other-source", ordinal: 3, source: "cedict" },
      { ...current, id: "other-word", wordId: "w2" },
    ];
    const plan = planImport(entries, { ...emptyDb, words, senses }, { createMissing: false });
    expect(plan.replacedSenseIds).toEqual(["old"]);
    expect(plan.staleSenseIds).toEqual(["old", "other-word"]);
    expect(plan.senses.map(({ action }) => action)).toEqual(["unchanged"]);
  });

  it("creates 糖水 as one noun sense (explicit senses), definition, grammar and example on it", () => {
    const plan = planImport(
      [
        entry({
          grammar: "một bát",
          senses: [
            "nước đường; đồ uống ngọt; món tráng miệng ngọt kiểu Quảng Đông (tong sui)",
          ],
        }),
      ],
      emptyDb,
      { createMissing: true },
    );
    expect(plan.stats.createdWords).toBe(1);
    expect(plan.wordCreates[0]!.pos).toEqual(["noun"]);
    expect(plan.wordCreates[0]!.meaningVi).toEqual([
      "nước đường; đồ uống ngọt; món tráng miệng ngọt kiểu Quảng Đông (tong sui)",
    ]);
    expect(plan.senses).toHaveLength(1);
    expect(plan.senses[0]!.pos).toBe("noun");
    expect(plan.senses[0]!.meaningVi).toContain("đồ uống ngọt");
    expect(plan.senses[0]!.definitionZh).toContain("广式甜汤");
    expect(plan.senses[0]!.grammarPattern).toBe("một bát");
    expect(plan.examples).toHaveLength(1);
    expect(plan.examples[0]!.senseId).toBe(plan.senses[0]!.id);
    expect(plan.examples[0]!.translationVi).toContain("chè ngọt");
  });

  it("plans one whole-meaning sense when the chunk has no senses yet", () => {
    const plan = planImport([entry({})], emptyDb, { createMissing: true });
    expect(plan.senses).toHaveLength(1);
    expect(plan.senses[0]!.meaningVi).toBe(
      "nước đường; đồ uống ngọt; món tráng miệng ngọt kiểu Quảng Đông (tong sui)",
    );
    expect(plan.wordCreates[0]!.meaningVi).toHaveLength(1);
  });

  it("assigns verb/adjective senses for 讨厌 and merges POS into an existing word", () => {
    const taoyan = entry({
      hanzi: "讨厌",
      pinyin: "tǎo yàn",
      sheet: "Động từ",
      nghia_vi_checked: "ghét, không ưa; đáng ghét, phiền phức",
      senses: ["ghét, không ưa", "đáng ghét, phiền phức"],
      zh_explain: "厌恶、不喜欢；也指惹人厌烦。",
      example_zh: "我讨厌鱼。",
      phan_loai_bo_sung: "Tính từ",
      antonyms: "喜欢",
    });
    const existing = word({
      id: "taoyan",
      simplified: "讨厌",
      traditional: "討厭",
      pinyinNumbered: "tao3 yan4",
      pos: ["V"],
      meaningVi: ["cũ"],
    });
    const xihuan = word({
      id: "xihuan",
      simplified: "喜欢",
      traditional: "喜歡",
      pinyinNumbered: "xi3 huan1",
    });
    const plan = planImport(
      [taoyan],
      { ...emptyDb, words: [existing, xihuan] },
      { createMissing: false },
    );
    expect(plan.stats.matchedWords).toBe(1);
    expect(plan.senses).toHaveLength(2);
    expect(plan.senses.map((sense) => sense.meaningVi)).toEqual([
      "ghét, không ưa",
      "đáng ghét, phiền phức",
    ]);
    expect(plan.senses.map((sense) => sense.pos)).toEqual([
      "verb",
      "adjective",
    ]);
    // Existing HSK code V (= verb) is kept; only adjective is added.
    expect(plan.wordUpdates[0]!.pos).toEqual(["V", "adjective"]);
    expect(plan.wordUpdates[0]!.posAdded).toEqual(["adjective"]);
    expect(plan.wordUpdates[0]!.meaningChanged).toBe(true);
    // Antonym written in both directions.
    expect(plan.relations).toHaveLength(2);
    expect(
      plan.relations
        .map((relation) => `${relation.wordId}->${relation.relatedWordId}`)
        .sort(),
    ).toEqual(["taoyan->xihuan", "xihuan->taoyan"]);
  });

  it("skips flagged, ambiguous and unmatched entries and counts dangling refs", () => {
    const ambiguousA = word({
      id: "a",
      simplified: "行",
      traditional: "行",
      pinyinNumbered: "hang2",
    });
    const ambiguousB = word({
      id: "b",
      simplified: "行",
      traditional: "行",
      pinyinNumbered: "hang2",
    });
    const plan = planImport(
      [
        entry({ can_lam_duyet: "cần duyệt" }),
        entry({
          hanzi: "行",
          pinyin: "háng",
          sheet: "Danh từ",
          nghia_vi_checked: "hàng",
        }),
        entry({
          hanzi: "不存在词",
          pinyin: "bù cún zài cí",
          nghia_vi_checked: "x",
          synonyms: "没有这个词",
        }),
        entry({ synonyms: "没有这个词、糖水" }),
      ],
      { ...emptyDb, words: [ambiguousA, ambiguousB, word({})] },
      { createMissing: false },
    );
    expect(plan.stats.skippedFlagged).toBe(1);
    expect(plan.stats.ambiguousGroups).toBe(1);
    expect(plan.stats.unmatchedGroups).toBe(1);
    expect(plan.stats.matchedWords).toBe(1);
    expect(plan.stats.relationRefsDangling).toBe(1);
    expect(plan.stats.relationRefsSelf).toBe(1);
  });

  it("disambiguates traditional variants: HSK first, then traditional == simplified", () => {
    const biao = (partial: Partial<ExistingWord>) =>
      word({
        simplified: "表",
        pinyinNumbered: "biao3",
        ...partial,
      });
    // HSK candidate wins even when its traditional form differs.
    expect(
      pickCandidate([
        biao({ id: "plain", traditional: "表" }),
        biao({ id: "hsk", traditional: "錶", hskLevel: 2 }),
      ])?.id,
    ).toBe("hsk");
    // No HSK anywhere: traditional == simplified wins.
    expect(
      pickCandidate([
        biao({ id: "variant", traditional: "錶" }),
        biao({ id: "plain", traditional: "表" }),
      ])?.id,
    ).toBe("plain");
    // Both HSK: traditional == simplified breaks the tie.
    expect(
      pickCandidate([
        biao({ id: "hsk-variant", traditional: "錶", hskLevel: 2 }),
        biao({ id: "hsk-plain", traditional: "表", hskLevel: 2 }),
      ])?.id,
    ).toBe("hsk-plain");
    // Still several after both rules: ambiguous, never guessed.
    expect(
      pickCandidate([
        biao({ id: "a", traditional: "錶", hskLevel: 2 }),
        biao({ id: "b", traditional: "裱", hskLevel: 3 }),
      ]),
    ).toBeNull();
    expect(
      pickCandidate([
        biao({ id: "a", traditional: "表" }),
        biao({ id: "b", traditional: "表" }),
      ]),
    ).toBeNull();
  });

  it("matches a group to the HSK candidate instead of skipping it as ambiguous", () => {
    const plan = planImport(
      [
        entry({
          hanzi: "表",
          pinyin: "biǎo",
          nghia_vi_checked: "đồng hồ; bảng",
          senses: ["đồng hồ; bảng"],
        }),
      ],
      {
        ...emptyDb,
        words: [
          word({
            id: "plain",
            simplified: "表",
            traditional: "表",
            pinyinNumbered: "biao3",
          }),
          word({
            id: "hsk",
            simplified: "表",
            traditional: "錶",
            pinyinNumbered: "biao3",
            hskLevel: 2,
          }),
        ],
      },
      { createMissing: false },
    );
    expect(plan.stats.ambiguousGroups).toBe(0);
    expect(plan.stats.matchedWords).toBe(1);
    expect(plan.senses[0]!.wordId).toBe("hsk");
  });

  it("is idempotent: planning against the imported state yields zero changes", () => {
    const entries = [
      entry({}),
      entry({
        hanzi: "大",
        pinyin: "dà",
        sheet: "Tính từ",
        nghia_vi_checked: "to, lớn",
        antonyms: "小",
        example_zh: "大好人",
      }),
      entry({
        hanzi: "小",
        pinyin: "xiǎo",
        sheet: "Tính từ",
        nghia_vi_checked: "nhỏ",
        example_zh: "小猫",
      }),
    ];
    const first = planImport(entries, emptyDb, { createMissing: true });
    expect(first.stats.relationsCreated).toBe(2);
    const importedWords: ExistingWord[] = first.wordCreates.map((created) => ({
      id: created.id,
      simplified: created.simplified,
      traditional: created.traditional,
      pinyinNumbered: created.pinyinNumbered,
      pos: created.pos,
      meaningVi: created.meaningVi,
      glossVi: created.glossVi,
      searchVi: created.searchVi,
    }));
    const second = planImport(
      entries,
      {
        words: importedWords,
        senses: first.senses.map((sense) => ({ ...sense })),
        examples: first.examples.map((example) => ({ ...example })),
        relations: first.relations.map((relation) => ({ ...relation })),
        maxOrdinalByWord: new Map(importedWords.map((w) => [w.id, 3])),
      },
      { createMissing: true },
    );
    expect(second.stats.createdWords).toBe(0);
    expect(second.stats.sensesCreated).toBe(0);
    expect(second.stats.sensesUpdated).toBe(0);
    expect(second.replacedSenseIds).toEqual([]);
    expect(second.stats.examplesCreated).toBe(0);
    expect(second.stats.examplesUpdated).toBe(0);
    expect(second.stats.relationsCreated).toBe(0);
    expect(second.stats.wordUpdates).toBe(0);
    expect(second.stats.meaningsUpdated).toBe(0);
    expect(second.stats.posValuesAdded).toBe(0);
  });
});
