/**
 * Pure planning logic for the Hán Việt seed (scripts/seed-hanviet.ts).
 *
 * The seed input is external JSON that is never committed to the repo:
 *   words.json: [{ hanzi, pinyin, traditional, hanviet, status, hsk }]
 *   chars.json: [{ char, traditional, hanviet[], hanviet_by_pinyin{}, status, ... }]
 *
 * `status` is an internal certainty label (certain | rule-inferred |
 * provisional). It is stored only on char_hanviet rows for moderation and
 * must never be rendered on the product UI. Internal audit fields in the
 * input (e.g. derivation notes) are stripped by the caller and never
 * reach the database or any DTO.
 */

export const HANVIET_STATUSES = ["certain", "rule-inferred", "provisional"] as const;
export type HanVietStatus = (typeof HANVIET_STATUSES)[number];

export type SeedWordInput = {
  hanzi: string;
  pinyin: string;
  traditional: string | null;
  hanviet: string;
  status: HanVietStatus;
  hsk: number | string | null;
};

export type SeedCharInput = {
  char: string;
  traditional: string | null;
  hanviet: string[];
  hanviet_by_pinyin: Record<string, string>;
  status: HanVietStatus;
};

export type DbWord = {
  id: string;
  simplified: string;
  traditional: string;
  pinyinMarks: string;
  pinyinNumbered: string;
  hskLevel: number | null;
  hanviet: string | null;
};

export type CharHanVietRow = {
  char: string;
  pinyin: string;
  hanviet: string;
  kind: "pinyin" | "general";
  status: HanVietStatus;
  source: string;
};

export type PlannedWordUpdate = {
  wordId: string;
  simplified: string;
  hanviet: string;
  status: HanVietStatus;
  alreadySame: boolean;
};

export type WordPlan = {
  planned: PlannedWordUpdate[];
  counts: {
    input: number;
    matchedInputs: number;
    unmatched: number;
    pinyinMismatch: number;
    ambiguousSkipped: number;
    ambiguousCandidate: number;
    ambiguousConflict: number;
    protectedSkipped: number;
    plannedWords: number;
    toUpdate: number;
    alreadySame: number;
  };
};

/** Internal source marker for seeded char rows; admin edits use "admin". */
export const HANVIET_SEED_SOURCE = "internal";

/** True only for loopback database hosts. Anything else needs --allow-prod. */
export function isLocalDatabaseUrl(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  } catch {
    return false;
  }
}

