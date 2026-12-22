/** Integration tests against the seeded database (`pnpm db:setup`). */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createUser } from "@/server/users";
import { db } from "@/server/db";
import { answerExercise, startLesson, submitLesson } from "@/server/lessons";
import { getPath } from "@/server/path";
import { getProgress } from "@/server/progress";
import { getQueue, rateCard, saveWord } from "@/server/review";
import { searchWords, segmentSentence, findExactWord, clearExactWordCache, _exactCacheForTests, getAllowedBrowseTypes, _browseTypeCacheForTests } from "@/server/search";
import type { Exercise, ExerciseKey } from "@/server/types";
import { getWord } from "@/server/words";
import { filterLegacyMeanings, wordCharacters } from "@/lib/dictionary";
import { idOf, keyOf } from "@/lib/dictionary-identity";
import { syncDictionaryHskLevels, upsertImportedHskTerms } from "@/server/dictionary-overrides";
import { listAdminWords } from "@/server/admin-dictionary-read";
import { mutateAdminDictionary } from "@/server/admin-dictionary-write";
import * as adminAuth from "@/server/admin-auth";

vi.mock("@/server/admin-auth", () => ({ requirePermission: vi.fn() }));

const email = `test-${Date.now()}@example.com`;
let userId = "";

beforeAll(async () => {
  userId = (await createUser({ email, password: "password123" })).id;
});
afterAll(async () => {
  await db.user.deleteMany({ where: { email } });
  await db.$disconnect();
});

describe("import", () => {
  it("refreshes upstream HSK term fields without undoing an editorial assignment", async () => {
    const rollback = new Error("rollback HSK import fixture");
    await expect(db.$transaction(async (tx) => {
      const term = await tx.hskTerm.findFirstOrThrow({ where: { level: 1 } });
      const target = await tx.word.findFirstOrThrow({ where: { hskTerms: { none: {} }, id: { not: term.wordId } } });
      await tx.hskTerm.update({ where: { id: term.id }, data: { wordId: target.id } });
      await upsertImportedHskTerms(tx, [{
        id: term.id, word_id: term.wordId, level: 2, level_label: "2",
        simplified_raw: "你", traditional_raw: "你", pinyin_raw: "ni3",
        pos: "pronoun", web_no: 999, variants: ["妳"], cedict_keys: [],
      }], [term.id]);
      await syncDictionaryHskLevels(tx, [term.wordId, target.id]);
      expect(await tx.hskTerm.findUnique({ where: { id: term.id } })).toMatchObject({
        wordId: target.id, level: 2, simplifiedRaw: "你", pinyinRaw: "ni3", variants: ["妳"],
      });
      expect(await tx.word.findUnique({ where: { id: target.id } })).toMatchObject({ hskLevel: 2 });
      throw rollback;
    })).rejects.toBe(rollback);
  });

  it("has the source row count for every HSK level", async () => {
    const rows = await db.hskTerm.groupBy({ by: ["levelLabel"], _count: true });
    expect(Object.fromEntries(rows.map((r) => [r.levelLabel, r._count]))).toEqual({
      "1": 500, "2": 772, "3": 973, "4": 1000, "5": 1071, "6": 1140, "7-9": 5636,
    });
  });
  it("stores the approved Tatoeba sentence sources", async () => {
    expect(await db.example.count({ where: { source: "tatoeba" } })).toBeGreaterThan(0);
    expect(await db.example.count({ where: { source: "tatoeba-via-en" } })).toBeGreaterThan(0);
    expect(await db.example.count({ where: { source: { notIn: ["test", "tatoeba", "tatoeba-via-en"] } } })).toBe(0);
  });
});

