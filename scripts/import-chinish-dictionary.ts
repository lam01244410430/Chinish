/**
 * Imports the Chinish curated dictionary entries (hanzi, tone-marked pinyin,
 * Vietnamese meaning, Chinese explanation, example, grammar pattern,
 * synonyms/antonyms, classification) into the dictionary DB.
 *
 * Input is a JSON array or NDJSON file (optionally gzipped) of entry objects
 * with the chunk field names: hanzi, pinyin, sheet, nghia_vi_checked,
 * zh_explain, example_zh, example_pinyin, example_vi, grammar, synonyms,
 * antonyms, phan_loai_bo_sung, can_lam_duyet, phan_loai_chinh. Optional
 * `senses` (explicit sense boundaries, list of strings), `traditional`
 * and `hskLevel` fields are honoured when present.
 *
 * Rules (see docs/chinish-dictionary-import.md):
 * - Dry run by default; pass --apply to write. DATABASE_URL must be set
 * explicitly and a non-localhost host is refused without --allow-prod.
 * - Entries flagged in can_lam_duyet are skipped.
 * - Entries are grouped by simplified + converted numbered pinyin; duplicate
 * groups merge into one word with deduplicated senses.
 * - A group matches an existing word by simplified + numbered pinyin (and
 * traditional when the entry carries one). Several candidates (traditional
 * variants sharing simplified + pinyin) are narrowed by Lam's rule
 * (2026-12-13): prefer a candidate with an HSK level, then a candidate
 * whose traditional form equals its simplified form; if still several,
 * the group is ambiguous and skipped, never guessed. Unmatched groups are
 * skipped unless --create-missing is passed.
 * - Sense boundaries are explicit: entry.senses when present (merged
 * glosses keep ';' inside one sense, e.g. 糖水 is one sense while 讨厌
 * is two). Entries without usable senses fall back to a single sense
 * holding the whole meaning; ';' is never split on. The Chinese
 * explanation and grammar pattern attach to the first sense of their
 * entry; the example attaches to that sense.
 * - Word.meaningVi/glossVi/searchVi are synced from the imported senses and
 * classification is merged into Word.pos (existing values are kept).
 * - Synonym/antonym references resolve only when the target hanzi is a
 * unique word; relations are written in both directions. Dangling and
 * ambiguous references are counted, not invented.
 * - Deterministic ids make re-running idempotent: a second run over the
 * same input reports zero changes. Resolved words replace their curated
 * senses; removing other absent own-source rows requires --prune.
 * - Internal bookkeeping source is "chinish"; it is not rendered.
 *
 * Usage:
 * DATABASE_URL=postgresql://... tsx scripts/import-chinish-dictionary.ts \
 * --input entries.ndjson.gz [--apply] [--create-missing] [--prune] \
 * [--allow-prod] [--limit N] [--report report.json]
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { PrismaClient } from "@prisma/client";
import { idOf, keyOf } from "../src/lib/dictionary-identity";
import {
  foldText,
  numberedToMarks,
  pinyinPlain,
  toGlosses,
} from "../src/lib/pinyin";
import { normalizeWordPos } from "../src/lib/pos";

export const SOURCE = "chinish";

export type ChinishEntry = {
  hanzi: string;
  pinyin: string;
  sheet?: string;
  nghia_vi_checked: string;
  senses?: string[];
  zh_explain?: string;
  example_zh?: string;
  example_pinyin?: string;
  example_vi?: string;
  grammar?: string;
  synonyms?: string;
  antonyms?: string;
  phan_loai_bo_sung?: string;
  can_lam_duyet?: string;
  phan_loai_chinh?: string[];
  traditional?: string;
  hskLevel?: number | null;
};

export type ExistingWord = {
  id: string;
  simplified: string;
  traditional: string;
  pinyinNumbered: string;
  hskLevel?: number | null;
  pos: string[];
  meaningVi: string[];
  glossVi: string[];
  searchVi: string;
};

export type ExistingSense = {
  id: string;
  wordId: string;
  ordinal: number;
  pos: string | null;
  meaningVi: string | null;
  definitionZh: string | null;
  grammarPattern: string | null;
  source: string;
};

export type ExistingExample = {
  id: string;
  wordId: string;
  senseId: string | null;
  textZh: string;
  pinyin: string | null;
  translationVi: string | null;
  source: string;
};

export type ExistingRelation = {
  wordId: string;
  kind: string;
  relatedWordId: string;
  source: string;
};

/** Workbook classification label -> canonical stored POS value. */
export const CLASS_TO_POS: Record<string, string> = {
  "Danh từ": "noun",
  "Động từ": "verb",
  "Tính từ": "adjective",
  "Phó từ": "adverb",
  "Thành ngữ": "idiom",
  "Tục ngữ": "proverb",
  "Đại từ": "pronoun",
  "Giới từ": "preposition",
  "Liên từ": "conjunction",
  "Trợ từ": "particle",
  "Lượng từ": "measure word",
  "Số từ": "numeral",
  "Thán từ": "interjection",
  "Từ tượng thanh": "onomatopoeia",
  "Tiền tố": "prefix",
  "Hậu tố": "suffix",
  "Phiên âm": "transliteration",
  "Tên riêng": "proper noun",
};

