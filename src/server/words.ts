import { db } from "./db";
import { notFound } from "./errors";
import { toSummary } from "./search";
import type { WordClassifier, WordDetail, WordSummary } from "./types";
import { hanVietReading } from "@/lib/hanviet";
import { dictionaryDisplayMeanings, normalizeDisplayPinyin, parseClassifierAnnotation } from "@/lib/dictionary";
import { normalizeWordPos } from "@/lib/pos";
import { hasHan, numberedToMarks } from "@/lib/pinyin";
import { sortTatoebaExamples } from "@/lib/tatoeba";
import { hanziRadical, hanziWordTree } from "./hanzi-tree";
import { chooseWordCandidate, primaryWordCandidate } from "@/lib/word-segment";
import { orientDistinction } from "@/lib/word-distinctions";

type RelatedRow = Parameters<typeof toSummary>[0];

/** Same shape as toSummary, for a full Prisma Word model instead of a raw row. */
function toSummaryFromWord(w: {
  id: string; simplified: string; traditional: string; pinyinMarks: string; pinyinNumbered?: string;
  meaningEn: string[]; meaningVi: string[]; hskLevel: number | null; hanviet?: string | null;
}): WordSummary {
  return {
    id: w.id,
    simplified: w.simplified,
    traditional: w.traditional,
    pinyin: w.pinyinMarks,
    pinyinNumbered: w.pinyinNumbered,
    hanViet: w.hanviet ?? hanVietReading(w.traditional, w.pinyinMarks),
    meaningEn: w.meaningEn[0] ?? null,
    meaningVi: w.meaningVi[0] ?? null,
    hskLevel: w.hskLevel,
  };
}

/**
 * Resolve a word-page URL segment to a word id. The canonical segment is
 * the hanzi (simplified, or traditional which redirects); a legacy
 * database id still resolves so old links redirect to the hanzi URL.
 * `reading` (pinyinNumbered) + `traditional` pick a specific entry among
 * same-spelling words; invalid or ambiguous values resolve to null (404).
 * Without them the primary entry of the spelling wins (HSK level first).
 */
export async function resolveWordSegment(segment: string, reading?: string, traditional?: string): Promise<{ id: string; simplified: string; traditional: string; pinyinNumbered: string; primary: boolean } | null> {
  const select = { id: true, simplified: true, traditional: true, pinyinNumbered: true, hskLevel: true } as const;
  const orderBy = [{ hskLevel: { sort: "asc", nulls: "last" } }, { id: "asc" }] as const;
  const byId = await db.word.findUnique({ where: { id: segment }, select });
  const candidates = byId
    ? [byId]
    : await db.word.findMany({
        where: { OR: [{ simplified: segment }, { traditional: segment }] },
        select,
        orderBy: [...orderBy],
      });
  const chosen = chooseWordCandidate(candidates, segment, reading, traditional, byId?.id);
  if (!chosen) return null;
  // Primary is computed over every entry sharing the chosen simplified
  // spelling, which the segment match alone may not contain (麵 the noodle
  // entry shares simplified 面 with the face entry).
  const group = await db.word.findMany({ where: { simplified: chosen.simplified }, select, orderBy: [...orderBy] });
  const primary = primaryWordCandidate(group, chosen);
  return { id: chosen.id, simplified: chosen.simplified, traditional: chosen.traditional, pinyinNumbered: chosen.pinyinNumbered, primary: chosen.id === primary.id };
}

/**
 * Composes a reading from the seeded char_hanviet table when the word
 * itself has none (unseeded or ambiguous words). Exact (char, pinyin)
 * rows win, then a general row, then a lone pinyin row. Any character
 * without a row suppresses the whole reading; status/source stay internal.
 */
