import { Prisma } from "@prisma/client";
import { foldText, pinyinPlain } from "@/lib/pinyin";
import { db } from "./db";
import { normalizeDictionaryQuery, segmentKnownWords } from "@/lib/dictionary";
import type { WordSummary } from "./types";
import { hanVietReading } from "@/lib/hanviet";
import {
  TIER_ONE_WORD_TYPES,
  TIER_TWO_WORD_TYPES,
  WORD_TYPE_THRESHOLD,
  type BrowseWordType,
} from "@/lib/word-types";

export const PAGE_SIZE = 20;

/** Supplementary-plane Han (e.g. U+20000) is Han too: the shared `hasHan`
 *  covers the BMP only by design, so the search entry points test the
 *  Unicode script property directly. */
const HAN_SCRIPT = /\p{Script=Han}/u;
const hasHanScript = (s: string) => HAN_SCRIPT.test(s);

/** Finite, safe positive page number; non-finite input clamps to page 1. */
export function safePageNumber(page: number): number {
  return Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1;
}

type Row = {
  id: string;
  simplified: string;
  traditional: string;
  pinyin_marks: string;
  pinyin_numbered: string;
  gloss_en: string[];
  gloss_vi: string[];
  meaning_en: string[];
  meaning_vi: string[];
  hsk_level: number | null;
  hanviet?: string | null;
  total?: bigint;
};

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export function toSummary(w: {
  id: string;
  simplified: string;
  traditional: string;
  pinyin_marks: string;
  pinyin_numbered?: string;
  meaning_en: string[];
  meaning_vi: string[];
  hsk_level: number | null;
  hanviet?: string | null;
}): WordSummary {
  return {
    id: w.id,
    simplified: w.simplified,
    traditional: w.traditional,
    pinyin: w.pinyin_marks,
    pinyinNumbered: w.pinyin_numbered,
    hanViet: w.hanviet ?? hanVietReading(w.traditional, w.pinyin_numbered ?? w.pinyin_marks),
    meaningEn: w.meaning_en[0] ?? null,
    meaningVi: w.meaning_vi[0] ?? null,
    hskLevel: w.hsk_level,
  };
}

/** Tone digits typed by the user, e.g. `ni3hao3` -> `ni3 hao3` is not required: tones only narrow the match. */
function numberedForm(q: string): string | null {
  if (!/[a-zA-Zü:][1-5]/.test(q)) return null;
  return q.toLowerCase().replace(/\s+/g, "");
}

/** True when the query carries tone marks (marked pinyin such as `nǐ hǎo`). */
function hasToneMarks(q: string): boolean {
  return /[\u0300-\u036f]/.test(q.normalize("NFD"));
}

function normalizePinyinMarks(pinyin: string): string {
  return pinyin.trim().toLowerCase().normalize("NFC").replace(/\s+/g, " ");
}

/** Complete semicolon-delimited pieces of a stored meaning list. Internal
 *  whitespace is collapsed so a query with extra spaces still matches the
 *  literal gloss. */
function meaningPieces(meanings: string[]): string[] {
  return meanings.flatMap((m) => m.split(/[;；]/)).map((p) => p.trim().normalize("NFC").toLowerCase().replace(/\s+/g, " ")).filter(Boolean);
}

/** Query side of the literal-gloss comparison, normalized the same way. */
function collapsedQuery(q: string): string {
  return q.toLowerCase().replace(/\s+/g, " ").trim();
}

const EXACT_CACHE_MAX = 512;
const EXACT_CACHE_POSITIVE_TTL = 60_000;
const EXACT_CACHE_NEGATIVE_TTL = 15_000;
type ExactCacheEntry = { at: number; value: WordSummary | null };
const searchGlobal = globalThis as typeof globalThis & {
  chinishExactWordCache?: {
    cache: Map<string, ExactCacheEntry>;
    inflight: Map<string, Promise<WordSummary | null>>;
  };
};
const { cache: exactCache, inflight: exactInflight } = searchGlobal.chinishExactWordCache ??= {
  cache: new Map(),
  inflight: new Map(),
};
const BROWSE_TYPE_CACHE_TTL = 60_000;
let browseTypeCache: { at: number; types: BrowseWordType[] } | null = null;
let browseTypeInflight: Promise<BrowseWordType[]> | null = null;

