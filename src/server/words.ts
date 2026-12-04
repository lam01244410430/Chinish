import { db } from "./db";
import { notFound } from "./errors";
import { toSummary } from "./search";
import type { WordDetail, WordSummary } from "./types";

type RelatedRow = Parameters<typeof toSummary>[0];

export async function getWord(id: string, userId: string | null): Promise<{ word: WordDetail; characters: WordSummary[]; related: WordSummary[]; saved: boolean }> {
  const w = await db.word.findUnique({ where: { id }, include: { examples: true } });
  if (!w) throw notFound("Word");

  const chars = [...new Set([...w.simplified].filter((c) => /[\u3400-\u9fff]/.test(c)))];
  const related = chars.length
    ? await db.$queryRaw<RelatedRow[]>`
        SELECT id, simplified, traditional, pinyin_marks, meaning_en, meaning_vi, hsk_level
        FROM word
        WHERE id <> ${id} AND simplified <> ${w.simplified} AND simplified LIKE ANY (${chars.map((c) => `%${c}%`)})
        ORDER BY hsk_level NULLS LAST, char_length(simplified), id
        LIMIT 12`
    : [];
  // One dictionary entry per character of a multi-character word.
  const charRows = chars.length > 1
    ? await db.$queryRaw<(RelatedRow & { ord: number })[]>`
        SELECT DISTINCT ON (simplified) id, simplified, traditional, pinyin_marks, meaning_en, meaning_vi, hsk_level
        FROM word WHERE simplified = ANY (${chars})
        ORDER BY simplified, hsk_level NULLS LAST, id`
    : [];
  const characters = chars.flatMap((c) => charRows.filter((r) => r.simplified === c).map(toSummary));
  const saved = userId ? (await db.reviewCard.count({ where: { userId, wordId: id } })) > 0 : false;

  return {
    word: {
      id: w.id,
      simplified: w.simplified,
      traditional: w.traditional,
      pinyin: w.pinyinMarks,
      pinyinNumbered: w.pinyinNumbered,
      pos: w.pos,
      meaningEn: w.meaningEn,
      meaningVi: w.meaningVi,
      hskLevel: w.hskLevel,
      examples: w.examples.map((e) => ({
        id: e.id,
        textZh: e.textZh,
        pinyin: e.pinyin,
        translationEn: e.translationEn,
        translationVi: e.translationVi,
        source: e.source,
      })),
    },
    characters,
    related: related.map(toSummary),
    saved,
  };
}