/** Lowercase free-text label -> workbook class (port of classify_lib.CANON). */
const LABEL_CANON: Record<string, string> = {
  "danh từ": "Danh từ",
  "động từ": "Động từ",
  "tính từ": "Tính từ",
  "phó từ": "Phó từ",
  "trạng từ": "Phó từ",
  "thành ngữ": "Thành ngữ",
  "tục ngữ": "Tục ngữ",
  "đại từ": "Đại từ",
  "giới từ": "Giới từ",
  "liên từ": "Liên từ",
  "trợ từ": "Trợ từ",
  "lượng từ": "Lượng từ",
  "số từ": "Số từ",
  "thán từ": "Thán từ",
  "từ tượng thanh": "Từ tượng thanh",
  "tiền tố": "Tiền tố",
  "hậu tố": "Hậu tố",
  "phiên âm": "Phiên âm",
  "chữ phiên âm": "Phiên âm",
  "tên riêng": "Tên riêng",
};

function splitTopLevel(text: string, separators: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of text) {
    if (ch === "(" || ch === "\uFF08" || ch === "[" || ch === "\u3010")
      depth += 1;
    if (ch === ")" || ch === "\uFF09" || ch === "]" || ch === "\u3011")
      depth = Math.max(0, depth - 1);
    if (depth === 0 && separators.includes(ch)) {
      parts.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  parts.push(current);
  return parts;
}

/**
 * Parse a free-text supplementary classification ("Danh từ; Động từ",
 * "Tên riêng (địa danh)", "phó từ / danh từ (phương ngữ)") into workbook
 * classes. Unparsed tokens (e.g. "cụm động từ", "Chữ Hán") yield nothing.
 * Port of classify-unc/classify_lib.py parse_label.
 */
export function parseSupplementaryClasses(label: string): string[] {
  const classes: string[] = [];
  const tokens = splitTopLevel(label ?? "", "/;,+&").flatMap((part) =>
    part.split(/\s+và\s+/),
  );
  for (const token of tokens) {
    const base = token
      .replace(/\(.*$/, "")
      .replace(/（.*$/, "")
      .trim()
      .replace(/^[–—-]+|[–—-]+$/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ");
    if (!base) continue;
    const head = base.split(/\s*[–—-]\s*/)[0]!;
    let cls: string | null = null;
    if (LABEL_CANON[head]) cls = LABEL_CANON[head]!;
    else if (
      head.startsWith("tên riêng") ||
      head.startsWith("danh từ riêng") ||
      head.startsWith("địa danh") ||
      head === "họ" ||
      head === "tên người" ||
      head === "tên thương hiệu" ||
      head === "thương hiệu"
    )
      cls = "Tên riêng";
    else if (head.startsWith("danh từ")) cls = "Danh từ";
    else if (head.startsWith("động từ")) cls = "Động từ";
    else if (head.startsWith("tính từ")) cls = "Tính từ";
    else if (head.startsWith("thành ngữ")) cls = "Thành ngữ";
    if (cls && !classes.includes(cls)) classes.push(cls);
  }
  return classes;
}

/**
 * Canonical POS values for an entry, primary classification first:
 * phan_loai_chinh for originally-unclassified entries, otherwise the sheet
 * class, then any extra classes named in phan_loai_bo_sung.
 * "Chưa phân loại" contributes nothing (no invented label).
 */
export function entryPosList(entry: ChinishEntry): string[] {
  const classes: string[] = [];
  const primary =
    entry.sheet && entry.sheet !== "Chưa phân loại"
      ? [entry.sheet]
      : (entry.phan_loai_chinh ?? []);
  for (const cls of [
    ...primary,
    ...parseSupplementaryClasses(entry.phan_loai_bo_sung ?? ""),
  ]) {
    if (cls === "Chưa phân loại") continue;
    const pos = CLASS_TO_POS[cls];
    if (pos && !classes.includes(pos)) classes.push(pos);
  }
  return classes;
}

const TONE_MARKS: Record<string, number> = {};
for (const [tone, chars] of [
  [1, "āēīōūǖĀĒĪŌŪǕ"],
  [2, "áéíóúǘÁÉÍÓÚǗ"],
  [3, "ǎěǐǒǔǚǍĚǏǑǓǙ"],
  [4, "àèìòùǜÀÈÌÒÙǛ"],
] as const) {
  for (const ch of chars) TONE_MARKS[ch] = tone;
}
const MARKED_BASE: Record<string, string> = {};
for (const [base, chars] of Object.entries({
  a: "āáǎà",
  e: "ēéěè",
  i: "īíǐì",
  o: "ōóǒò",
  u: "ūúǔù",
  ü: "ǖǘǚǜ",
  A: "ĀÁǍÀ",
  E: "ĒÉĚÈ",
  I: "ĪÍǏÌ",
  O: "ŌÓǑÒ",
  U: "ŪÚǓÙ",
  Ü: "ǕǗǙǛ",
})) {
  for (const ch of chars) MARKED_BASE[ch] = base;
}

/** Split one whitespace token that joins several syllables (bùlì, chénglǐ). */
function splitJoinedSyllables(token: string): string[] {
  const markPositions = [...token].flatMap((ch, i) =>
    TONE_MARKS[ch] ? [i] : [],
  );
  if (markPositions.length <= 1) return [token];
  const boundaries: number[] = [];
  for (let k = 0; k + 1 < markPositions.length; k += 1) {
    const between = token.slice(markPositions[k]! + 1, markPositions[k + 1]!);
    // `between` holds this syllable's coda (vowels, -n/-ng/-r) followed by
    // the next syllable's initial consonants.
    let coda = 0;
    while (coda < between.length && "aeiouüAEIOUÜ".includes(between[coda]!))
      coda += 1;
    const rest = between.slice(coda);
    if (/^ng[^aeiouü]/i.test(rest)) coda += 2;
    else if (/^[nr][^aeiouü]/i.test(rest)) coda += 1;
    boundaries.push(markPositions[k]! + 1 + coda);
  }
  const parts: string[] = [];
  let start = 0;
  for (const boundary of boundaries) {
    parts.push(token.slice(start, boundary));
    start = boundary;
  }
  parts.push(token.slice(start));
  return parts.filter(Boolean);
}

function syllableToNumbered(syllable: string): string {
  if (/\d$/.test(syllable))
    return syllable.replace(/ü/g, "u:").replace(/Ü/g, "U:");
  let tone = 5;
  let body = "";
  for (const ch of syllable) {
    if (TONE_MARKS[ch]) {
      tone = TONE_MARKS[ch]!;
      body += MARKED_BASE[ch]!;
    } else {
      body += ch;
    }
  }
  body = body.replace(/ü/g, "u:").replace(/Ü/g, "U:").replace(/['’]/g, "");
  if (!/[A-Za-z]/.test(body)) return body;
  return `${body}${tone}`;
}

/**
 * Tone-marked pinyin -> CC-CEDICT numbered form ("táng shuǐ" -> "tang2
 * shui3", "Bó nà sī Lǐ" -> "Bo2 na4 si1 Li3", neutral tone -> 5, ü -> u:).
 * Already-numbered syllables (bai3ke4) pass through, split per digit.
 * Case is preserved: Biàn (surname) and biàn stay distinct.
 */
export function marksToNumbered(pinyin: string): string {
  const tokens = pinyin
    .replace(/[,;:，。；：]/g, " ")
    .split(/[\s\-－·]+/)
    .filter(Boolean);
  const syllables: string[] = [];
  for (const token of tokens) {
    if (/\d/.test(token)) {
      syllables.push(...(token.match(/[A-Za-züÜ:]+\d/g) ?? [token]));
    } else {
      syllables.push(...splitJoinedSyllables(token));
    }
  }
  return syllables.map(syllableToNumbered).filter(Boolean).join(" ");
}

/**
 * Explicit sense boundaries for an entry. When entry.senses carries usable
 * strings they are the senses verbatim (trimmed, blanks dropped): a merged
 * gloss keeps its ';' inside one sense (糖水 = 1 sense, 讨厌 = 2). Sense
 * data is not applied to every chunk yet, so entries without usable senses
 * fall back to a single sense holding the whole meaning. ';' is never a
 * sense boundary on its own.
 */
export function entrySenses(
  entry: Pick<ChinishEntry, "nghia_vi_checked" | "senses">,
): string[] {
  if (Array.isArray(entry.senses)) {
    const senses = entry.senses
      .filter((sense): sense is string => typeof sense === "string")
      .map((sense) => sense.trim())
      .filter(Boolean);
    if (senses.length) return senses;
  }
  return [(entry.nghia_vi_checked ?? "").trim()].filter(Boolean);
}

/** Parenthetical class hint inside a sense segment, e.g. "rất (phó từ)". */
function segmentPosHint(segment: string): string | null {
  for (const match of segment.matchAll(/\(([^)]*)\)|（([^）]*)）/g)) {
    const label = (match[1] ?? match[2] ?? "").trim().toLowerCase();
    const cls = LABEL_CANON[label];
    if (cls && CLASS_TO_POS[cls]) return CLASS_TO_POS[cls]!;
  }
  return null;
}

/** Tokenize a free-text synonym/antonym field into hanzi references. */
export function parseRelationRefs(text: string): string[] {
  const withoutNotes = (text ?? "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/（[^）]*）/g, " ");
  const refs = withoutNotes
    .split(/[,，、;；/]+/)
    .map((ref) =>
      ref
        .trim()
        .replace(/[。.]+$/, "")
        .trim(),
    )
    .filter(Boolean);
  return [...new Set(refs)];
}

export type PlannedWordCreate = {
  id: string;
  simplified: string;
  traditional: string;
  pinyinNumbered: string;
  pinyinMarks: string;
  pinyinPlain: string;
  pos: string[];
  meaningVi: string[];
  glossVi: string[];
  searchVi: string;
  hskLevel: number | null;
  source: string;
};

export type PlannedWordUpdate = {
  id: string;
  pos: string[];
  meaningVi: string[];
  glossVi: string[];
  searchVi: string;
  posAdded: string[];
  meaningChanged: boolean;
};

export type PlannedSense = {
  id: string;
  wordId: string;
  ordinal: number;
  pos: string | null;
  meaningVi: string;
  definitionZh: string | null;
  grammarPattern: string | null;
  source: string;
  sourceRef: string;
  action: "create" | "update" | "unchanged";
};

export type PlannedExample = {
  id: string;
  wordId: string;
  senseId: string | null;
  textZh: string;
  pinyin: string | null;
  translationVi: string | null;
  source: string;
  sourceRef: string;
  action: "create" | "update" | "unchanged";
};

export type PlannedRelation = {
  wordId: string;
  kind: "SYNONYM" | "ANTONYM";
  relatedWordId: string;
  source: string;
  sourceRef: string;
  exists: boolean;
};

export type ImportStats = {
  entriesTotal: number;
  skippedFlagged: number;
  duplicateEntriesMerged: number;
  groups: number;
  matchedWords: number;
  createdWords: number;
  unmatchedGroups: number;
  unmatchedEntries: number;
  ambiguousGroups: number;
  ambiguousEntries: number;
  conflicts: number;
  sensesPlanned: number;
  sensesCreated: number;
  sensesUpdated: number;
  sensesUnchanged: number;
  examplesPlanned: number;
  examplesCreated: number;
  examplesUpdated: number;
  examplesUnchanged: number;
  relationsPlanned: number;
  relationsCreated: number;
  relationsAlreadyExisting: number;
  relationRefsTotal: number;
  relationRefsDangling: number;
  relationRefsAmbiguous: number;
  relationRefsSelf: number;
  posWordsFilled: number;
  posValuesAdded: number;
  meaningsUpdated: number;
  wordUpdates: number;
  staleSenses: number;
  staleExamples: number;
  staleRelations: number;
};

export type ImportPlan = {
  wordCreates: PlannedWordCreate[];
  wordUpdates: PlannedWordUpdate[];
  senses: PlannedSense[];
  examples: PlannedExample[];
  relations: PlannedRelation[];
  staleSenseIds: string[];
  replacedSenseIds: string[];
  staleExampleIds: string[];
  staleRelations: ExistingRelation[];
  ambiguous: { hanzi: string; pinyin: string; candidates: number }[];
  unresolvedRefs: {
    hanzi: string;
    kind: string;
    ref: string;
    reason: string;
  }[];
  stats: Record<string, number>;
};

const numberedKey = (simplified: string, pinyinNumbered: string) =>
  `${simplified}\u0000${pinyinNumbered.replace(/\s+/g, "")}`;

type Group = {
  key: string;
  hanzi: string;
  pinyin: string;
  pinyinNumbered: string;
  traditional: string | null;
  entries: ChinishEntry[];
};

/** Narrow several match candidates by Lam's rule; null when still ambiguous. */
export function pickCandidate(
  candidates: ExistingWord[],
): ExistingWord | null {
  if (candidates.length === 1) return candidates[0]!;
  let pool = candidates;
  const withHsk = pool.filter((word) => word.hskLevel != null);
  if (withHsk.length > 0) pool = withHsk;
  if (pool.length === 1) return pool[0]!;
  const sameForm = pool.filter(
    (word) => word.traditional === word.simplified,
  );
  if (sameForm.length > 0) pool = sameForm;
  return pool.length === 1 ? pool[0]! : null;
}

export function planImport(
  entries: ChinishEntry[],
  existing: {
    words: ExistingWord[];
    senses: ExistingSense[];
    examples: ExistingExample[];
    relations: ExistingRelation[];
    maxOrdinalByWord: Map<string, number>;
  },
  options: { createMissing: boolean; limit?: number },
): ImportPlan {
  const limit = options.limit ?? 0;
  const truncated = limit > 0 && limit < entries.length;
  if (truncated) entries = entries.slice(0, limit);
  const stats: ImportStats = {
    entriesTotal: entries.length,
    skippedFlagged: 0,
    duplicateEntriesMerged: 0,
    groups: 0,
    matchedWords: 0,
    createdWords: 0,
    unmatchedGroups: 0,
    unmatchedEntries: 0,
    ambiguousGroups: 0,
    ambiguousEntries: 0,
    conflicts: 0,
    sensesPlanned: 0,
    sensesCreated: 0,
    sensesUpdated: 0,
    sensesUnchanged: 0,
    examplesPlanned: 0,
    examplesCreated: 0,
    examplesUpdated: 0,
    examplesUnchanged: 0,
    relationsPlanned: 0,
    relationsCreated: 0,
    relationsAlreadyExisting: 0,
    relationRefsTotal: 0,
    relationRefsDangling: 0,
    relationRefsAmbiguous: 0,
    relationRefsSelf: 0,
    posWordsFilled: 0,
    posValuesAdded: 0,
    meaningsUpdated: 0,
    wordUpdates: 0,
    staleSenses: 0,
    staleExamples: 0,
    staleRelations: 0,
  };

  // 1. Group entries by simplified + numbered pinyin (case-sensitive).
  const groups = new Map<string, Group>();
  for (const entry of entries) {
    if ((entry.can_lam_duyet ?? "").trim()) {
      stats.skippedFlagged += 1;
      continue;
    }
    const pinyinNumbered = marksToNumbered(entry.pinyin);
    const key = numberedKey(entry.hanzi, pinyinNumbered);
    const group = groups.get(key);
    if (group) {
      group.entries.push(entry);
      if (!group.traditional && entry.traditional)
        group.traditional = entry.traditional;
      stats.duplicateEntriesMerged += 1;
    } else {
      groups.set(key, {
        key,
        hanzi: entry.hanzi,
        pinyin: entry.pinyin,
        pinyinNumbered,
        traditional: entry.traditional ?? null,
        entries: [entry],
      });
    }
  }
  stats.groups = groups.size;

  // 2. Resolve each group to an existing word, a word to create, or a skip.
  const wordsByNumbered = new Map<string, ExistingWord[]>();
  const wordsByNumberedLower = new Map<string, ExistingWord[]>();
  const wordById = new Map<string, ExistingWord>();
  for (const word of existing.words) {
    wordById.set(word.id, word);
    const key = numberedKey(word.simplified, word.pinyinNumbered);
    wordsByNumbered.set(key, [...(wordsByNumbered.get(key) ?? []), word]);
    const lowerKey = key.toLowerCase();
    wordsByNumberedLower.set(lowerKey, [
      ...(wordsByNumberedLower.get(lowerKey) ?? []),
      word,
    ]);
  }

  type Resolved = {
    group: Group;
    wordId: string;
    existingWord: ExistingWord | null;
  };
  const resolvedByWordId = new Map<string, Resolved[]>();
  const ambiguous: ImportPlan["ambiguous"] = [];
  const wordCreates: PlannedWordCreate[] = [];
  const createById = new Map<string, PlannedWordCreate>();

  for (const group of groups.values()) {
    let candidates = wordsByNumbered.get(group.key) ?? [];
    if (candidates.length === 0) {
      // Sentence-initial/proper-noun capitalisation may differ from the DB.
      candidates = wordsByNumberedLower.get(group.key.toLowerCase()) ?? [];
    }
    if (group.traditional) {
      candidates = candidates.filter(
        (word) => word.traditional === group.traditional,
      );
    }
    if (candidates.length > 1) {
      const picked = pickCandidate(candidates);
      if (picked) candidates = [picked];
    }
    if (candidates.length > 1) {
      stats.ambiguousGroups += 1;
      stats.ambiguousEntries += group.entries.length;
      ambiguous.push({
        hanzi: group.hanzi,
        pinyin: group.pinyin,
        candidates: candidates.length,
      });
      continue;
    }
    if (candidates.length === 1) {
      const word = candidates[0]!;
      resolvedByWordId.set(word.id, [
        ...(resolvedByWordId.get(word.id) ?? []),
        { group, wordId: word.id, existingWord: word },
      ]);
      continue;
    }
    if (!options.createMissing) {
      stats.unmatchedGroups += 1;
      stats.unmatchedEntries += group.entries.length;
      continue;
    }
    const traditional = group.traditional ?? group.hanzi;
    const id = idOf(
      keyOf({
        trad: traditional,
        simp: group.hanzi,
        pinyin: group.pinyinNumbered,
      }),
    );
    const collision = wordById.get(id);
    if (collision) {
      stats.conflicts += 1;
      continue;
    }
    if (!createById.has(id)) {
      const create: PlannedWordCreate = {
        id,
        simplified: group.hanzi,
        traditional,
        pinyinNumbered: group.pinyinNumbered,
        pinyinMarks:
          group.pinyin.trim() || numberedToMarks(group.pinyinNumbered),
        pinyinPlain: pinyinPlain(group.pinyinNumbered),
        pos: [],
        meaningVi: [],
        glossVi: [],
        searchVi: "",
        hskLevel:
          group.entries.find((entry) => entry.hskLevel != null)?.hskLevel ??
          null,
        source: SOURCE,
      };
      createById.set(id, create);
      wordCreates.push(create);
    }
    resolvedByWordId.set(id, [
      ...(resolvedByWordId.get(id) ?? []),
      { group, wordId: id, existingWord: null },
    ]);
  }
  stats.createdWords = wordCreates.length;
  stats.matchedWords = [...resolvedByWordId.values()].filter(
    (list) => list[0]!.existingWord,
  ).length;

  // Final word index by simplified form, for relation target resolution.
  const finalWordsBySimplified = new Map<string, string[]>();
  for (const word of existing.words) {
    finalWordsBySimplified.set(word.simplified, [
      ...(finalWordsBySimplified.get(word.simplified) ?? []),
      word.id,
    ]);
  }
  for (const create of wordCreates) {
    finalWordsBySimplified.set(create.simplified, [
      ...(finalWordsBySimplified.get(create.simplified) ?? []),
      create.id,
    ]);
  }

  const existingSenseById = new Map(
    existing.senses.map((sense) => [sense.id, sense]),
  );
  const existingExampleById = new Map(
    existing.examples.map((example) => [example.id, example]),
  );
  const existingRelationKeys = new Set(
    existing.relations.map(
      (relation) =>
        `${relation.wordId}|${relation.kind}|${relation.relatedWordId}`,
    ),
  );

  const wordUpdates: PlannedWordUpdate[] = [];
  const senses: PlannedSense[] = [];
  const examples: PlannedExample[] = [];
  const relations: PlannedRelation[] = [];
  const relationKeys = new Set<string>();
  const unresolvedRefs: ImportPlan["unresolvedRefs"] = [];
  const plannedSenseIds = new Set<string>();
  const plannedExampleIds = new Set<string>();

  // 3. Per resolved word: senses, examples, word-level sync, relations.
  for (const [wordId, resolvedList] of resolvedByWordId) {
    const existingWord = resolvedList[0]!.existingWord;
    const wordPos: string[] = [];
    const senseOrder: PlannedSense[] = [];
    const senseByKey = new Map<string, PlannedSense>();
    let nextOrdinal = (existing.maxOrdinalByWord.get(wordId) ?? 0) + 1;

    for (const { group } of resolvedList) {
      const sourceRef = `${group.hanzi}[${group.pinyinNumbered}]`;
      for (const entry of group.entries) {
        const classes = entryPosList(entry);
        for (const pos of classes)
          if (!wordPos.includes(pos)) wordPos.push(pos);
        const segments = entrySenses(entry);
        let firstSense: PlannedSense | null = null;
        segments.forEach((segment, index) => {
          const hint = segmentPosHint(segment);
          let pos: string | null;
          if (hint) pos = hint;
          else if (classes.length === 1) pos = classes[0]!;
          else if (classes.length > 1 && segments.length === classes.length)
            pos = classes[index]!;
          else pos = classes[0] ?? null;
          if (pos && !wordPos.includes(pos)) wordPos.push(pos);
          const senseKey = `${pos ?? ""}\u0000${segment}`;
          let sense = senseByKey.get(senseKey);
          if (!sense) {
            const id = idOf(`chinish-sense:${wordId}:${pos ?? ""}:${segment}`);
            const prior = existingSenseById.get(id);
            if (prior && (prior.wordId !== wordId || prior.source !== SOURCE)) {
              stats.conflicts += 1;
              return;
            }
            sense = {
              id,
              wordId,
              ordinal: prior ? prior.ordinal : nextOrdinal++,
              pos,
              meaningVi: segment,
              definitionZh: null,
              grammarPattern: null,
              source: SOURCE,
              sourceRef,
              action: prior ? "unchanged" : "create",
            };
            senseByKey.set(senseKey, sense);
            senseOrder.push(sense);
          }
          if (index === 0) {
            if (!sense.definitionZh && (entry.zh_explain ?? "").trim()) {
              sense.definitionZh = entry.zh_explain!.trim();
            }
            if (!sense.grammarPattern && (entry.grammar ?? "").trim()) {
              sense.grammarPattern = entry.grammar!.trim();
            }
            firstSense = sense;
          }
        });

        if ((entry.example_zh ?? "").trim()) {
          const textZh = entry.example_zh!.trim();
          const id = idOf(`chinish-example:${wordId}:${textZh}`);
          if (!plannedExampleIds.has(id)) {
            const prior = existingExampleById.get(id);
            if (prior && (prior.wordId !== wordId || prior.source !== SOURCE)) {
              stats.conflicts += 1;
            } else {
              plannedExampleIds.add(id);
              const example: PlannedExample = {
                id,
                wordId,
                senseId: firstSense ? (firstSense as PlannedSense).id : null,
                textZh,
                pinyin: (entry.example_pinyin ?? "").trim() || null,
                translationVi: (entry.example_vi ?? "").trim() || null,
                source: SOURCE,
                sourceRef,
                action: prior ? "unchanged" : "create",
              };
              if (
                prior &&
                (prior.senseId !== example.senseId ||
                  prior.pinyin !== example.pinyin ||
                  prior.translationVi !== example.translationVi)
              ) {
                example.action = "update";
              }
              examples.push(example);
            }
          }
        }

        for (const [kind, text] of [
          ["SYNONYM", entry.synonyms],
          ["ANTONYM", entry.antonyms],
        ] as const) {
          for (const ref of parseRelationRefs(text ?? "")) {
            stats.relationRefsTotal += 1;
            const targets = finalWordsBySimplified.get(ref) ?? [];
            if (
              ref === group.hanzi ||
              (targets.length === 1 && targets[0] === wordId)
            ) {
              stats.relationRefsSelf += 1;
              continue;
            }
            if (targets.length === 0) {
              stats.relationRefsDangling += 1;
              if (unresolvedRefs.length < 1000) {
                unresolvedRefs.push({
                  hanzi: group.hanzi,
                  kind,
                  ref,
                  reason: "dangling",
                });
              }
              continue;
            }
            if (targets.length > 1) {
              stats.relationRefsAmbiguous += 1;
              if (unresolvedRefs.length < 1000) {
                unresolvedRefs.push({
                  hanzi: group.hanzi,
                  kind,
                  ref,
                  reason: "ambiguous",
                });
              }
              continue;
            }
            const targetId = targets[0]!;
            for (const [from, to] of [
              [wordId, targetId],
              [targetId, wordId],
            ] as const) {
              const relationKey = `${from}|${kind}|${to}`;
              if (relationKeys.has(relationKey)) continue;
              relationKeys.add(relationKey);
              relations.push({
                wordId: from,
                kind,
                relatedWordId: to,
                source: SOURCE,
                sourceRef,
                exists: existingRelationKeys.has(relationKey),
              });
            }
          }
        }
      }
    }

    for (const sense of senseOrder) {
      const prior = existingSenseById.get(sense.id);
      if (
        prior &&
        sense.action === "unchanged" &&
        (prior.pos !== sense.pos ||
          prior.meaningVi !== sense.meaningVi ||
          prior.definitionZh !== sense.definitionZh ||
          prior.grammarPattern !== sense.grammarPattern)
      ) {
        sense.action = "update";
      }
      plannedSenseIds.add(sense.id);
      senses.push(sense);
    }

    const meaningVi = [...new Set(senseOrder.map((sense) => sense.meaningVi))];
    const glossVi = toGlosses(meaningVi);
    const searchVi = foldText(meaningVi.join(" | "));

    const create = createById.get(wordId);
    if (create) {
      create.pos = wordPos;
      create.meaningVi = meaningVi;
      create.glossVi = glossVi;
      create.searchVi = searchVi;
      if (wordPos.length) stats.posWordsFilled += 1;
      stats.posValuesAdded += wordPos.length;
    } else if (existingWord) {
      const existingNormalized = new Set(
        existingWord.pos.map((pos) => normalizeWordPos(pos)),
      );
      const posAdded = wordPos.filter((pos) => !existingNormalized.has(pos));
      const pos = [...existingWord.pos, ...posAdded];
      const meaningChanged =
        JSON.stringify(existingWord.meaningVi) !== JSON.stringify(meaningVi);
      const changed =
        posAdded.length > 0 ||
        meaningChanged ||
        JSON.stringify(existingWord.glossVi) !== JSON.stringify(glossVi) ||
        existingWord.searchVi !== searchVi;
      if (posAdded.length) stats.posWordsFilled += 1;
      stats.posValuesAdded += posAdded.length;
      if (meaningChanged) stats.meaningsUpdated += 1;
      if (changed) {
        wordUpdates.push({
          id: wordId,
          pos,
          meaningVi,
          glossVi,
          searchVi,
          posAdded,
          meaningChanged,
        });
      }
    }
  }

  stats.sensesPlanned = senses.length;
  stats.sensesCreated = senses.filter(
    (sense) => sense.action === "create",
  ).length;
  stats.sensesUpdated = senses.filter(
    (sense) => sense.action === "update",
  ).length;
  stats.sensesUnchanged = senses.filter(
    (sense) => sense.action === "unchanged",
  ).length;
  stats.examplesPlanned = examples.length;
  stats.examplesCreated = examples.filter(
    (example) => example.action === "create",
  ).length;
  stats.examplesUpdated = examples.filter(
    (example) => example.action === "update",
  ).length;
  stats.examplesUnchanged = examples.filter(
    (example) => example.action === "unchanged",
  ).length;
  stats.relationsPlanned = relations.length;
  stats.relationsCreated = relations.filter(
    (relation) => !relation.exists,
  ).length;
  stats.relationsAlreadyExisting = relations.filter(
    (relation) => relation.exists,
  ).length;
  stats.wordUpdates = wordUpdates.length;

  const staleSenses = existing.senses.filter(
    (sense) => sense.source === SOURCE && !plannedSenseIds.has(sense.id),
  );
  const staleSenseIds = staleSenses.map((sense) => sense.id);
  const replacedSenseIds = truncated ? [] : staleSenses
    .filter((sense) => resolvedByWordId.has(sense.wordId))
    .map((sense) => sense.id);
  const staleExampleIds = existing.examples
    .filter(
      (example) =>
        example.source === SOURCE && !plannedExampleIds.has(example.id),
    )
    .map((example) => example.id);
  const staleRelations = existing.relations.filter(
    (relation) =>
      relation.source === SOURCE &&
      !relationKeys.has(
        `${relation.wordId}|${relation.kind}|${relation.relatedWordId}`,
      ),
  );
  stats.staleSenses = staleSenseIds.length;
  stats.staleExamples = staleExampleIds.length;
  stats.staleRelations = staleRelations.length;

  return {
    wordCreates,
    wordUpdates,
    senses,
    examples,
    relations,
    staleSenseIds,
    replacedSenseIds,
    staleExampleIds,
    staleRelations,
    ambiguous,
    unresolvedRefs,
    stats,
  };
}

export function readEntries(inputPath: string): ChinishEntry[] {
  const raw = readFileSync(inputPath);
  const text = (raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw).toString("utf8");
  const trimmed = text.trim();
  if (trimmed.startsWith("[")) return JSON.parse(trimmed) as ChinishEntry[];
  return trimmed
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as ChinishEntry);
}

function argValue(name: string): string | null {
  const index = process.argv.indexOf(name);
  return index >= 0 ? (process.argv[index + 1] ?? null) : null;
}

async function main() {
  const apply = process.argv.includes("--apply");
  const allowProd = process.argv.includes("--allow-prod");
  const createMissing = process.argv.includes("--create-missing");
  const prune = process.argv.includes("--prune");
  const input = argValue("--input");
  const reportPath = argValue("--report");
  const limit = Number(argValue("--limit") ?? "0") || 0;
  if (!input)
    throw new Error("--input <entries.json|entries.ndjson[.gz]> is required.");
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL must be set explicitly (refusing to fall back to.env).",
    );
  }
  const host = new URL(databaseUrl).hostname;
  const isLocal = host === "localhost" || host === "127.0.0.1";
  if (!isLocal && !allowProd) {
    throw new Error(
      `Refusing to use non-local database host "${host}" without --allow-prod.`,
    );
  }

  const entries = readEntries(input);
  if (prune && limit > 0 && limit < entries.length) {
    throw new Error("Cannot use --prune when --limit truncates the input.");
  }

  const prisma = new PrismaClient();
  try {
    const [words, senses, examples, relations, ordinalGroups] =
      await Promise.all([
        prisma.word.findMany({
          select: {
            id: true,
            simplified: true,
            traditional: true,
            pinyinNumbered: true,
            hskLevel: true,
            pos: true,
            meaningVi: true,
            glossVi: true,
            searchVi: true,
          },
        }),
        prisma.wordSense.findMany({
          select: {
            id: true,
            wordId: true,
            ordinal: true,
            pos: true,
            meaningVi: true,
            definitionZh: true,
            grammarPattern: true,
            source: true,
          },
        }),
        prisma.example.findMany({
          select: {
            id: true,
            wordId: true,
            senseId: true,
            textZh: true,
            pinyin: true,
            translationVi: true,
            source: true,
          },
        }),
        prisma.wordRelation.findMany({
          select: {
            wordId: true,
            kind: true,
            relatedWordId: true,
            source: true,
          },
        }),
        prisma.wordSense.groupBy({ by: ["wordId"], _max: { ordinal: true } }),
      ]);
    const maxOrdinalByWord = new Map(
      ordinalGroups.map((group) => [group.wordId, group._max.ordinal ?? 0]),
    );
    const plan = planImport(
      entries,
      { words, senses, examples, relations, maxOrdinalByWord },
      { createMissing, limit },
    );
    const summary = {
      databaseHost: host,
      dryRun: !apply,
      createMissing,
      prune,
      sensesToRemove: (prune ? plan.staleSenseIds : plan.replacedSenseIds).length,
      dictionaryWordsBefore: words.length,
      ...plan.stats,
      ambiguousSample: plan.ambiguous.slice(0, 20),
    };
    console.log(JSON.stringify(summary, null, 2));
    if (reportPath) {
      writeFileSync(
        reportPath,
        JSON.stringify(
          {
            ...summary,
            ambiguous: plan.ambiguous,
            unresolvedRefs: plan.unresolvedRefs,
          },
          null,
          2,
        ),
      );
    }
    if (!apply) {
      console.log("Dry run: no writes. Pass --apply to write.");
      return;
    }

    const batch = 1000;
    let wordsCreated = 0;
    for (let i = 0; i < plan.wordCreates.length; i += batch) {
      const result = await prisma.word.createMany({
        data: plan.wordCreates.slice(i, i + batch).map((word) => ({
          ...word,
          meaningEn: [],
          glossEn: [],
          searchEn: "",
        })),
        skipDuplicates: true,
      });
      wordsCreated += result.count;
    }

    let wordsUpdated = 0;
    for (let i = 0; i < plan.wordUpdates.length; i += batch) {
      const chunk = plan.wordUpdates.slice(i, i + batch).map((update) => ({
        id: update.id,
        pos: update.pos,
        meaning_vi: update.meaningVi,
        gloss_vi: update.glossVi,
        search_vi: update.searchVi,
      }));
      wordsUpdated += await prisma.$executeRaw`
UPDATE "word" AS w
SET "pos" = r.pos, "meaning_vi" = r.meaning_vi,
"gloss_vi" = r.gloss_vi, "search_vi" = r.search_vi
FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb)
AS r(id text, pos text[], meaning_vi text[], gloss_vi text[], search_vi text)
WHERE w.id = r.id`;
    }

    let sensesCreated = 0;
    const senseCreates = plan.senses.filter(
      (sense) => sense.action === "create",
    );
    for (let i = 0; i < senseCreates.length; i += batch) {
      const result = await prisma.wordSense.createMany({
        data: senseCreates
          .slice(i, i + batch)
          .map(({ action: _action, ...sense }) => sense),
        skipDuplicates: true,
      });
      sensesCreated += result.count;
    }
    let sensesUpdated = 0;
    for (const sense of plan.senses.filter(
      (item) => item.action === "update",
    )) {
      await prisma.wordSense.update({
        where: { id: sense.id },
        data: {
          pos: sense.pos,
          meaningVi: sense.meaningVi,
          definitionZh: sense.definitionZh,
          grammarPattern: sense.grammarPattern,
        },
      });
      sensesUpdated += 1;
    }

    let examplesCreated = 0;
    const exampleCreates = plan.examples.filter(
      (example) => example.action === "create",
    );
    for (let i = 0; i < exampleCreates.length; i += batch) {
      const result = await prisma.example.createMany({
        data: exampleCreates
          .slice(i, i + batch)
          .map(({ action: _action, ...example }) => ({
            ...example,
            translationEn: null,
          })),
        skipDuplicates: true,
      });
      examplesCreated += result.count;
    }
    let examplesUpdated = 0;
    for (const example of plan.examples.filter(
      (item) => item.action === "update",
    )) {
      await prisma.example.update({
        where: { id: example.id },
        data: {
          senseId: example.senseId,
          pinyin: example.pinyin,
          translationVi: example.translationVi,
        },
      });
      examplesUpdated += 1;
    }

    let relationsCreated = 0;
    const relationCreates = plan.relations.filter(
      (relation) => !relation.exists,
    );
    for (let i = 0; i < relationCreates.length; i += batch) {
      const result = await prisma.wordRelation.createMany({
        data: relationCreates
          .slice(i, i + batch)
          .map(({ exists: _exists, ...relation }) => relation),
        skipDuplicates: true,
      });
      relationsCreated += result.count;
    }

    let pruned = { senses: 0, examples: 0, relations: 0 };
    if (prune) {
      // Examples first: the composite sense FK is ON DELETE NO ACTION.
      const exampleResult = await prisma.example.deleteMany({
        where: { id: { in: plan.staleExampleIds }, source: SOURCE },
      });
      let relationCount = 0;
      for (const relation of plan.staleRelations) {
        const result = await prisma.wordRelation.deleteMany({
          where: {
            wordId: relation.wordId,
            kind: relation.kind as "SYNONYM" | "ANTONYM",
            relatedWordId: relation.relatedWordId,
            source: SOURCE,
          },
        });
        relationCount += result.count;
      }
      pruned = {
        senses: 0,
        examples: exampleResult.count,
        relations: relationCount,
      };
    }

    let sensesRemoved = 0;
    const senseIdsToRemove = prune ? plan.staleSenseIds : plan.replacedSenseIds;
    for (let i = 0; i < senseIdsToRemove.length; i += batch) {
      const ids = senseIdsToRemove.slice(i, i + batch);
      const [, removed] = await prisma.$transaction([
        prisma.example.updateMany({
          where: { senseId: { in: ids } },
          data: { senseId: null },
        }),
        prisma.wordSense.deleteMany({ where: { id: { in: ids }, source: SOURCE } }),
      ]);
      sensesRemoved += removed.count;
    }
    if (prune) pruned.senses = sensesRemoved;

    console.log(
      JSON.stringify(
        {
          applied: true,
          wordsCreated,
          wordsUpdated,
          sensesCreated,
          sensesUpdated,
          sensesRemoved,
          examplesCreated,
          examplesUpdated,
          relationsCreated,
          pruned,
        },
        null,
        2,
      ),
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