export async function getAllowedBrowseTypes(): Promise<BrowseWordType[]> {
  if (browseTypeCache && Date.now() - browseTypeCache.at <= BROWSE_TYPE_CACHE_TTL) {
    return browseTypeCache.types;
  }
  if (browseTypeInflight) return browseTypeInflight;
  const pending = db.$queryRaw<Array<{ type: string; count: bigint }>>`
    SELECT item.type, count(DISTINCT w.id) AS count
    FROM word AS w
    CROSS JOIN LATERAL unnest(w.pos) AS item(type)
    WHERE w.hsk_level IS NULL
    GROUP BY item.type
  `.then((rows) => {
    const counts = new Map(rows.map((row) => [row.type, Number(row.count)]));
    const types = [
      ...TIER_ONE_WORD_TYPES,
      ...TIER_TWO_WORD_TYPES.filter((type) => (counts.get(type) ?? 0) >= WORD_TYPE_THRESHOLD),
    ];
    browseTypeCache = { at: Date.now(), types };
    return types;
  }).finally(() => {
    if (browseTypeInflight === pending) browseTypeInflight = null;
  });
  browseTypeInflight = pending;
  return pending;
}

export const _browseTypeCacheForTests = {
  clear: () => { browseTypeCache = null; browseTypeInflight = null; },
  types: () => browseTypeCache?.types ?? null,
  ttl: BROWSE_TYPE_CACHE_TTL,
};

function exactCacheGet(key: string): WordSummary | null | undefined {
  const entry = exactCache.get(key);
  if (!entry) return undefined;
  const ttl = entry.value ? EXACT_CACHE_POSITIVE_TTL : EXACT_CACHE_NEGATIVE_TTL;
  if (Date.now() - entry.at > ttl) {
    exactCache.delete(key);
    return undefined;
  }
  // Refresh LRU position.
  exactCache.delete(key);
  exactCache.set(key, entry);
  return entry.value;
}

function exactCacheSet(key: string, value: WordSummary | null) {
  if (exactCache.size >= EXACT_CACHE_MAX) {
    const oldest = exactCache.keys().next().value;
    if (oldest !== undefined) exactCache.delete(oldest);
  }
  exactCache.set(key, { at: Date.now(), value });
}

/** Test-only introspection for the exact cache (TTL/LRU behavior). The
 *  `at` override lets tests age an entry without fake timers. */
export const _exactCacheForTests = {
  clear: clearExactWordCache,
  size: () => exactCache.size,
  has: (key: string) => exactCache.has(key),
  set: (key: string, value: WordSummary | null, at = Date.now()) => exactCache.set(key, { at, value }),
  max: EXACT_CACHE_MAX,
  positiveTtl: EXACT_CACHE_POSITIVE_TTL,
  negativeTtl: EXACT_CACHE_NEGATIVE_TTL,
};

export function clearExactWordCache() {
  exactCache.clear();
  exactInflight.clear();
}

/**
 * The single exact-match resolver shared by suggestions and Enter.
 * Han queries match full simplified/traditional equality. Latin queries match
 * full normalized pinyin or an exact folded gloss item. Prefixes, substrings
 * and fuzzy matches belong to the broad search only.
 */
