import type { Prisma } from "@prisma/client";
import { unstable_cache } from "next/cache";
import { sortTatoebaExamples } from "@/lib/tatoeba";
import { db } from "./db";

const shanghaiDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
});

export function homeCivilDate(now: Date): string {
  const parts = shanghaiDate.formatToParts(now);
  const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

type DailyExample = {
  id: string;
  textZh: string;
  source: string;
  sourceRef: string | null;
  pinyin: string | null;
  translationEn: string | null;
  translationVi: string | null;
};
type DailyWord = { id: string; simplified: string; traditional: string; pinyin: string; pinyinNumbered: string; level: number; glossVi: string; glossEn: string | null };

export type HomeWordOfDayResult =
  | { state: "ready"; date: string; word: DailyWord; example: DailyExample | null }
  | { state: "empty" | "unavailable" };

export async function queryHomeWordOfDay(date: string, source: Pick<Prisma.TransactionClient, "$queryRaw"> = db): Promise<HomeWordOfDayResult> {
  const dayIndex = Date.parse(`${date}T00:00:00.000Z`) / 86_400_000;
  const [row] = await source.$queryRaw<(DailyWord & { examples: DailyExample[] })[]>`
    WITH hsk AS (
      SELECT word_id, min(level) AS level FROM hsk_term WHERE level BETWEEN 1 AND 7 GROUP BY word_id
    ), sourced_examples AS MATERIALIZED (
      SELECT id, word_id, text_zh, pinyin, translation_en, translation_vi, source, source_ref
      FROM example WHERE source IN ('tatoeba', 'tatoeba-via-en') AND text_zh ~ '[^[:space:]]'
    ), eligible AS MATERIALIZED (
      SELECT w.id, gloss.vi, hsk.level, ex.word_id IS NOT NULL AS has_example
      FROM hsk JOIN word w ON w.id = hsk.word_id
      LEFT JOIN (SELECT DISTINCT word_id FROM sourced_examples) ex ON ex.word_id = w.id
      CROSS JOIN LATERAL (
        SELECT value AS vi FROM unnest(w.meaning_vi) WITH ORDINALITY AS gloss(value, position)
        WHERE value ~ '[^[:space:]]' ORDER BY position LIMIT 1
      ) gloss
      WHERE w.source IN ('cedict', 'cvdict')
    ), ranked AS (
      SELECT id, vi, level, count(*) OVER () AS size,
        row_number() OVER (ORDER BY id COLLATE "C") - 1 AS slot
      FROM eligible
      WHERE has_example OR (SELECT count(*) FROM eligible WHERE has_example) < 30
    )
    SELECT w.id, w.simplified, w.traditional, w.pinyin_marks AS pinyin, w.pinyin_numbered AS "pinyinNumbered", coalesce(w.hsk_level, r.level) AS level,
      r.vi AS "glossVi", en.value AS "glossEn", coalesce(ex.rows, '[]'::jsonb) AS examples
    FROM ranked r JOIN word w ON w.id = r.id
    LEFT JOIN LATERAL (
      SELECT value FROM unnest(w.meaning_en) WITH ORDINALITY AS gloss(value, position)
      WHERE value ~ '[^[:space:]]' ORDER BY position LIMIT 1
    ) en ON true
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object(
        'id', id, 'textZh', text_zh, 'pinyin', pinyin, 'source', source, 'sourceRef', source_ref,
        'translationEn', translation_en, 'translationVi', translation_vi
      ) ORDER BY id COLLATE "C") AS rows
      FROM sourced_examples WHERE word_id = w.id
    ) ex ON true
    WHERE r.slot = mod(mod(${dayIndex}::bigint, r.size) + r.size, r.size)`;
  if (!row) return { state: "empty" };
  const { examples, ...word } = row;
  return { state: "ready", date, word, example: sortTatoebaExamples(examples)[0] ?? null };
}

const cachedWord = unstable_cache((date: string) => queryHomeWordOfDay(date), ["home-word-of-day-v2"], { revalidate: 172_800 });

export function getHomeWordOfDay(now = new Date()): Promise<HomeWordOfDayResult> {
  return cachedWord(homeCivilDate(now));
}