/** Comparison key for pinyin: case, spacing and separators ignored. */
export function normalizePinyinKey(pinyin: string): string {
  return pinyin.toLowerCase().normalize("NFC").replace(/[\s\-'’·.,]/g, "");
}

/** Tone-insensitive key, used only to narrow candidates, never to widen. */
function plainPinyinKey(pinyin: string): string {
  return normalizePinyinKey(pinyin)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ü/g, "u")
    .replace(/[1-5]/g, "");
}

export function hskRank(hsk: number | string | null | undefined): number | null {
  if (typeof hsk === "number" && Number.isFinite(hsk)) return hsk;
  if (typeof hsk === "string") {
    const match = hsk.match(/\d+/);
    if (match) return Number(match[0]);
  }
  return null;
}

/**
 * Expands chars.json into char_hanviet rows: one row per (char, pinyin)
 * reading, or a single "general" row (pinyin "") when the char has no
 * pinyin-keyed reading. Only the reading, kind, status and the internal
 * source marker are kept; every other input field is dropped here.
 */
export function expandCharRows(chars: SeedCharInput[]): { rows: CharHanVietRow[]; skippedEmpty: number } {
  const byKey = new Map<string, CharHanVietRow>();
  let skippedEmpty = 0;
  for (const entry of chars) {
    const char = entry.char.trim();
    if (!char) {
      skippedEmpty += 1;
      continue;
    }
    const readings = Object.entries(entry.hanviet_by_pinyin ?? {})
      .map(([pinyin, hanviet]) => [pinyin.trim().toLowerCase(), hanviet.trim()] as const)
      .filter(([, hanviet]) => hanviet.length > 0)
      .sort(([a], [b]) => a.localeCompare(b));
    if (readings.length > 0) {
      for (const [pinyin, hanviet] of readings) {
        byKey.set(`${char}|${pinyin}|pinyin`, {
          char, pinyin, hanviet, kind: "pinyin", status: entry.status, source: HANVIET_SEED_SOURCE,
        });
      }
      continue;
    }
    const general = [...new Set((entry.hanviet ?? []).map((value) => value.trim()).filter(Boolean))];
    if (general.length === 0) {
      skippedEmpty += 1;
      continue;
    }
    byKey.set(`${char}||general`, {
      char, pinyin: "", hanviet: general.join(" / "), kind: "general",
      status: entry.status, source: HANVIET_SEED_SOURCE,
    });
  }
  return { rows: [...byKey.values()], skippedEmpty };
}

type CandidateResult =
  | { words: DbWord[] }
  | { reason: "unmatched" | "pinyinMismatch" | "ambiguous" };

/**
 * Duplicate DB entries that differ only in pinyin capitalization (a proper
 * noun and the common word) share spelling, traditional form and reading,
 * so one seed row legitimately applies to every such duplicate.
 */
function identicalKey(words: DbWord[]): boolean {
  const key = (word: DbWord) => [
    word.simplified, word.traditional,
    normalizePinyinKey(word.pinyinMarks), normalizePinyinKey(word.pinyinNumbered),
  ].join("|");
  return new Set(words.map(key)).size === 1;
}

/**
 * Picks the DB word(s) for one seed row. Ambiguity is resolved in order:
 * exact traditional match, identical-key duplicates, HSK priority
 * (lowest level), then entries whose traditional equals their simplified
 * form. Anything still ambiguous is skipped, never guessed.
 */
function pickCandidate(input: SeedWordInput, candidates: DbWord[]): CandidateResult {
  if (candidates.length === 0) return { reason: "unmatched" };
  let pool = candidates;
  const wanted = normalizePinyinKey(input.pinyin);
  const exact = pool.filter(
    (word) => normalizePinyinKey(word.pinyinMarks) === wanted
      || normalizePinyinKey(word.pinyinNumbered) === wanted,
  );
  if (exact.length > 0) {
    pool = exact;
  } else {
    const plain = plainPinyinKey(input.pinyin);
    const toneInsensitive = pool.filter(
      (word) => plainPinyinKey(word.pinyinMarks) === plain
        || plainPinyinKey(word.pinyinNumbered) === plain,
    );
    if (toneInsensitive.length > 0) pool = toneInsensitive;
    else if (pool.length > 1) return { reason: "pinyinMismatch" };
    // A single candidate for the spelling is accepted even when the
    // recorded pinyin formats differ (numbered vs marks, neutral tone).
  }
  if (input.traditional) {
    const traditional = pool.filter((word) => word.traditional === input.traditional);
    if (traditional.length > 0) pool = traditional;
  }
  if (pool.length === 1) return { words: pool };
  if (identicalKey(pool)) return { words: pool };

  const hskLevels = pool.flatMap((word) => (word.hskLevel == null ? [] : [word.hskLevel]));
  if (hskLevels.length > 0) {
    const best = Math.min(...hskLevels);
    const winners = pool.filter((word) => word.hskLevel === best);
    if (winners.length === 1 || identicalKey(winners)) return { words: winners };
    pool = winners;
  }
  const sameScript = pool.filter((word) => word.traditional === word.simplified);
  if (sameScript.length === 1 || (sameScript.length > 1 && identicalKey(sameScript))) {
    return { words: sameScript };
  }
  return { reason: "ambiguous" };
}

/**
 * Plans word.hanviet updates. Several seed rows can land on the same DB
 * word with different readings (sense-dependent variants); those groups
 * resolve by input HSK priority, then a traditional==simplified row,
 * otherwise the whole group is skipped. Words protected by an admin
 * Hán Việt override are never overwritten by a re-seed.
 */
export function planWordUpdates(
  inputs: SeedWordInput[],
  dbWords: DbWord[],
  protectedWordIds: ReadonlySet<string> = new Set(),
): WordPlan {
  const bySimplified = new Map<string, DbWord[]>();
  for (const word of dbWords) {
    const list = bySimplified.get(word.simplified) ?? [];
    list.push(word);
    bySimplified.set(word.simplified, list);
  }

  const counts: WordPlan["counts"] = {
    input: inputs.length,
    matchedInputs: 0,
    unmatched: 0,
    pinyinMismatch: 0,
    ambiguousSkipped: 0,
    ambiguousCandidate: 0,
    ambiguousConflict: 0,
    protectedSkipped: 0,
    plannedWords: 0,
    toUpdate: 0,
    alreadySame: 0,
  };

  const groups = new Map<string, { word: DbWord; entries: SeedWordInput[] }>();
  for (const input of inputs) {
    const hanviet = input.hanviet.trim();
    if (!hanviet) {
      counts.unmatched += 1;
      continue;
    }
    const result = pickCandidate(input, bySimplified.get(input.hanzi) ?? []);
    if ("reason" in result) {
      if (result.reason === "unmatched") counts.unmatched += 1;
      else if (result.reason === "pinyinMismatch") counts.pinyinMismatch += 1;
      else { counts.ambiguousSkipped += 1; counts.ambiguousCandidate += 1; }
      continue;
    }
    const targets = result.words.filter((word) => !protectedWordIds.has(word.id));
    if (targets.length === 0) {
      counts.protectedSkipped += 1;
      continue;
    }
    counts.matchedInputs += 1;
    for (const word of targets) {
      const group = groups.get(word.id) ?? { word, entries: [] };
      group.entries.push({ ...input, hanviet });
      groups.set(word.id, group);
    }
  }

  const planned: PlannedWordUpdate[] = [];
  for (const { word, entries } of groups.values()) {
    const distinct = [...new Set(entries.map((entry) => entry.hanviet))];
    let chosen: SeedWordInput | null = null;
    if (distinct.length === 1) {
      chosen = entries[0]!;
    } else {
      const ranks = entries.flatMap((entry) => {
        const rank = hskRank(entry.hsk);
        return rank == null ? [] : [rank];
      });
      if (ranks.length > 0) {
        const best = Math.min(...ranks);
        const winners = entries.filter((entry) => hskRank(entry.hsk) === best);
        if (new Set(winners.map((entry) => entry.hanviet)).size === 1) chosen = winners[0]!;
      }
      if (!chosen) {
        const sameScript = entries.filter(
          (entry) => entry.traditional == null || entry.traditional === entry.hanzi,
        );
        if (new Set(sameScript.map((entry) => entry.hanviet)).size === 1) chosen = sameScript[0]!;
      }
    }
    if (!chosen) {
      counts.ambiguousSkipped += entries.length;
      counts.ambiguousConflict += entries.length;
      counts.matchedInputs -= entries.length;
      continue;
    }
    const alreadySame = word.hanviet === chosen.hanviet;
    planned.push({
      wordId: word.id,
      simplified: word.simplified,
      hanviet: chosen.hanviet,
      status: chosen.status,
      alreadySame,
    });
    if (alreadySame) counts.alreadySame += 1;
    else counts.toUpdate += 1;
  }
  counts.plannedWords = planned.length;
  planned.sort((a, b) => a.wordId.localeCompare(b.wordId));
  return { planned, counts };
}