export async function findExactWord(raw: string): Promise<WordSummary | null> {
  const q = normalizeDictionaryQuery(raw);
  if (!q) return null;
  const cached = exactCacheGet(q);
  if (cached !== undefined) return cached;
  const inflight = exactInflight.get(q);
  if (inflight) return inflight;
  // Only cache when the promise is tracked: at the in-flight cap the extra
  // key bypasses caching entirely (plan §7.3).
  const tracked = exactInflight.size < EXACT_CACHE_MAX;
  const promise = resolveExactWord(q)
    .then((value) => {
      if (tracked && exactInflight.get(q) === promise) exactCacheSet(q, value);
      return value;
    })
    .finally(() => {
      if (exactInflight.get(q) === promise) exactInflight.delete(q);
    });
  if (tracked) exactInflight.set(q, promise);
  return promise;
}

async function resolveExactWord(q: string): Promise<WordSummary | null> {
  if (hasHanScript(q)) {
    const rows = await db.$queryRaw<Row[]>`
      SELECT id, simplified, traditional, pinyin_marks, pinyin_numbered, meaning_en, meaning_vi, hsk_level, hanviet
      FROM word WHERE simplified = ${q} OR traditional = ${q}
      ORDER BY hsk_level NULLS LAST, char_length(simplified), id LIMIT 1`;
    return rows[0] ? toSummary(rows[0]) : null;
  }

  const plain = pinyinPlain(q);
  const folded = foldText(q);
  const numbered = numberedForm(q);
  const toneMarked = hasToneMarks(q);
  const rows = await db.$queryRaw<Row[]>`
    SELECT id, simplified, traditional, pinyin_marks, pinyin_numbered, gloss_en, gloss_vi, meaning_en, meaning_vi, hsk_level, hanviet
    FROM word
    WHERE (${plain ? Prisma.sql`pinyin_plain = ${plain}` : Prisma.sql`FALSE`}
      OR gloss_en @> ARRAY[${folded}] OR gloss_vi @> ARRAY[${folded}])`;
  if (!rows.length) return null;

  const rankOf = (w: Row): number | null => {
    const plainMatch = plain !== "" && pinyinPlain(w.pinyin_marks) === plain;
    // Compare tones symmetrically: ignore syllable separators and case on
    // both sides, preserving tone distinctions (dōngxī must match
    // "dōng xī", not the neutral-tone "dōng xi"; ou1yang2 must match
    // stored "Ou1 yang2").
    const numberedMatch = numbered != null && w.pinyin_numbered.toLowerCase().replace(/\s+/g, "") === numbered;
    const toneMatch = toneMarked && normalizePinyinMarks(w.pinyin_marks).replace(/ /g, "") === normalizePinyinMarks(q).replace(/ /g, "");
    if (numberedMatch || toneMatch) return 0;
    const literalGloss = meaningPieces(w.meaning_en).includes(collapsedQuery(q)) || meaningPieces(w.meaning_vi).includes(collapsedQuery(q));
    if (literalGloss) return 1;
    // Explicit tone digits narrow the pinyin match: a pinyin hit only counts
    // when its numbered reading matches.
    if (plainMatch && numbered == null) return 2;
    if (w.gloss_en.includes(folded) || w.gloss_vi.includes(folded)) return 3;
    return null;
  };
  // Sense position of the rank-determining match: 1 for pinyin ranks, the
  // literal-gloss piece position for gloss ranks, the folded-gloss array
  // position for the folded rank.
  const senseOf = (w: Row, rank: number): number => {
    if (rank === 0 || rank === 2) return 1;
    if (rank === 1) {
      // Flatten each language's glosses first: a match in a later stored
      // element must not restart the count at 1 (事 lists "thing" second,
      // 东西 lists it first, so 东西 must win).
      const target = collapsedQuery(q);
      let best = 0;
      for (const list of [w.meaning_en, w.meaning_vi]) {
        const idx = meaningPieces(list).indexOf(target);
        if (idx >= 0) best = best === 0 ? idx + 1 : Math.min(best, idx + 1);
      }
      return best;
    }
    const en = w.gloss_en.findIndex((g) => g === folded);
    const vi = w.gloss_vi.findIndex((g) => g === folded);
    const best = [en, vi].filter((i) => i >= 0);
    return best.length ? Math.min(...best) + 1 : 0;
  };
  const ranked = rows
    .map((w) => ({ w, rank: rankOf(w) }))
    .filter((entry): entry is { w: Row; rank: number } => entry.rank != null)
    .map((entry) => ({ ...entry, sense: senseOf(entry.w, entry.rank) }))
    .sort((a, b) =>
      a.rank - b.rank
      || a.sense - b.sense
      || (a.w.hsk_level ?? Infinity) - (b.w.hsk_level ?? Infinity)
      || a.w.simplified.length - b.w.simplified.length
      || (a.w.id < b.w.id ? -1 : 1));
  return ranked[0] ? toSummary(ranked[0].w) : null;
}