async function charHanVietReading(w: { simplified: string; traditional: string; pinyinNumbered: string }): Promise<string | null> {
  const chars = [...w.traditional];
  const syllables = w.pinyinNumbered.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (chars.length === 0 || chars.length !== syllables.length) return null;
  const rows = await db.charHanviet.findMany({
    where: { char: { in: [...new Set([...chars, ...w.simplified])] } },
    select: { char: true, pinyin: true, hanviet: true, kind: true },
  });
  if (rows.length === 0) return null;
  const byChar = new Map<string, typeof rows>();
  for (const row of rows) byChar.set(row.char, [...(byChar.get(row.char) ?? []), row]);
  const result: string[] = [];
  for (let i = 0; i < chars.length; i += 1) {
    const options = byChar.get(chars[i]!) ?? byChar.get([...w.simplified][i] ?? "") ?? [];
    const exact = options.find((row) => row.kind === "pinyin" && row.pinyin === syllables[i]);
    const general = options.find((row) => row.kind === "general");
    const lone = options.length === 1 ? options[0] : undefined;
    const reading = (exact ?? general ?? lone)?.hanviet.split("/")[0]?.trim();
    if (!reading) return null;
    result.push(reading);
  }
  return result.join(" ");
}

export async function getWord(id: string, userId: string | null): Promise<{ word: WordDetail; characters: WordSummary[]; related: WordSummary[]; compounds: WordSummary[]; alternates: WordSummary[]; sameSpelling: WordSummary[]; saved: boolean }> {
  const w = await db.word.findUnique({
    where: { id },
    include: {
      senses: { orderBy: [{ ordinal: "asc" }, { id: "asc" }] },
      distinctionsAsA: {
        include: { wordB: true },
        orderBy: [{ ordinal: "asc" }, { id: "asc" }],
      },
      distinctionsAsB: {
        include: { wordA: true },
        orderBy: [{ ordinal: "asc" }, { id: "asc" }],
      },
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

  const examples = await db.$queryRaw<Omit<WordDetail["examples"][number], "textLanguage">[]>`
    SELECT e.id, e.text_zh AS "textZh", e.pinyin, e.translation_en AS "translationEn",
           e.translation_vi AS "translationVi", e.source, e.sense_id AS "senseId", e.source_ref AS "sourceRef"
    FROM word AS w JOIN example AS e ON e.word_id = w.id
    WHERE w.id = ${id}
    ORDER BY e.id ASC`;
  const classifiers = new Map<string, WordClassifier>();
  if ([...w.pos, ...w.senses.flatMap((sense) => sense.pos ? [sense.pos] : [])].some((pos) => normalizeWordPos(pos) === "noun")) {
    for (const language of ["vi", "en"] as const) {
      const vi = language === "vi";
      const legacy = vi ? w.meaningVi : w.meaningEn;
      const annotations = [
        ...legacy.map((text) => ({ text, language, source: w.source, sourceRef: null })),
        ...w.senses.flatMap((sense) => {
          const text = vi ? sense.meaningVi : sense.meaningEn;
          return text ? [{ text, language, source: sense.source, sourceRef: sense.sourceRef }] : [];
        }),
      ];
      for (const annotation of annotations) {
        for (const spelling of parseClassifierAnnotation(annotation.text) ?? []) {
          const key = `${spelling.traditional}|${spelling.simplified}[${spelling.pinyinNumbered}]`;
          const existing = classifiers.get(key);
          if (existing) existing.annotations.push(annotation);
          else classifiers.set(key, {
            ...spelling, wordId: null, pinyin: numberedToMarks(spelling.pinyinNumbered), annotations: [annotation],
          });
        }
      }
    }
  }
  const explicitClassifiers = [...classifiers.values()];
  if (explicitClassifiers.length) {
    const candidates = await db.word.findMany({
      where: { OR: explicitClassifiers.map(({ traditional, simplified }) => ({ traditional, simplified })) },
      select: { id: true, traditional: true, simplified: true, pinyinNumbered: true, pinyinMarks: true },
      orderBy: { id: "asc" },
    });
    for (const entry of explicitClassifiers) {
      const match = candidates.find((candidate) => candidate.simplified === entry.simplified
        && candidate.traditional === entry.traditional
        && normalizeDisplayPinyin(candidate.pinyinNumbered) === entry.pinyinNumbered);
      if (match) {
        entry.wordId = match.id;
        entry.pinyin = normalizeDisplayPinyin(match.pinyinMarks);
      }
    }
  }

  const simplifiedPositions = [...w.simplified].filter(hasHan);
  const traditionalPositions = [...w.traditional].filter(hasHan);
  const chars = [...new Set(simplifiedPositions)];
  const related = chars.length
    ? await db.$queryRaw<RelatedRow[]>`
        SELECT id, simplified, traditional, pinyin_marks, pinyin_numbered, meaning_en, meaning_vi, hsk_level, hanviet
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
    SELECT id, simplified, traditional, pinyin_marks, pinyin_numbered, meaning_en, meaning_vi, hsk_level, hanviet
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
        SELECT id, simplified, traditional, pinyin_marks, pinyin_numbered, meaning_en, meaning_vi, hsk_level, hanviet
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
    .map((row) => ({ ...toSummaryFromWord(row), pinyin: normalizeDisplayPinyin(row.pinyinMarks) }));
  const radicals = [...w.simplified].flatMap((char) => {
    const radical = hanziRadical(char);
    return radical ? [radical] : [];
  });
  const characterRadicals = Object.fromEntries([...new Set([...w.simplified, ...w.traditional])].flatMap((char) => {
    const radical = hanziRadical(char);
    return radical ? [[char, radical]] : [];
  }));
  const tree = hanziWordTree(w.simplified);
  const toRelation = (r: (typeof w.outgoingRelations)[number]) => ({
    word: toSummaryFromWord(r.relatedWord),
    source: r.source,
    sourceRef: r.sourceRef,
  });
  // Stored pairs are canonical (smaller id first); orient each row so the
  // word being viewed and its note come first. Internal source stays out.
  const distinctions = [
    ...w.distinctionsAsA.map((row) => ({ row, other: row.wordB })),
    ...w.distinctionsAsB.map((row) => ({ row, other: row.wordA })),
  ]
    .sort((x, y) => x.row.ordinal - y.row.ordinal || (x.row.id < y.row.id ? -1 : 1))
    .map(({ row, other }) => {
      const oriented = orientDistinction(row, id);
      return {
        id: oriented.id,
        ordinal: oriented.ordinal,
        other: toSummaryFromWord(other),
        same: oriented.same,
        currentNote: oriented.currentNote,
        otherNote: oriented.otherNote,
      };
    })
    .filter((row) => row.same || row.currentNote || row.otherNote);

  return {
    word: {
      id: w.id,
      simplified: w.simplified,
      traditional: w.traditional,
      pinyin: w.pinyinMarks,
      pinyinNumbered: w.pinyinNumbered,
      hanViet: w.hanviet ?? (await charHanVietReading(w)) ?? hanVietReading(w.traditional, w.pinyinNumbered),
      radicals,
      characterRadicals,
      classifiers: explicitClassifiers,
      displayMeanings: { vi: dictionaryDisplayMeanings(w.meaningVi), en: dictionaryDisplayMeanings(w.meaningEn) },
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
        definitionZh: s.definitionZh,
        grammarPattern: s.grammarPattern,
        source: s.source,
        sourceRef: s.sourceRef,
      })),
      synonyms: w.outgoingRelations.filter((r) => r.kind === "SYNONYM").map(toRelation),
      antonyms: w.outgoingRelations.filter((r) => r.kind === "ANTONYM").map(toRelation),
      distinctions,
      examples: sortTatoebaExamples(examples.map((example) => ({ ...example, textLanguage: "zh-Hans" as const }))),
    },
    characters,
    related: related.map(toSummary),
    compounds,
    alternates: alternates.map(toSummary),
    sameSpelling: sameSpelling.map(toSummary),
    saved,
  };
}
