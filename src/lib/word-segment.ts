export type WordCandidate = {
  id: string;
  simplified: string;
  traditional: string;
  pinyinNumbered: string;
  hskLevel?: number | null;
};

/** Reading comparison ignores spacing (APK packs store xue2xi2, web xue2 xi2) but not case. */
const readingKey = (reading: string) => reading.replace(/\s+/g, "");

/**
 * Pick the entry a word-page URL names, or null when the URL names none
 * (invalid or ambiguous p/t — the page answers 404, never a silent
 * fallback to a different word).
 *
 * `candidates` are the entries matching the segment (simplified or
 * traditional), pre-ordered primary-first (HSK level, then id). A bare
 * simplified segment names the primary entry of that spelling; a bare
 * traditional segment names the entry written that way (麵 is the noodle
 * entry, never 面 the face). Pinyin case is meaningful (Ruan3 surname vs
 * ruan3 instrument): exact case wins, a case-insensitive reading only
 * resolves when it matches exactly one candidate.
 */
export function chooseWordCandidate(
  candidates: WordCandidate[],
  segment: string,
  reading?: string,
  traditional?: string,
  byId?: string,
): WordCandidate | null {
  if (!candidates.length) return null;
  if (byId) {
    const chosen = candidates.find((c) => c.id === byId);
    if (!chosen) return null;
    if (traditional && chosen.traditional !== traditional) return null;
    if (reading && readingKey(chosen.pinyinNumbered) !== readingKey(reading)
      && readingKey(chosen.pinyinNumbered).toLowerCase() !== readingKey(reading).toLowerCase()) return null;
    return chosen;
  }
  if (reading || traditional) {
    let pool = candidates;
    if (traditional) pool = pool.filter((c) => c.traditional === traditional);
    if (reading) {
      const exact = pool.filter((c) => readingKey(c.pinyinNumbered) === readingKey(reading));
      const loose = pool.filter((c) => readingKey(c.pinyinNumbered).toLowerCase() === readingKey(reading).toLowerCase());
      pool = exact.length ? exact : loose.length === 1 ? loose : [];
    }
    // More than one survivor means the URL is ambiguous (后?p=hou4 is both
    // empress and after; the t parameter is what tells them apart).
    return pool.length === 1 ? pool[0]! : null;
  }
  const simplified = candidates.filter((c) => c.simplified === segment);
  if (simplified.length) return simplified[0]!;
  const traditionalMatches = candidates.filter((c) => c.traditional === segment);
  return traditionalMatches[0] ?? null;
}

/**
 * The primary entry of a spelling: first (HSK, then id) among entries
 * sharing the chosen entry's simplified form — never across spellings, so
 * choosing 麵 (simplified 面) compares against 面 entries only.
 */
export function primaryWordCandidate(candidates: WordCandidate[], chosen: WordCandidate): WordCandidate {
  return candidates.find((c) => c.simplified === chosen.simplified) ?? chosen;
}
