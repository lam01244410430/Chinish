import readings from "../data/hanviet.json";

type ReadingIndex = {
  star: Record<string, string>;
  exact: Record<string, string>;
  base: Record<string, string>;
};

type Match = { end: number; syllable: string };

const readingIndex = readings as ReadingIndex;
const exactReadingsByChar = new Map<string, Set<string>>();
for (const [key, reading] of Object.entries(readingIndex.exact)) {
  const separator = key.indexOf("|");
  const char = key.slice(0, separator);
  const values = exactReadingsByChar.get(char) ?? new Set<string>();
  values.add(reading);
  exactReadingsByChar.set(char, values);
}
const toneByMark: Record<string, string> = {
  "\u0304": "1",
  "\u0301": "2",
  "\u030C": "3",
  "\u0300": "4",
};
const candidatesByChar = new Map<string, Set<string>>();
const allCandidates = new Set<string>(["r"]);

function addCandidate(char: string, syllable: string) {
  if (!syllable) return;
  const candidates = candidatesByChar.get(char) ?? new Set<string>();
  candidates.add(syllable);
  candidatesByChar.set(char, candidates);
  allCandidates.add(syllable);
}

for (const key of Object.keys(readingIndex.exact)) {
  const separator = key.indexOf("|");
  addCandidate(key.slice(0, separator), key.slice(separator + 1).replace(/\d$/, ""));
}
for (const key of Object.keys(readingIndex.base)) {
  const separator = key.indexOf("|");
  addCandidate(key.slice(0, separator), key.slice(separator + 1));
}

function sortCandidates(candidates: Iterable<string>): string[] {
  return [...candidates].sort((left, right) => right.length - left.length || left.localeCompare(right));
}

const sortedCandidatesByChar = new Map(
  [...candidatesByChar].map(([char, candidates]) => [char, sortCandidates(candidates)]),
);
const sortedAllCandidates = sortCandidates(allCandidates);

function candidatesFor(char: string): string[] {
  return readingIndex.star[char] !== undefined
    ? sortedAllCandidates
    : sortedCandidatesByChar.get(char) ?? sortedAllCandidates;
}

function matchCandidate(token: string, offset: number, candidate: string): Match | null {
  let cursor = offset;
  let tone: string | null = null;

  for (const expected of candidate) {
    if (token[cursor] !== expected) return null;
    cursor += expected.length;

    while (cursor < token.length) {
      const mark = token[cursor]!;
      const markTone = toneByMark[mark];
      if (markTone) {
        if (tone !== null) return null;
        tone = markTone;
        cursor += 1;
      } else if (/\p{M}/u.test(mark)) {
        return null;
      } else {
        break;
      }
    }
  }

  return { end: cursor, syllable: `${candidate}${tone ?? "5"}` };
}

function nextPosition(tokens: string[], tokenIndex: number, offset: number): [number, number] {
  while (tokenIndex < tokens.length && offset >= tokens[tokenIndex]!.length) {
    tokenIndex += 1;
    offset = 0;
  }
  return [tokenIndex, offset];
}

function markedSyllables(chars: string[], pinyin: string): string[] | null {
  const normalized = pinyin.toLowerCase().normalize("NFD").replace(/u\u0308/g, "u:");
  const tokens = normalized.split(/[\s\-’']+/).filter(Boolean);
  if (tokens.length === 0) return null;

  const failed = new Set<string>();
  function segment(charIndex: number, tokenIndex: number, offset: number, result: string[]): string[] | null {
    [tokenIndex, offset] = nextPosition(tokens, tokenIndex, offset);
    if (charIndex === chars.length) return tokenIndex === tokens.length ? result : null;
    if (tokenIndex >= tokens.length) return null;

    const state = `${charIndex}|${tokenIndex}|${offset}`;
    if (failed.has(state)) return null;

    const token = tokens[tokenIndex]!;
    for (const candidate of candidatesFor(chars[charIndex]!)) {
      const match = matchCandidate(token, offset, candidate);
      if (!match) continue;
      const [nextTokenIndex, nextOffset] = nextPosition(tokens, tokenIndex, match.end);
      const segmented = segment(charIndex + 1, nextTokenIndex, nextOffset, [...result, match.syllable]);
      if (segmented !== null) return segmented;
    }

    failed.add(state);
    return null;
  }

  return segment(0, 0, 0, []);
}

export function hanVietReading(traditional: string, pinyinNumbered: string): string | null {
  const chars = [...traditional];
  if (chars.length === 0) return null;

  const syllables = /[1-5]/.test(pinyinNumbered)
    ? pinyinNumbered.trim().toLowerCase().split(/\s+/).filter(Boolean)
    : markedSyllables(chars, pinyinNumbered);
  if (syllables === null || chars.length !== syllables.length) return null;

  const result: string[] = [];
  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index]!;
    const syllable = syllables[index]!;
    const reading = readingIndex.star[char]
      ?? readingIndex.exact[`${char}|${syllable}`]
      ?? (syllable.endsWith("5") ? readingIndex.base[`${char}|${syllable.slice(0, -1)}`] : null);
    if (!reading) return null;
    result.push(reading);
  }

  return result.join(" ");
}

export function hanVietCharReading(char: string): string | null {
  const star = readingIndex.star[char];
  if (star) return star;
  const readings = exactReadingsByChar.get(char);
  return readings?.size === 1 ? [...readings][0]! : null;
}
