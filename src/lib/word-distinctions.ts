/**
 * Shared logic for near-synonym distinctions ("Phân biệt A ⇄ B").
 *
 * A distinction belongs to one unordered word pair and is stored
 * canonically (wordAId < wordBId; aNote describes wordAId, bNote
 * wordBId), so importing the same pair in either direction updates the
 * same row. Readers orient a row for the word being viewed, which always
 * comes first in the UI.
 */

export type DistinctionRow = {
  id: string;
  wordAId: string;
  wordBId: string;
  same: string | null;
  aNote: string | null;
  bNote: string | null;
  source: string;
  ordinal: number;
};

/** A word reference in the external import file. */
export type DistinctionWordRef =
  | string
  | {
      id?: string;
      simplified?: string;
      traditional?: string;
      pinyinNumbered?: string;
      pinyin?: string;
    };

export type DistinctionInput = {
  wordA?: DistinctionWordRef;
  wordB?: DistinctionWordRef;
  a?: DistinctionWordRef;
  b?: DistinctionWordRef;
  wordAId?: string;
  wordBId?: string;
  same?: string | null;
  aNote?: string | null;
  bNote?: string | null;
  noteA?: string | null;
  noteB?: string | null;
  source?: string | null;
  ordinal?: number | null;
};

export type DictionaryWordRefRow = {
  id: string;
  simplified: string;
  traditional: string;
  pinyinNumbered: string;
  hskLevel?: number | null;
};

export type PlannedDistinction = Omit<DistinctionRow, "id"> & {
  /** How the planned row compares with what is already stored. */
  state: "create" | "update" | "alreadySame";
};

export type DistinctionImportPlan = {
  planned: PlannedDistinction[];
  skipped: { index: number; reason: string }[];
  counts: {
    input: number;
    planned: number;
    create: number;
    update: number;
    alreadySame: number;
    skipped: number;
    unmatched: number;
    ambiguous: number;
    duplicate: number;
    empty: number;
    selfPair: number;
  };
};

const clean = (value: string | null | undefined): string | null => {
  const text = value?.trim();
  return text ? text : null;
};

/** Canonical stored form: smaller word id first, notes swapped with it. */
export function canonicalDistinction<T extends Omit<DistinctionRow, "id">>(row: T): T {
  if (row.wordAId < row.wordBId) return row;
  return {
    ...row,
    wordAId: row.wordBId,
    wordBId: row.wordAId,
    aNote: row.bNote,
    bNote: row.aNote,
  };
}

/**
 * Orient a stored row for the word being viewed: that word's note is
 * `currentNote`, the paired word is `otherId`/`otherNote`.
 */
export function orientDistinction(row: DistinctionRow, currentWordId: string) {
  const currentIsA = row.wordAId === currentWordId;
  return {
    id: row.id,
    ordinal: row.ordinal,
    otherId: currentIsA ? row.wordBId : row.wordAId,
    same: clean(row.same),
    currentNote: clean(currentIsA ? row.aNote : row.bNote),
    otherNote: clean(currentIsA ? row.bNote : row.aNote),
  };
}

