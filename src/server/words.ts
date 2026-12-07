import { db } from "./db";
import { notFound } from "./errors";
import { toSummary } from "./search";
import type { WordDetail, WordSummary } from "./types";
import { hanVietReading } from "@/lib/hanviet";
import { hasHan } from "@/lib/pinyin";
import { sortTatoebaExamples } from "@/lib/tatoeba";
import { isTatoebaSource, tatoebaSentenceId } from "@/lib/tatoeba-display";
import { hanziRadical, hanziWordTree } from "./hanzi-tree";
import { tatoebaHans } from "./tatoeba";

type RelatedRow = Parameters<typeof toSummary>[0];

/** Same shape as toSummary, for a full Prisma Word model instead of a raw row. */
function toSummaryFromWord(w: {
  id: string; simplified: string; traditional: string; pinyinMarks: string;
  meaningEn: string[]; meaningVi: string[]; hskLevel: number | null;
}): WordSummary {
  return {
    id: w.id,
    simplified: w.simplified,
    traditional: w.traditional,
    pinyin: w.pinyinMarks,
    hanViet: hanVietReading(w.traditional, w.pinyinMarks),
    meaningEn: w.meaningEn[0] ?? null,
    meaningVi: w.meaningVi[0] ?? null,
    hskLevel: w.hskLevel,
  };
}