describe("search", () => {
  it("keeps public summaries and search in sync when a mirrored sense changes", async () => {
    const permission = vi.spyOn(adminAuth, "requirePermission").mockResolvedValue({ id: userId, name: null, email, role: "ADMIN" });
    async function mutate(wordId: string | null, values: Record<string, string>) {
      const data = new FormData();
      for (const [key, value] of Object.entries(values)) data.set(key, value);
      return mutateAdminDictionary(wordId, data);
    }
    const original = "mirrored fixture definition crimson";
    const updated = "mirrored fixture definition indigo";
    const unrelated = "unrelated summary fixture";
    const spelling = { simplified: "學習測試", traditional: "學習測試", pinyinNumbered: "xue2 xi2 ce4 shi4" };
    const { id } = await db.word.create({
      data: {
        id: "mirrored-summary-fixture", ...spelling, pinyinMarks: "xué xí cè shì", pinyinPlain: "xuexiceshi",
        pos: [], meaningVi: ["nghĩa thử cũ"], glossVi: [], meaningEn: [original, unrelated],
        glossEn: [original, unrelated], searchEn: `${original} | ${unrelated}`, source: "wiktionary",
      },
    });
    try {
      const sense = await db.wordSense.create({ data: {
        wordId: id, ordinal: 1, meaningEn: original, meaningVi: "nghĩa thử cũ", source: "wiktionary", sourceRef: "",
      } });
      const before = (await getWord(id, null)).word;
      expect(filterLegacyMeanings(before.senses, before.meaningVi, before.meaningEn)).toEqual({ vi: [], en: [unrelated] });
      expect((await searchWords(original)).items.map((item) => item.id)).toContain(id);

      expect(await mutate(id, {
        ...spelling, operation: "saveWord", pos: "noun", meaningEn: `${original}\n${unrelated}`, meaningVi: "nghĩa thử cũ",
      })).toMatchObject({ status: "saved" });
      expect(await mutate(id, { operation: "saveSense", id: sense.id, ordinal: "1", meaningEn: updated })).toMatchObject({ status: "saved" });
      const after = (await getWord(id, null)).word;
      expect(filterLegacyMeanings(after.senses, after.meaningVi, after.meaningEn)).toEqual({ vi: ["nghĩa thử cũ"], en: [unrelated] });
      expect((await searchWords(original)).items.map((item) => item.id)).not.toContain(id);
      expect((await searchWords(updated)).items.map((item) => item.id)).toContain(id);

      expect(await mutate(id, { operation: "deleteSense", id: sense.id })).toMatchObject({ status: "saved" });
      expect((await getWord(id, null)).word.meaningEn).toEqual([unrelated]);
      expect((await searchWords(updated)).items.map((item) => item.id)).not.toContain(id);

      const independent = await db.wordSense.create({ data: {
        wordId: id, ordinal: 1, meaningEn: original, source: "wiktionary", sourceRef: "",
      } });
      expect(await mutate(id, { ...spelling, operation: "saveWord", pos: "", meaningEn: original, meaningVi: "" })).toMatchObject({ status: "saved" });
      expect(await mutate(id, { ...spelling, operation: "saveWord", pos: "noun", meaningEn: original, meaningVi: "" })).toMatchObject({ status: "saved" });
      expect(await mutate(id, { operation: "saveSense", id: independent.id, ordinal: "1", meaningEn: updated })).toMatchObject({ status: "saved" });
      expect((await getWord(id, null)).word.meaningEn).toEqual([original]);
      expect((await searchWords(original)).items.map((item) => item.id)).toContain(id);
      expect(await mutate(id, { operation: "deleteSense", id: independent.id })).toMatchObject({ status: "saved" });
      expect((await getWord(id, null)).word.meaningEn).toEqual([original]);
    } finally {
      permission.mockRestore();
      const audits = await db.adminAuditLog.findMany({ where: { actorId: userId, action: { startsWith: "dictionary." } } });
      await db.dictionaryOverride.deleteMany({ where: { key: { in: [id, ...audits.map(({ targetId }) => targetId)] } } });
      await db.adminAuditLog.deleteMany({ where: { id: { in: audits.map(({ id }) => id) } } });
      await db.word.delete({ where: { id } });
    }
  });

  it("clears cached exact matches, misses, and pending lookups on invalidation", async () => {
    try {
      await findExactWord("你好");
      await findExactWord("zzzzqqqqxxxx");
      expect(_exactCacheForTests.has("你好")).toBe(true);
      expect(_exactCacheForTests.has("zzzzqqqqxxxx")).toBe(true);
      const pending = findExactWord("学习");
      clearExactWordCache();
      await pending;
      expect(_exactCacheForTests.size()).toBe(0);
    } finally {
      clearExactWordCache();
    }
  });

  it("finds numbered pinyin in the admin dictionary without spaces between syllables", async () => {
    const filters = { hsk: "1", pos: "", page: 1 } as const;
    expect((await listAdminWords({ ...filters, q: "xue2xi2" })).rows).toEqual(
      expect.arrayContaining([expect.objectContaining({ simplified: "学习", pinyinMarks: "xué xí" })]),
    );
  });

  it("finds a pinyin-only 绿 entry for each toneless spelling", async () => {
    const pos = "pinyin test";
    const { id } = await db.word.create({
      data: {
        id: "admin-umlaut-search", simplified: "绿", traditional: "緑", pinyinNumbered: "lu:4", pinyinMarks: "lǜ",
        pinyinPlain: "lv", pos: [pos], meaningEn: [], meaningVi: [], glossEn: [], glossVi: [], source: "test",
      },
    });
    try {
      for (const q of ["lü", "lv", "lu:"]) {
        const result = await listAdminWords({ q, hsk: "", pos, page: 1 });
        expect(result.rows.map((row) => row.id), q).toContain(id);
      }
    } finally {
      await db.word.delete({ where: { id } });
    }
  });

  it("finds Vietnamese meanings without matching unrelated pinyin for đi", async () => {
    const pos = "vietnamese search fixture";
    const base = { pos: [pos], meaningEn: [], meaningVi: [], glossEn: [], glossVi: [], source: "test" };
    const pinyinOnly = "admin-vietnamese-search-pinyin";
    const glossMatch = "admin-vietnamese-search-gloss";
    await db.word.createMany({ data: [
      { ...base, id: pinyinOnly, simplified: "兄台测试", traditional: "兄台測試", pinyinNumbered: "xiong1 tai2", pinyinMarks: "xiōng tái", pinyinPlain: "xiongtai" },
      { ...base, id: glossMatch, simplified: "走测试", traditional: "走測試", pinyinNumbered: "zou3", pinyinMarks: "zǒu", pinyinPlain: "zou", meaningVi: ["đi"], searchVi: "di" },
    ] });
    try {
      const result = await listAdminWords({ q: "đi", hsk: "", pos, page: 1 });
      expect(result.rows.map((row) => row.id)).toEqual([glossMatch]);
    } finally {
      await db.word.deleteMany({ where: { id: { in: [pinyinOnly, glossMatch] } } });
    }
  });

  it("uses linked HSK terms rather than an imported variant level for admin filters", async () => {
    const variant = await db.word.findFirstOrThrow({
      where: { hskLevel: { not: null }, hskTerms: { none: {} } },
      select: { id: true, hskLevel: true },
    });
    const filters = { q: variant.id, pos: "", page: 1 };
    expect((await listAdminWords({ ...filters, hsk: String(variant.hskLevel) as "1" })).rows).toHaveLength(0);
    expect((await listAdminWords({ ...filters, hsk: "none" })).rows).toMatchObject([{ id: variant.id, hskTerms: [] }]);
  });

  it("links both source characters in a two-character phrase", async () => {
    const parts = await segmentSentence("书呢");
    expect(parts.map((part) => part.text)).toEqual(["书", "呢"]);
    expect(parts.map((part) => part.word?.simplified)).toEqual(["书", "呢"]);
    const single = await segmentSentence("书");
    expect(single).toHaveLength(1);
    expect(single[0]!.word?.simplified).toBe("书");
    expect(await segmentSentence("ab")).toEqual([{ text: "ab" }]);
    expect(await segmentSentence("")).toEqual([]);
  });
  it("resolves exact words for Han, pinyin and glosses", async () => {
    expect((await findExactWord("你好"))?.simplified).toBe("你好");
    expect((await findExactWord("學習"))?.traditional).toBe("學習");
    expect((await findExactWord("nihao"))?.simplified).toBe("你好");
    expect((await findExactWord("ni3 hao3"))?.simplified).toBe("你好");
    expect((await findExactWord("nǐ hǎo"))?.simplified).toBe("你好");
    expect((await findExactWord("hello"))?.simplified).toBe("你好");
    expect((await findExactWord("xin chào"))?.simplified).toBe("你好");
    expect(await findExactWord("ni3 hao2")).toBeNull();
    expect(await findExactWord("学习你好")).toBeNull();
    expect(await findExactWord("  ")).toBeNull();
  });
  it("keeps the total on out-of-range pages", async () => {
    const out = await searchWords("好", 9999);
    expect(out.total).toBeGreaterThan(20);
    expect(out.items).toEqual([]);
  });
  const top = async (q: string) => (await searchWords(q)).items.slice(0, 5).map((w) => w.simplified);
  it.each(["你好", "nihao", "ni3 hao3", "nǐ hǎo", "hello", "xin chào", "xin chao"])("finds 你好 for %s", async (q) => {
    expect(await top(q)).toContain("你好");
  });
  it("returns an empty result for an unknown word", async () => {
    expect(await searchWords("zzzzqqqqxxxx")).toMatchObject({ items: [], total: 0 });
    expect(await searchWords("  ")).toMatchObject({ items: [], total: 0 });
  });
  it("ranks HSK words first and paginates", async () => {
    const r = await searchWords("好");
    expect(r.items[0]!.simplified).toBe("好");
    expect(r.total).toBeGreaterThan(20);
    expect((await searchWords("好", 2)).items[0]!.id).not.toBe(r.items[0]!.id);
  });
  it("is safe with LIKE wildcards", async () => {
    expect((await searchWords("%")).total).toBe(0);
    expect((await searchWords("%_")).total).toBe(0);
    expect((await searchWords("学%")).total).toBe(0);
    expect((await searchWords("_")).total).toBe(0);
    expect(await findExactWord("%")).toBeNull();
  });
  it("clamps non-finite and non-positive pages to page 1", async () => {
    expect((await searchWords("好", Infinity)).page).toBe(1);
    expect((await searchWords("好", Infinity)).items.length).toBeGreaterThan(0);
    expect((await searchWords("好", Number.NaN)).page).toBe(1);
    expect((await searchWords("好", -3)).page).toBe(1);
    expect((await searchWords("好", 0)).page).toBe(1);
  });
});