export type HskBrowseLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export function readHskBrowseLevel(value: unknown): HskBrowseLevel | undefined {
  return typeof value === "string" && /^[1-7]$/.test(value) ? Number(value) as HskBrowseLevel : undefined;
}

export async function browseHskTerms(level: HskBrowseLevel, page: number) {
  const total = await db.hskTerm.count({ where: { level } });
  const offset = (page - 1) * PAGE_SIZE;
  const terms = offset < total ? await db.hskTerm.findMany({
    where: { level }, orderBy: { id: "asc" }, skip: offset, take: PAGE_SIZE,
    select: {
      id: true, word: { select: {
        id: true, simplified: true, traditional: true, pinyinMarks: true,
        pinyinNumbered: true, meaningEn: true, meaningVi: true, hskLevel: true, hanviet: true,
      } },
    },
  }) : [];
  const items = terms.map(({ id: termId, word }) => ({ termId, word: toSummary({
    id: word.id, simplified: word.simplified, traditional: word.traditional,
    pinyin_marks: word.pinyinMarks, pinyin_numbered: word.pinyinNumbered,
    meaning_en: word.meaningEn, meaning_vi: word.meaningVi, hsk_level: word.hskLevel, hanviet: word.hanviet,
  }) }));
  return { items, page, pageSize: PAGE_SIZE, total };
}

