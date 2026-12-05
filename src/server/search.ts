import { Prisma } from "@prisma/client";
import { foldText, hasHan, pinyinPlain } from "@/lib/pinyin";
import { db } from "./db";
import { segmentKnownWords } from "@/lib/dictionary";
import type { WordSummary } from "./types";

export const PAGE_SIZE = 20;

type Row = {
  id: string;
  simplified: string;
  traditional: string;
  pinyin_marks: string;
  meaning_en: string[];
  meaning_vi: string[];
  hsk_level: number | null;
  total: bigint;
};

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export function toSummary(w: {
  id: string;
  simplified: string;
  traditional: string;
  pinyin_marks: string;
  meaning_en: string[];
  meaning_vi: string[];
  hsk_level: number | null;
}): WordSummary {
  return {
    id: w.id,
    simplified: w.simplified,
    traditional: w.traditional,
    pinyin: w.pinyin_marks,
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

export async function searchWords(rawQuery: string, page = 1): Promise<{ items: WordSummary[]; page: number; pageSize: number; total: number }> {
  const q = rawQuery.trim().slice(0, 100);
  const safePage = Math.max(1, Math.floor(page) || 1);
  const empty = { items: [], page: safePage, pageSize: PAGE_SIZE, total: 0 };
  if (!q) return empty;
  const offset = (safePage - 1) * PAGE_SIZE;

  let rank: Prisma.Sql;
  // Position of the matching sense: a word whose first sense is the query outranks one that lists it last.
  let sense: Prisma.Sql = Prisma.sql`0`;
  if (hasHan(q)) {
    const like = `%${escapeLike(q)}%`;
    const prefix = `${escapeLike(q)}%`;
    rank = Prisma.sql`CASE
      WHEN simplified = ${q} OR traditional = ${q} THEN 0
      WHEN simplified LIKE ${prefix} OR traditional LIKE ${prefix} THEN 1
      WHEN simplified LIKE ${like} OR traditional LIKE ${like} THEN 2 END`;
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
    const textContains = contains
      ? Prisma.sql`(search_en LIKE ${contains} OR search_vi LIKE ${contains})`
      : Prisma.sql`FALSE`;
    sense = Prisma.sql`LEAST(
      CASE WHEN ${pinyinExact} THEN 1 END,
      array_position(gloss_en, ${folded}),
      array_position(gloss_vi, ${folded}))`;
    rank = Prisma.sql`CASE
      WHEN ${pinyinExact} THEN 0
      WHEN ${pinyinPrefix} THEN 1
      WHEN gloss_en @> ARRAY[${folded}] OR gloss_vi @> ARRAY[${folded}] THEN 2
      WHEN ${textContains} THEN 3 END`;
  }

  const rows = await db.$queryRaw<Row[]>`
    SELECT id, simplified, traditional, pinyin_marks, meaning_en, meaning_vi, hsk_level, count(*) OVER () AS total
    FROM (SELECT *, ${rank} AS rank, ${sense} AS sense FROM word) ranked
    WHERE rank IS NOT NULL
    ORDER BY rank, sense NULLS LAST, hsk_level NULLS LAST, char_length(simplified), id
    LIMIT ${PAGE_SIZE} OFFSET ${offset}`;

  return { items: rows.map(toSummary), page: safePage, pageSize: PAGE_SIZE, total: Number(rows[0]?.total ?? 0) };
}

/** One bounded lookup for all candidate substrings, using only existing dictionary entries. */
export async function segmentSentence(rawQuery: string) {
  const chars = [...rawQuery.trim().slice(0, 100)];
  if (!hasHan(chars.join("")) || chars.length < 2) return [];
  const candidates = new Set<string>();
  for (let at = 0; at < chars.length; at++) {
    for (let length = 1; length <= Math.min(12, chars.length - at); length++) {
      const text = chars.slice(at, at + length).join("");
      if (/^[\p{Script=Han}]+$/u.test(text)) candidates.add(text);
    }
  }
  const rows = await db.$queryRaw<Row[]>`
    SELECT id, simplified, traditional, pinyin_marks, meaning_en, meaning_vi, hsk_level
    FROM word WHERE simplified = ANY (${[...candidates]}) OR traditional = ANY (${[...candidates]})
    ORDER BY hsk_level NULLS LAST, id`;
  return segmentKnownWords(chars.join(""), rows.map(toSummary));
}