describe("typed dictionary browse", () => {
  it("does not categorize non-Han spellings as word types", async () => {
    const nonHanEntries = await db.word.findMany({
      where: {
        simplified: { in: ["mua", "□"] },
        hskLevel: null,
        pos: { has: "onomatopoeia" },
      },
      select: { simplified: true },
    });
    expect(nonHanEntries).toEqual([]);
  });

  it("caches allowed types from one grouped database query", async () => {
    _browseTypeCacheForTests.clear();
    const spy = vi.spyOn(db, "$queryRaw");
    try {
      const first = await getAllowedBrowseTypes();
      const second = await getAllowedBrowseTypes();
      expect(first).toEqual(second);
      expect(first.slice(0, 3)).toEqual(["adverb", "idiom", "proverb"]);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(String(spy.mock.calls[0]![0])).toContain("unnest");
      expect(String(spy.mock.calls[0]![0])).toContain("hsk_level IS NULL");
    } finally {
      spy.mockRestore();
      _browseTypeCacheForTests.clear();
    }
  });

  it("supports exact lookup, paged idiom inventory, and Han-filtered categories", async () => {
    _browseTypeCacheForTests.clear();
    const exact = await findExactWord("三思而行");
    expect(exact?.simplified).toBe("三思而行");
    expect(exact?.hskLevel).toBeNull();

    const typed = await searchWords("三思而行", 1, "idiom");
    expect(typed.items.some((word) => word.simplified === "三思而行")).toBe(true);
    expect(typed.items.every((word) => word.hskLevel === null)).toBe(true);

    const first = await searchWords("", 1, "idiom");
    const second = await searchWords("", 2, "idiom");
    expect(first.total).toBeGreaterThan(20);
    expect(second.page).toBe(2);
    expect(second.items.length).toBeGreaterThan(0);
    expect(second.items.every((word) => word.hskLevel === null)).toBe(true);
    expect(second.items.every((word) => !first.items.some((firstPage) => firstPage.id === word.id))).toBe(true);
    const orderedIds = await db.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM word
      WHERE hsk_level IS NULL AND pos @> ARRAY['idiom']
      ORDER BY pinyin_plain, char_length(simplified), id
      LIMIT 20`;
    expect(first.items.map((word) => word.id)).toEqual(orderedIds.map((row) => row.id));

    const hanFiltered = await searchWords("思", 1, "idiom");
    const hanFilteredSecondPage = await searchWords("思", 2, "idiom");
    expect([...hanFiltered.items, ...hanFilteredSecondPage.items].some((word) => word.simplified === "三思而行")).toBe(true);
    const hanCount = await db.$queryRaw<Array<{ total: bigint }>>`
      SELECT count(*)::bigint AS total FROM word
      WHERE hsk_level IS NULL AND pos @> ARRAY['idiom']
        AND (simplified LIKE '%思%' OR traditional LIKE '%思%')`;
    expect(hanFiltered.total).toBe(Number(hanCount[0]!.total));
    const latinFiltered = await searchWords("dun4 ran2", 1, "adverb");
    expect(latinFiltered.items.some((word) => word.simplified === "顿然")).toBe(true);
    expect(latinFiltered.items.every((word) => word.hskLevel === null)).toBe(true);
    expect((await searchWords("頓然", 1, "adverb")).items.some((word) => word.simplified === "顿然")).toBe(true);
    expect((await searchWords("驀然", 1, "adverb")).items.some((word) => word.simplified === "蓦然")).toBe(true);
  });

  it("keeps classifier readings distinct and excludes HSK idioms from inventories", async () => {
    const classifiers = await db.word.findMany({
      where: { simplified: "甬" },
      select: { id: true, pinyinNumbered: true, pos: true, hskLevel: true },
    });
    expect(classifiers.filter((word) => word.pos.includes("classifier")).map((word) => word.pinyinNumbered)).toEqual(["tong3"]);
    expect((await searchWords("甬", 1, "classifier")).items.map((word) => word.pinyin)).toEqual(["tǒng"]);
    // HSK words may carry canonical POS from the Wiktionary fill
    // (scripts/import-wiktionary-pos-antonyms.ts); typed browse inventories
    // exclude them via hsk_level IS NULL, as the idiom search below proves.

    const idiom = await findExactWord("画蛇添足");
    expect(idiom?.hskLevel).toBe(7);
    expect(await db.hskTerm.findFirst({ where: { simplifiedRaw: { contains: "画蛇添足" }, levelLabel: "7-9" } })).not.toBeNull();
    expect(await searchWords("画蛇添足", 1, "idiom")).toMatchObject({ items: [], total: 0 });
  });

  it("falls back for invalid types and resolves the pinned Wiktionary content", async () => {
    expect(await searchWords("思", 1, "not-a-type")).toEqual(await searchWords("思", 1));
    expect(await searchWords("", 1, "not-a-type")).toMatchObject({ items: [], total: 0 });

    const newWord = await db.word.findFirst({ where: { simplified: "一得之愚" } });
    expect(newWord).not.toBeNull();
    expect(newWord).toMatchObject({
      id: idOf(keyOf({ trad: "一得之愚", simp: "一得之愚", pinyin: "yi1 de2 zhi1 yu2" })),
      source: "wiktionary",
      pos: ["idiom"],
      meaningEn: ["(humble) my humble opinion"],
      meaningVi: [],
    });
    const sense = await db.wordSense.findFirst({ where: { wordId: newWord!.id, source: "wiktionary" } });
    expect(sense).toMatchObject({
      pos: "idiom",
      meaningEn: "(humble) my humble opinion",
      meaningVi: null,
      sourceRef: "https://en.wiktionary.org/w/index.php?title=%E4%B8%80%E5%BE%97%E4%B9%8B%E6%84%9A&oldid=60797334",
    });

    const three = await db.word.findFirst({ where: { simplified: "三思而行", traditional: "三思而行" } });
    expect(three).not.toBeNull();
    const detail = await getWord(three!.id, null);
    expect(detail.word.synonyms.map((relation) => relation.word.traditional)).toContain("三思而後行");
    expect(detail.word.synonyms[0]?.sourceRef).toContain("oldid=84874583");
  });
});

describe("exact cache", () => {
  it("serves exact hits and misses from cache without a second query", async () => {
    _exactCacheForTests.clear();
    const spy = vi.spyOn(db, "$queryRaw");
    try {
      await findExactWord("你好");
      await findExactWord("你好");
      await findExactWord("zzzzqqqqxxxx");
      await findExactWord("zzzzqqqqxxxx");
      expect(spy).toHaveBeenCalledTimes(2);
    } finally {
      spy.mockRestore();
      _exactCacheForTests.clear();
    }
  });
  it("expires positive entries after 60s and negative entries after 15s", async () => {
    _exactCacheForTests.clear();
    const hit = await findExactWord("你好");
    expect(hit?.simplified).toBe("你好");
    _exactCacheForTests.set("你好", hit, Date.now() - _exactCacheForTests.positiveTtl - 1000);
    const agedPositive = vi.spyOn(db, "$queryRaw");
    try {
      await findExactWord("你好");
      expect(agedPositive).toHaveBeenCalled();
    } finally {
      agedPositive.mockRestore();
    }
    await findExactWord("zzzzqqqqxxxx");
    _exactCacheForTests.set("zzzzqqqqxxxx", null, Date.now() - 10_000);
    const freshNegative = vi.spyOn(db, "$queryRaw");
    try {
      await findExactWord("zzzzqqqqxxxx");
      expect(freshNegative).not.toHaveBeenCalled();
    } finally {
      freshNegative.mockRestore();
    }
    _exactCacheForTests.set("zzzzqqqqxxxx", null, Date.now() - _exactCacheForTests.negativeTtl - 1000);
    const agedNegative = vi.spyOn(db, "$queryRaw");
    try {
      await findExactWord("zzzzqqqqxxxx");
      expect(agedNegative).toHaveBeenCalled();
    } finally {
      agedNegative.mockRestore();
      _exactCacheForTests.clear();
    }
  });
  it("evicts the oldest entry past 512 keys", async () => {
    _exactCacheForTests.clear();
    for (let i = 0; i < _exactCacheForTests.max; i++) {
      _exactCacheForTests.set(`lru-${i}`, null);
    }
    expect(_exactCacheForTests.size()).toBe(512);
    await findExactWord("你好");
    expect(_exactCacheForTests.size()).toBe(512);
    expect(_exactCacheForTests.has("lru-0")).toBe(false);
    expect(_exactCacheForTests.has("你好")).toBe(true);
    _exactCacheForTests.clear();
  });
});

describe("search parity", () => {
  it("Han totals match a direct count and pages do not overlap", async () => {
    const first = await searchWords("好");
    const counted = await db.$queryRaw<{ total: bigint }[]>`SELECT count(*)::bigint AS total FROM word WHERE simplified LIKE '%好%' OR traditional LIKE '%好%'`;
    expect(first.total).toBe(Number(counted[0]!.total));
    const second = await searchWords("好", 2);
    const firstIds = new Set(first.items.map((w) => w.id));
    expect(second.items.every((w) => !firstIds.has(w.id))).toBe(true);
    expect(first.items.length + second.items.length).toBe(Math.min(first.total, 40));
  });
  it("Latin totals match a direct count of the same predicates", async () => {
    const result = await searchWords("hello");
    const counted = await db.$queryRaw<{ total: bigint }[]>`
      SELECT count(*)::bigint AS total FROM word
      WHERE pinyin_plain = 'hello' OR pinyin_plain LIKE 'hello%'
        OR gloss_en @> ARRAY['hello'] OR gloss_vi @> ARRAY['hello']
        OR search_en LIKE '%hello%' OR search_vi LIKE '%hello%'`;
    expect(result.total).toBe(Number(counted[0]!.total));
    expect(result.items[0]!.simplified).toBe("你好");
  });
  it("resolves a literal gloss despite extra internal whitespace", async () => {
    expect((await findExactWord("xin  chào"))?.simplified).toBe("你好");
  });
  it("routes supplementary-plane Han through the Han path", async () => {
    _exactCacheForTests.clear();
    const spy = vi.spyOn(db, "$queryRaw");
    try {
      await findExactWord("𠀀");
      await segmentSentence("𠀀");
      expect(spy).toHaveBeenCalled();
      const sql = spy.mock.calls.map((c) => String(c[0]));
      expect(sql.some((s) => s.includes("simplified =") || s.includes("simplified = ANY"))).toBe(true);
    } finally {
      spy.mockRestore();
      _exactCacheForTests.clear();
    }
  });
});

describe("resolver budgets", () => {
  // The dictionary resolver (src/app/dictionary/page.tsx) calls exactly
  // findExactWord, then segmentSentence only on a miss; buildSentenceView is
  // pure and translateSentence returns null without a key, so the resolver's
  // whole DB budget is the two calls counted here. The composition itself
  // (that the resolver calls exactly these, in this order, with no
  // searchWords/count) is verified by code review of page.tsx, not by this test.
  it("resolves an exact hit with one lookup and no segmentation or count", async () => {
    _exactCacheForTests.clear();
    const spy = vi.spyOn(db, "$queryRaw");
    try {
      const exact = await findExactWord("你好");
      expect(exact?.simplified).toBe("你好");
      expect(spy).toHaveBeenCalledTimes(1);
      const sql = spy.mock.calls.map((c) => String(c[0])).join(" ");
      expect(sql).not.toMatch(/count\(\*\)/i);
    } finally {
      spy.mockRestore();
      _exactCacheForTests.clear();
    }
  });
  it("resolves a Han miss with one lookup plus one segmentation query", async () => {
    _exactCacheForTests.clear();
    const spy = vi.spyOn(db, "$queryRaw");
    try {
      const exact = await findExactWord("你好𠀀");
      expect(exact).toBeNull();
      const tokens = await segmentSentence("你好𠀀");
      expect(tokens.map((t) => t.text)).toEqual(["你好", "𠀀"]);
      expect(spy).toHaveBeenCalledTimes(2);
      const sql = spy.mock.calls.map((c) => String(c[0])).join(" ");
      expect(sql).not.toMatch(/count\(\*\)/i);
    } finally {
      spy.mockRestore();
      _exactCacheForTests.clear();
    }
  });
});

describe("word detail", () => {
  it.each([false, true])("links every repeated character when only one glyph is distinct (traditional=%s)", async (traditional) => {
    const phrase = await db.word.findFirstOrThrow({ where: { traditional: "媽媽", pinyinMarks: "mā ma" } });
    const entry = await db.word.findFirstOrThrow({ where: { traditional: "媽", pinyinMarks: "mā" } });
    const detail = await getWord(phrase.id, null);
    expect(detail.characters.map((character) => character.id)).toEqual([entry.id]);
    expect(wordCharacters(detail.word, detail.characters, traditional).map(({ char, entry, pinyin }) => ({ char, id: entry?.id, pinyin }))).toEqual([
      { char: traditional ? "媽" : "妈", id: entry.id, pinyin: "mā" },
      { char: traditional ? "媽" : "妈", id: entry.id, pinyin: "ma" },
    ]);
  });
  it.each([false, true])("preserves the current word fallback for a single character (traditional=%s)", async (traditional) => {
    const entry = await db.word.findFirstOrThrow({ where: { traditional: "媽", pinyinMarks: "mā" } });
    const detail = await getWord(entry.id, null);
    expect(detail.characters).toEqual([]);
    expect(wordCharacters(detail.word, detail.characters, traditional)).toEqual([
      { char: traditional ? "媽" : "妈", entry: detail.word, pinyin: "mā" },
    ]);
  });
  it.each([false, true])("links repeated glyphs to their positional readings (traditional=%s)", async (traditional) => {
    const phrase = await db.word.findFirstOrThrow({ where: { traditional: "板上釘釘", pinyinMarks: "bǎn shàng dìng dīng" } });
    const detail = await getWord(phrase.id, null);
    const characters = wordCharacters(detail.word, detail.characters, traditional);
    const readings = await Promise.all(["dìng", "dīng"].map((pinyinMarks) =>
      db.word.findFirstOrThrow({ where: { simplified: "钉", traditional: "釘", pinyinMarks } })));
    expect(characters.slice(2).map(({ char, entry, pinyin }) => ({ char, id: entry?.id, pinyin }))).toEqual(
      readings.map((entry) => ({ char: traditional ? "釘" : "钉", id: entry.id, pinyin: entry.pinyinMarks })),
    );
    expect(new Set(detail.characters.map((entry) => entry.id)).size).toBe(detail.characters.length);
  });
  it("returns meanings, HSK level and related words", async () => {
    const id = (await searchWords("学习")).items[0]!.id;
    const d = await getWord(id, userId);
    expect(d.word.simplified).toBe("学习");
    expect(d.word.pinyin).toBe("xué xí");
    expect(d.word.hskLevel).toBe(1);
    expect(d.word.meaningEn.length).toBeGreaterThan(0);
    expect(d.word.meaningVi.length).toBeGreaterThan(0);
    expect(d.related.length).toBeGreaterThan(0);
    expect(d.characters.map((c) => c.simplified)).toEqual(["学", "习"]);
    expect(d.saved).toBe(false);
  });
});

describe("word detail senses and relations", () => {
  const stamp = `t${Date.now().toString(36)}`;
  let mainId = "";
  let nounSenseId = "";
  let synId = "";
  let antId = "";
  beforeAll(async () => {
    const mk = (suffix: string, simplified: string, pinyinNumbered: string, pinyinMarks: string) =>
      db.word.create({
        data: {
          id: `sense-${stamp}-${suffix}`, simplified, traditional: simplified,
          pinyinNumbered, pinyinMarks, pinyinPlain: pinyinNumbered.replace(/[0-9 ]/g, ""),
          pos: [], meaningEn: [], meaningVi: [], glossEn: [], glossVi: [],
          searchEn: "", searchVi: "", source: "test",
        },
      });
    const main = await mk("main", "测甲", "ce4 jia3", "cè jiǎ");
    const syn = await mk("syn", "测乙", "ce4 yi3", "cè yǐ");
    const ant = await mk("ant", "测丙", "ce4 bing3", "cè bǐng");
    mainId = main.id;
    synId = syn.id;
    antId = ant.id;
    const noun = await db.wordSense.create({ data: { id: `sense-${stamp}-noun`, wordId: main.id, ordinal: 1, pos: "noun", meaningVi: "sự kiểm tra", meaningEn: "test", source: "test", sourceRef: "noun-1" } });
    await db.wordSense.create({ data: { id: `sense-${stamp}-verb`, wordId: main.id, ordinal: 2, pos: "verb", meaningVi: "kiểm tra", meaningEn: "to test", source: "test", sourceRef: "verb-1" } });
    await db.wordSense.create({ data: { id: `sense-${stamp}-bare`, wordId: main.id, ordinal: 3, pos: null, meaningVi: "thử", meaningEn: null, source: "test", sourceRef: "bare-1" } });
    nounSenseId = noun.id;
    await db.example.create({ data: { id: `sense-${stamp}-ex-attached`, wordId: main.id, senseId: noun.id, textZh: "这是一个测甲。", pinyin: "zhè shì yí gè cè jiǎ。", translationVi: "Đây là một bài kiểm tra.", translationEn: "This is a test.", source: "test", sourceRef: null } });
    await db.example.create({ data: { id: `sense-${stamp}-ex-word`, wordId: main.id, senseId: null, textZh: "测甲很难。", pinyin: "cè jiǎ hěn nán。", translationVi: "Bài kiểm tra rất khó.", translationEn: "The test is hard.", source: "test", sourceRef: null } });
    await db.wordRelation.createMany({
      data: [
        { wordId: main.id, relatedWordId: syn.id, kind: "SYNONYM", source: "test", sourceRef: "syn-1" },
        { wordId: main.id, relatedWordId: ant.id, kind: "ANTONYM", source: "test", sourceRef: "ant-1" },
      ],
    });
    await db.wordDistinction.create({
      data: {
        wordAId: main.id, wordBId: syn.id, same: "điểm giống",
        aNote: "note của 测甲", bNote: "note của 测乙", source: "test", ordinal: 1,
      },
    });
  });
  afterAll(async () => {
    await db.word.deleteMany({ where: { id: { startsWith: `sense-${stamp}-` } } });
  });

  it("returns senses in ordinal order with POS and both languages", async () => {
    const d = await getWord(mainId, null);
    expect(d.word.senses.map((s) => s.ordinal)).toEqual([1, 2, 3]);
    expect(d.word.senses[0]).toMatchObject({ pos: "noun", meaningVi: "sự kiểm tra", meaningEn: "test", source: "test", sourceRef: "noun-1" });
    expect(d.word.senses[1]).toMatchObject({ pos: "verb", meaningVi: "kiểm tra", meaningEn: "to test" });
    expect(d.word.senses[2]).toMatchObject({ pos: null, meaningVi: "thử", meaningEn: null });
  });
  it("attaches examples to their sense and keeps word-level examples", async () => {
    const d = await getWord(mainId, null);
    expect(d.word.examples).toHaveLength(2);
    expect(d.word.examples.find((e) => e.textZh === "这是一个测甲。")?.senseId).toBe(nounSenseId);
    expect(d.word.examples.find((e) => e.textZh === "测甲很难。")?.senseId).toBeNull();
  });
  it("returns synonyms and antonyms with their target words", async () => {
    const d = await getWord(mainId, null);
    expect(d.word.synonyms.map((r) => r.word.id)).toEqual([synId]);
    expect(d.word.synonyms[0]).toMatchObject({ source: "test", sourceRef: "syn-1" });
    expect(d.word.antonyms.map((r) => r.word.id)).toEqual([antId]);
    expect(d.word.antonyms[0]).toMatchObject({ source: "test", sourceRef: "ant-1" });
  });
  it("returns distinctions oriented with the viewed word first, from both sides", async () => {
    const fromMain = (await getWord(mainId, null)).word.distinctions;
    expect(fromMain).toHaveLength(1);
    expect(fromMain[0]).toMatchObject({
      same: "điểm giống", currentNote: "note của 测甲", otherNote: "note của 测乙",
    });
    expect(fromMain[0]!.other.id).toBe(synId);
    expect(fromMain[0]).not.toHaveProperty("source");

    const fromSyn = (await getWord(synId, null)).word.distinctions;
    expect(fromSyn).toHaveLength(1);
    expect(fromSyn[0]).toMatchObject({
      same: "điểm giống", currentNote: "note của 测乙", otherNote: "note của 测甲",
    });
    expect(fromSyn[0]!.other.id).toBe(mainId);

    expect((await getWord(antId, null)).word.distinctions).toEqual([]);
  });
  it("rejects a distinction pair stored in the non-canonical direction", async () => {
    await expect(db.wordDistinction.create({
      data: { wordAId: synId, wordBId: mainId, same: "trùng", source: "test" },
    })).rejects.toThrow();
  });
  it("rejects an example linked to a sense of another word", async () => {
    const foreign = await db.wordSense.create({ data: { id: `sense-${stamp}-foreign`, wordId: synId, ordinal: 1, pos: "noun", meaningVi: "khác", meaningEn: "other", source: "test", sourceRef: "foreign-1" } });
    try {
      await expect(db.example.create({
        data: { id: `sense-${stamp}-ex-bad`, wordId: mainId, senseId: foreign.id, textZh: "错。", source: "test" },
      })).rejects.toThrow();
    } finally {
      await db.wordSense.delete({ where: { id: foreign.id } });
    }
  });
});

describe("path and lessons", () => {
  const first = "hsk1-u1-l1";
  const second = "hsk1-u1-l2";
  const statusOf = async (id: string) =>
    (await getPath(userId)).levels.flatMap((l) => l.units.flatMap((u) => u.lessons)).find((l) => l.id === id)!.status;

  async function play(lessonId: string, wrong: number) {
    const { attemptId, exercises } = await startLesson(userId, lessonId, 42);
    const stored = await db.lessonAttempt.findUniqueOrThrow({ where: { id: attemptId } });
    const keys = (stored.exercises as unknown as { keys: ExerciseKey[] }).keys;
    for (const e of exercises as Exercise[]) {
      const key = keys[e.index]!;
      const right = key.type === "matching" ? key.pairs : key.correct;
      const res = await answerExercise(userId, lessonId, attemptId, e.index, e.index < wrong ? "wrong" : right);
      expect(res.correct).toBe(e.index >= wrong);
    }
    return { attemptId, result: await submitLesson(userId, lessonId, attemptId), total: exercises.length };
  }

  it("shows a fresh user only lesson 1 unlocked", async () => {
    const path = await getPath(userId);
    const lessons = path.levels.flatMap((l) => l.units.flatMap((u) => u.lessons));
    expect(lessons.length).toBe(1110);
    expect(lessons.filter((l) => l.status === "unlocked").map((l) => l.id)).toEqual([first]);
    expect(lessons.filter((l) => l.status === "completed")).toEqual([]);
    expect(path.levels.map((l) => l.playable)).toEqual([true, true, true, true, true, true, true]);
  });
  it("interleaves words from earlier lessons into later lessons", async () => {
    await db.lessonProgress.create({ data: { userId, lessonId: first, status: "completed", bestScore: 1, attempts: 1 } });
    const { exercises, words } = await startLesson(userId, second, 1);
    expect(words.length).toBe(10);
    expect(exercises.length).toBe(12);
    expect(exercises.filter((e) => e.type !== "matching" && e.review).length).toBe(2);
    await db.lessonAttempt.deleteMany({ where: { userId } });
    await db.lessonProgress.deleteMany({ where: { userId } });
  });
  it("rejects starting a locked lesson", async () => {
    await expect(startLesson(userId, second)).rejects.toMatchObject({ status: 403 });
  });
  it("keeps the next lesson locked below 80%", async () => {
    const { result, total } = await play(first, 3);
    expect(total).toBe(10);
    expect(result).toMatchObject({ score: 0.7, passed: false, xpEarned: 70, nextLessonUnlocked: false });
    expect(await statusOf(second)).toBe("locked");
    expect((await getQueue(userId)).dueCount).toBeGreaterThanOrEqual(3);
  });
  it("unlocks the next lesson at 80% and awards XP only for new mastery", async () => {
    // The previous attempt already scored 7/10 on this lesson, so reaching
    // 8/10 adds exactly one correct answer of mastery: 10 XP, not 80.
    const { attemptId, result } = await play(first, 2);
    expect(result).toMatchObject({ score: 0.8, passed: true, xpEarned: 10, nextLessonId: second, nextLessonUnlocked: true });
    expect(await statusOf(first)).toBe("completed");
    expect(await statusOf(second)).toBe("unlocked");
    await submitLesson(userId, first, attemptId);
    const p = await getProgress(userId);
    expect(p.xp).toBe(80);
    expect(p.streak).toBe(1);
    expect(p.xpToday).toBe(80);
    expect(p.levels[0]).toMatchObject({ level: 1, progressPct: 2, lessonsDone: 1, lessonsTotal: 50 });
  });
});

describe("review", () => {
  it("saves a word once and schedules it with FSRS", async () => {
    const wordId = (await searchWords("你好")).items[0]!.id;
    const a = await saveWord(userId, wordId);
    const b = await saveWord(userId, wordId);
    expect(a.cardId).toBe(b.cardId);
    const now = new Date();
    const before = await getQueue(userId, now);
    expect(before.cards.some((c) => c.id === a.cardId)).toBe(true);
    const rated = await rateCard(userId, a.cardId, 4, now);
    expect(rated.due.getTime()).toBeGreaterThan(now.getTime() + 86_400_000);
    const after = await getQueue(userId, now);
    expect(after.dueCount).toBe(before.dueCount - 1);
    expect((await getProgress(userId, now)).reviewsToday).toBe(1);
  });
});

describe("exact resolver tone and gloss ranking (Devin Review PR #10)", () => {
  it("matches explicit tones ignoring spaces and case", async () => {
    // dōngxī (unspaced, marked) is "east and west", not the neutral-tone "thing".
    const eastWest = await findExactWord("dōngxī");
    expect(eastWest?.simplified).toBe("东西");
    expect(eastWest?.meaningEn).toBe("east and west");
    // Stored "Ou1 yang2" starts with a capital letter.
    expect((await findExactWord("ou1yang2"))?.simplified).toBe("欧阳");
    expect((await findExactWord("Ou1Yang2"))?.simplified).toBe("欧阳");
  });
  it("ranks a first-position gloss ahead of a later-position one", async () => {
    // "thing" is the first gloss of 东西 but only the second of 事.
    expect((await findExactWord("thing"))?.simplified).toBe("东西");
  });
  it("exposes alternate readings of the same spelling", async () => {
    const hao = await findExactWord("好");
    expect(hao?.pinyin).toBe("hǎo");
    const detail = await getWord(hao!.id, null);
    expect(detail.alternates.map((w) => w.pinyin)).toContain("hào");
    // Same spelling and same reading is a variant written form, not
    // another reading: 你 must not list 妳 (both nǐ) under alternates, but
    // 妳 stays reachable under sameSpelling.
    const ni = await findExactWord("你");
    expect(ni?.pinyin).toBe("nǐ");
    const niDetail = await getWord(ni!.id, null);
    expect(niDetail.alternates).toHaveLength(0);
    expect(niDetail.sameSpelling.map((w) => w.traditional)).toContain("妳");
    // Same reading, distinct words: 后 'empress' and the surname Hou must
    // stay reachable from 後 'after' (all hòu), under sameSpelling.
    const hou = await findExactWord("后");
    expect(hou?.traditional).toBe("後");
    const houDetail = await getWord(hou!.id, null);
    expect(houDetail.alternates).toHaveLength(0);
    expect(houDetail.sameSpelling.map((w) => w.meaningEn)).toContain("empress");
    expect(houDetail.sameSpelling.map((w) => w.meaningEn)).toContain("surname Hou");
  });
});