export async function searchWords(rawQuery: string, page = 1, requestedType?: string): Promise<{ items: WordSummary[]; page: number; pageSize: number; total: number }> {
  const q = normalizeDictionaryQuery(rawQuery);
  const safePage = safePageNumber(page);
  const empty = { items: [], page: safePage, pageSize: PAGE_SIZE, total: 0 };
  const allowedTypes = requestedType ? await getAllowedBrowseTypes() : [];
  const type = requestedType && allowedTypes.includes(requestedType as BrowseWordType)
    ? requestedType as BrowseWordType
    : undefined;
  if (!q && !type) return empty;
  const offset = (safePage - 1) * PAGE_SIZE;
  const typePredicate = type
    ? Prisma.sql`hsk_level IS NULL AND pos @> ARRAY[${type}]`
    : Prisma.sql`TRUE`;

  if (!q && type) {
    const rows = await db.$queryRaw<Row[]>`
      WITH candidates AS (
        SELECT id, pinyin_plain, char_length(simplified) AS len
        FROM word
        WHERE ${typePredicate}
      ), total AS (
        SELECT count(*)::bigint AS total FROM candidates
      ), page_ids AS (
        SELECT id, row_number() OVER (ORDER BY pinyin_plain, len, id) AS rn
        FROM candidates
        ORDER BY pinyin_plain, len, id
        LIMIT ${PAGE_SIZE} OFFSET ${offset}
      )
      SELECT w.id, w.simplified, w.traditional, w.pinyin_marks, w.pinyin_numbered, w.meaning_en, w.meaning_vi, w.hsk_level, w.hanviet, t.total
      FROM total t
      LEFT JOIN page_ids p ON TRUE
      LEFT JOIN word w ON w.id = p.id
      ORDER BY p.rn NULLS LAST
    `;
    const total = Number(rows[0]?.total ?? 0);
    const items = rows.filter((row) => row.id != null).map(toSummary);
    return { items, page: safePage, pageSize: PAGE_SIZE, total };
  }

  let rank: Prisma.Sql;
  let filter: Prisma.Sql;
  // Position of the matching sense: a word whose first sense is the query outranks one that lists it last.
  let sense: Prisma.Sql = Prisma.sql`0`;
  if (hasHanScript(q)) {
    const like = `%${escapeLike(q)}%`;
    const prefix = `${escapeLike(q)}%`;
    const exact = Prisma.sql`simplified = ${q} OR traditional = ${q}`;
    const prefixPred = Prisma.sql`simplified LIKE ${prefix} OR traditional LIKE ${prefix}`;
    const containsPred = Prisma.sql`simplified LIKE ${like} OR traditional LIKE ${like}`;
    filter = Prisma.sql`${exact} OR ${prefixPred} OR ${containsPred}`;
    rank = Prisma.sql`CASE
      WHEN ${exact} THEN 0
      WHEN ${prefixPred} THEN 1
      WHEN ${containsPred} THEN 2 END`;
  } else {
    const plain = pinyinPlain(q);
    const folded = foldText(q);
    const numbered = numberedForm(q);
    const contains = folded.length >= 3 ? `%${escapeLike(folded)}%` : null;
    const pinyinExact = plain
      ? numbered
        ? Prisma.sql`(pinyin_plain = ${plain} AND replace(lower(pinyin_numbered), ' ', '') = ${numbered})`
        : Prisma.sql`pinyin_plain = ${plain}`
      : Prisma.sql`FALSE`;
    const pinyinPrefix =
      plain.length >= 2 && !numbered ? Prisma.sql`pinyin_plain LIKE ${`${escapeLike(plain)}%`}` : Prisma.sql`FALSE`;
    const glossExact = Prisma.sql`gloss_en @> ARRAY[${folded}] OR gloss_vi @> ARRAY[${folded}]`;
    const textContains = contains
      ? Prisma.sql`(search_en LIKE ${contains} OR search_vi LIKE ${contains})`
      : Prisma.sql`FALSE`;
    filter = Prisma.sql`${pinyinExact} OR ${pinyinPrefix} OR ${glossExact} OR ${textContains}`;
    sense = Prisma.sql`LEAST(
      CASE WHEN ${pinyinExact} THEN 1 END,
      array_position(gloss_en, ${folded}),
      array_position(gloss_vi, ${folded}))`;
    rank = Prisma.sql`CASE
      WHEN ${pinyinExact} THEN 0
      WHEN ${pinyinPrefix} THEN 1
      WHEN ${glossExact} THEN 2
      WHEN ${textContains} THEN 3 END`;
  }

  // Two query shapes, chosen by script: the old single-scan shape is fastest
  // for Han (a seq scan over 125k rows is the floor there), while the
  // candidate-CTE shape lets Latin lookups use the GIN indexes (1-4ms vs
  // ~90ms). A single CTE shape for both measured ~3x slower on Han through
  // Prisma (the parameterized generic plan), so it was not kept for Han.
  //
  // Final profile (2026-12-06, scripts/profile-dictionary.ts on the local
  // test DB: PostgreSQL 16.16, 125,532 words, 13 indexes; p95 over the
  // profile cases): 你好 exact 38.84ms, 學習 38.69ms, 学 broad 36.64ms,
  // nihao 1.43ms, ni3hao3 1.30ms, xin chào 3.01ms, hello 2.27ms,
  // the broad 88.76ms, page 2 95.65ms, page 9999 89.56ms with the total
  // preserved (23206), segmentSentence 1.40ms. The Han empty-page second
  // count query is included in the page-9999 figure; the plan's ≤200ms
  // broad-browse budget holds.
  if (hasHanScript(q)) {
    // Single-scan browse query (the pre-redesign shape): the window count
    // rides along, so a page that returns no rows cannot tell an out-of-range
    // page from a genuine miss. Only then, run one extra count query to
    // recover the real total.
    const rows = await db.$queryRaw<Row[]>`
      SELECT id, simplified, traditional, pinyin_marks, pinyin_numbered, meaning_en, meaning_vi, hsk_level, hanviet, count(*) OVER () AS total
      FROM (SELECT *, ${rank} AS rank, ${sense} AS sense FROM word WHERE ${typePredicate}) ranked
      WHERE rank IS NOT NULL
      ORDER BY rank, sense NULLS LAST, hsk_level NULLS LAST, char_length(simplified), id
      LIMIT ${PAGE_SIZE} OFFSET ${offset}`;

    let total = Number(rows[0]?.total ?? 0);
    const items = rows.map(toSummary);
    if (items.length === 0 && total === 0) {
      // Empty page: distinguish "no matches at all" from "page past the end".
      const counted = await db.$queryRaw<{ total: bigint }[]>`
        SELECT count(*)::bigint AS total FROM word WHERE (${filter}) AND ${typePredicate}`;
      total = Number(counted[0]?.total ?? 0);
    }
    return { items, page: safePage, pageSize: PAGE_SIZE, total };
  }

  // Latin: narrow candidate CTE (ids + rank only), counted and paged before
  // joining word rows. The total row is returned even for an empty page.
  const rows = await db.$queryRaw<Row[]>`
    WITH candidates AS (
      SELECT id, ${rank} AS rank, ${sense} AS sense, hsk_level, char_length(simplified) AS len
      FROM word WHERE (${filter}) AND ${typePredicate}
    ), total AS (
      SELECT count(*)::bigint AS total FROM candidates
    ), page_ids AS (
      SELECT id, row_number() OVER (ORDER BY rank, sense NULLS LAST, hsk_level NULLS LAST, len, id) AS rn
      FROM candidates ORDER BY rank, sense NULLS LAST, hsk_level NULLS LAST, len, id
      LIMIT ${PAGE_SIZE} OFFSET ${offset}
    )
    SELECT w.id, w.simplified, w.traditional, w.pinyin_marks, w.pinyin_numbered, w.meaning_en, w.meaning_vi, w.hsk_level, w.hanviet, t.total
    FROM total t
    LEFT JOIN page_ids p ON TRUE
    LEFT JOIN word w ON w.id = p.id
    ORDER BY p.rn NULLS LAST`;

  const total = Number(rows[0]?.total ?? 0);
  const items = rows.filter((r) => r.id != null).map(toSummary);
  return { items, page: safePage, pageSize: PAGE_SIZE, total };
}

/**
 * One bounded lookup for all candidate substrings, using only existing dictionary entries.
 * Non-Han input returns a raw span without a DB query; a single unknown Han
 * character returns its own verbatim token.
 */
export async function segmentSentence(rawQuery: string) {
  const text = normalizeDictionaryQuery(rawQuery);
  if (!text) return [];
  const chars = [...text];
  if (!hasHanScript(text)) return [{ text }];
  const candidates = new Set<string>();
  for (let at = 0; at < chars.length; at++) {
    for (let length = 1; length <= Math.min(12, chars.length - at); length++) {
      const part = chars.slice(at, at + length).join("");
      if (/^[\p{Script=Han}]+$/u.test(part)) candidates.add(part);
    }
  }
  const rows = await db.$queryRaw<Row[]>`
    SELECT id, simplified, traditional, pinyin_marks, pinyin_numbered, meaning_en, meaning_vi, hsk_level, hanviet
    FROM word WHERE simplified = ANY (${[...candidates]}) OR traditional = ANY (${[...candidates]})
    ORDER BY hsk_level NULLS LAST, id`;
  return segmentKnownWords(text, rows.map(toSummary));
}