const pinyinKey = (value: string) => value.toLowerCase().replace(/[\s'-]/g, "");

/**
 * Resolve one import reference to exactly one dictionary word. A bare
 * string is a hanzi spelling (simplified or traditional); an object may
 * pin the entry with id, traditional and/or numbered pinyin. Ambiguous
 * spellings use Lam's approved tie-break (same as the dictionary
 * import): exact simplified match, then the candidate with an HSK level,
 * then traditional == simplified; still tied resolves to null with
 * reason "ambiguous" — never guessed beyond that rule.
 */
export function resolveDistinctionWord(
  ref: DistinctionWordRef | undefined,
  words: readonly DictionaryWordRefRow[],
): { word: DictionaryWordRefRow } | { word: null; reason: "unmatched" | "ambiguous" } {
  if (ref === undefined || (typeof ref === "string" && !ref.trim())) {
    return { word: null, reason: "unmatched" };
  }
  if (typeof ref === "object" && ref.id) {
    const word = words.find((candidate) => candidate.id === ref.id);
    return word ? { word } : { word: null, reason: "unmatched" };
  }
  const spelling = typeof ref === "string" ? ref.trim() : ref.simplified?.trim() || ref.traditional?.trim();
  if (!spelling) return { word: null, reason: "unmatched" };
  let candidates = words.filter(
    (word) => word.simplified === spelling || word.traditional === spelling,
  );
  if (typeof ref === "object") {
    if (ref.simplified) candidates = candidates.filter((word) => word.simplified === ref.simplified);
    if (ref.traditional) candidates = candidates.filter((word) => word.traditional === ref.traditional);
    const pinyin = ref.pinyinNumbered ?? ref.pinyin;
    if (pinyin) {
      candidates = candidates.filter((word) => pinyinKey(word.pinyinNumbered) === pinyinKey(pinyin));
    }
  }
  if (candidates.length > 1) {
    const exact = candidates.filter((word) => word.simplified === spelling);
    if (exact.length) candidates = exact;
  }
  if (candidates.length > 1) {
    const hsk = candidates.filter((word) => word.hskLevel != null);
    if (hsk.length === 1) candidates = hsk;
    else if (hsk.length > 1) {
      const lowest = Math.min(...hsk.map((word) => word.hskLevel!));
      const best = hsk.filter((word) => word.hskLevel === lowest);
      if (best.length === 1) candidates = best;
    }
  }
  if (candidates.length > 1) {
    const sameForm = candidates.filter((word) => word.traditional === word.simplified);
    if (sameForm.length === 1) candidates = sameForm;
  }
  if (candidates.length === 1) return { word: candidates[0]! };
  return { word: null, reason: candidates.length > 1 ? "ambiguous" : "unmatched" };
}

/**
 * Plan an import: resolve both words, canonicalise the pair, drop
 * duplicates/empties/self-pairs with a recorded reason, and classify each
 * surviving row against the stored rows so a dry run reports exactly what
 * an apply would create, update or leave alone.
 */
export function planDistinctionImport(
  entries: readonly DistinctionInput[],
  words: readonly DictionaryWordRefRow[],
  existing: readonly Omit<DistinctionRow, "id">[],
  defaultSource: string,
): DistinctionImportPlan {
  const existingByPair = new Map(
    existing.map((row) => [`${row.wordAId}|${row.wordBId}`, row]),
  );
  const seen = new Set<string>();
  const planned: PlannedDistinction[] = [];
  const skipped: DistinctionImportPlan["skipped"] = [];
  const counts: DistinctionImportPlan["counts"] = {
    input: entries.length, planned: 0, create: 0, update: 0, alreadySame: 0,
    skipped: 0, unmatched: 0, ambiguous: 0, duplicate: 0, empty: 0, selfPair: 0,
  };
  const skip = (index: number, reason: string, bucket: keyof typeof counts) => {
    skipped.push({ index, reason });
    counts.skipped += 1;
    counts[bucket] += 1;
  };

  entries.forEach((entry, index) => {
    const refA = entry.wordAId ?? entry.wordA ?? entry.a;
    const refB = entry.wordBId ?? entry.wordB ?? entry.b;
    const a = resolveDistinctionWord(
      typeof refA === "string" && entry.wordAId ? { id: refA } : refA,
      words,
    );
    const b = resolveDistinctionWord(
      typeof refB === "string" && entry.wordBId ? { id: refB } : refB,
      words,
    );
    if (!a.word || !b.word) {
      const reason = !a.word && a.reason === "ambiguous" || !b.word && b.reason === "ambiguous"
        ? "ambiguous" : "unmatched";
      skip(index, `${reason} word reference`, reason);
      return;
    }
    if (a.word.id === b.word.id) {
      skip(index, "both sides resolve to the same word", "selfPair");
      return;
    }
    const row = canonicalDistinction({
      wordAId: a.word.id,
      wordBId: b.word.id,
      same: clean(entry.same),
      aNote: clean(entry.aNote ?? entry.noteA),
      bNote: clean(entry.bNote ?? entry.noteB),
      source: clean(entry.source) ?? defaultSource,
      ordinal: entry.ordinal ?? index,
    });
    if (!row.same && !row.aNote && !row.bNote) {
      skip(index, "same, aNote and bNote are all empty", "empty");
      return;
    }
    const pair = `${row.wordAId}|${row.wordBId}`;
    if (seen.has(pair)) {
      skip(index, "pair already listed earlier in the file", "duplicate");
      return;
    }
    seen.add(pair);
    const stored = existingByPair.get(pair);
    const state = !stored
      ? "create"
      : stored.same === row.same && stored.aNote === row.aNote && stored.bNote === row.bNote
          && stored.source === row.source && stored.ordinal === row.ordinal
        ? "alreadySame"
        : "update";
    counts[state] += 1;
    planned.push({ ...row, state });
  });

  counts.planned = planned.length;
  planned.sort((x, y) => x.ordinal - y.ordinal || (x.wordAId < y.wordAId ? -1 : 1));
  return { planned, skipped, counts };
}