export async function getWord(id: string, userId: string | null): Promise<{ word: WordDetail; characters: WordSummary[]; related: WordSummary[]; compounds: WordSummary[]; alternates: WordSummary[]; sameSpelling: WordSummary[]; saved: boolean }> {
  const w = await db.word.findUnique({
    where: { id },
    include: {
      examples: { orderBy: { id: "asc" } },
      senses: { orderBy: [{ ordinal: "asc" }, { id: "asc" }] },
      outgoingRelations: {
        include: { relatedWord: true },
        orderBy: [
          { relatedWord: { hskLevel: { sort: "asc", nulls: "last" } } },
          { relatedWord: { simplified: "asc" } },
          { relatedWordId: "asc" },
        ],
      },
    },
  });
  if (!w) throw notFound("Word");

  const simplifiedPositions = [...w.simplified].filter(hasHan);
  const traditionalPositions = [...w.traditional].filter(hasHan);
  const chars = [...new Set(simplifiedPositions)];
  const related = chars.length
    ? await db.$queryRaw<RelatedRow[]>`
        SELECT id, simplified, traditional, pinyin_marks, pinyin_numbered, meaning_en, meaning_vi, hsk_level
        FROM word
        WHERE id <> ${id} AND simplified <> ${w.simplified} AND simplified LIKE ANY (${chars.map((c) => `%${c}%`)})
        ORDER BY hsk_level NULLS LAST, char_length(simplified), id
        LIMIT 12`
    : [];
  const compoundRows = await db.word.findMany({
    where: {
      id: { not: id },
      simplified: { contains: w.simplified, not: w.simplified },
    },
    orderBy: [{ hskLevel: { sort: "asc", nulls: "last" } }, { simplified: "asc" }],
  });
  // Other entries with the same spelling (polyphonic readings such as
  // 好 hǎo/hào). Related words exclude same-spelling entries, so without
  // this an exact-match lookup gives the learner no route to the alternate
  // reading. Same-spelling entries split two ways: a different reading is
  // another reading, while the same reading is a variant written form
  // (你/妳 are both nǐ) — it must not be labelled "another reading", but
  // it must stay reachable, because same-reading entries can be distinct
  // words (后 'empress' vs 後 'after', both hòu), and the row gloss tells
  // them apart.
  const alternateRows = await db.$queryRaw<RelatedRow[]>`
    SELECT id, simplified, traditional, pinyin_marks, pinyin_numbered, meaning_en, meaning_vi, hsk_level
    FROM word
    WHERE id <> ${id} AND (simplified = ${w.simplified} OR traditional = ${w.traditional})
    ORDER BY hsk_level NULLS LAST, id`;
  const reading = w.pinyinMarks.trim().toLowerCase().replace(/\s+/g, " ");
  const isSameReading = (r: RelatedRow) =>
    r.pinyin_marks.trim().toLowerCase().replace(/\s+/g, " ") === reading;
  const alternates = alternateRows.filter((r) => !isSameReading(r));
  const sameSpelling = alternateRows.filter(isSameReading);

  // One dictionary entry per character of a multi-character word.
  const traditionalChars = [...new Set(traditionalPositions)];
  const charRows = simplifiedPositions.length > 1 || traditionalPositions.length > 1
    ? await db.$queryRaw<(RelatedRow & { ord: number })[]>`
        SELECT id, simplified, traditional, pinyin_marks, pinyin_numbered, meaning_en, meaning_vi, hsk_level
        FROM word WHERE simplified = ANY (${chars}) OR traditional = ANY (${traditionalChars})
        ORDER BY hsk_level NULLS LAST, id`
    : [];
  // Prefer the entry read the way the character is read in this word (觉 in 觉得 is jué, not jiào).
  const syllables = w.pinyinMarks.trim().toLowerCase().split(/\s+/);
  const selected = (["simplified", "traditional"] as const).flatMap((script) => {
    const hanzi = [...w[script]].filter(hasHan);
    return hanzi.flatMap((c, i) => {
      const sound = syllables.length === hanzi.length ? syllables[i] : undefined;
      const rows = charRows.filter((r) => r[script] === c);
      const row = rows.find((r) => r.pinyin_marks.toLowerCase() === sound) ?? rows[0];
      return row ? [toSummary(row)] : [];
    });
  });
  const characters = [...new Map(selected.map((entry) => [entry.id, entry])).values()];
  const saved = userId ? (await db.reviewCard.count({ where: { userId, wordId: id } })) > 0 : false;
  const relatedIds = new Set(related.map((row) => row.id));
  const compounds = compoundRows
    .filter((row) => !relatedIds.has(row.id))
    .sort((a, b) => (a.hskLevel ?? Number.POSITIVE_INFINITY) - (b.hskLevel ?? Number.POSITIVE_INFINITY)
      || [...a.simplified].length - [...b.simplified].length
      || (a.simplified < b.simplified ? -1 : a.simplified > b.simplified ? 1 : 0))
    .slice(0, 12)
    .map(toSummaryFromWord);
  const radicals = [...w.simplified].flatMap((char) => {
    const radical = hanziRadical(char);
    return radical ? [radical] : [];
  });
  const tree = hanziWordTree(w.simplified);
  const toRelation = (r: (typeof w.outgoingRelations)[number]) => ({
    word: toSummaryFromWord(r.relatedWord),
    source: r.source,
    sourceRef: r.sourceRef,
  });

  return {
    word: {
      id: w.id,
      simplified: w.simplified,
      traditional: w.traditional,
      pinyin: w.pinyinMarks,
      pinyinNumbered: w.pinyinNumbered,
      hanViet: hanVietReading(w.traditional, w.pinyinNumbered),
      radicals,
      tree,
      pos: w.pos,
      meaningEn: w.meaningEn,
      meaningVi: w.meaningVi,
      hskLevel: w.hskLevel,
      senses: w.senses.map((s) => ({
        id: s.id,
        ordinal: s.ordinal,
        pos: s.pos,
        meaningVi: s.meaningVi,
        meaningEn: s.meaningEn,
        source: s.source,
        sourceRef: s.sourceRef,
      })),
      synonyms: w.outgoingRelations.filter((r) => r.kind === "SYNONYM").map(toRelation),
      antonyms: w.outgoingRelations.filter((r) => r.kind === "ANTONYM").map(toRelation),
      examples: sortTatoebaExamples(w.examples.map((e) => {
        const sentenceId = tatoebaSentenceId(e.source, e.sourceRef, e.id);
        const hans = sentenceId && isTatoebaSource(e.source)
          ? tatoebaHans(sentenceId)
          : undefined;
        return {
          id: e.id,
          textZh: e.textZh,
          pinyin: e.pinyin,
          translationEn: e.translationEn,
          translationVi: e.translationVi,
          source: e.source,
          senseId: e.senseId,
          sourceRef: e.sourceRef,
          textLanguage: hans !== undefined && e.textZh !== hans ? "zh-Hant" as const : "zh-Hans" as const,
        };
      })),
    },
    characters,
    related: related.map(toSummary),
    compounds,
    alternates: alternates.map(toSummary),
    sameSpelling: sameSpelling.map(toSummary),
    saved,
  };
}
