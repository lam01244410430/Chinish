import { numberedToMarks } from "./pinyin";
import { isTatoebaSource, tatoebaSentenceId } from "./tatoeba-display";

export type TatoebaSentence = {
  cmnId: string;
  cmnText: string;
  cmnAuthor: string;
  hans: string;
  latn: string;
  vieId: string;
  vieText: string;
  vieAuthor: string;
  viaEngId: string;
  engId: string;
  engText: string;
  engAuthor: string;
};

export type TatoebaWord = {
  id: string;
  simplified: string;
  pinyinNumbered: string;
  hskLevel: number | null;
};

export type TatoebaExampleRow = {
  id: string;
  wordId: string;
  textZh: string;
  pinyin: string;
  translationEn: string | null;
  translationVi: string;
  source: "tatoeba" | "tatoeba-via-en";
  sourceRef: string;
  senseId: null;
};

export type TatoebaImportResult = {
  rows: TatoebaExampleRow[];
  sentences: number;
  direct: number;
  viaEnglish: number;
  alignedSentences: number;
  fallbackSentences: number;
  attachmentsBeforeCap: number;
  attachmentsAfterCap: number;
  wordsWithExamples: number;
};

function parseTsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const finishRow = () => {
    row.push(field);
    if (row.some((value) => value !== "")) rows.push(row);
    row = [];
    field = "";
  };

  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char === "\"" && text[i + 1] === "\"") {
        field += "\"";
        i++;
      } else if (char === "\"") {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }
    if (char === "\"" && field === "") {
      quoted = true;
    } else if (char === "\t") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      finishRow();
    } else if (char === "\r" && text[i + 1] === "\n") {
      i++;
      finishRow();
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error("Unterminated quoted Tatoeba TSV field.");
  if (field !== "" || row.length) finishRow();
  return rows;
}

export function parseTatoebaSubset(text: string): TatoebaSentence[] {
  return parseTsv(text).map((fields) => {
    if (fields.length !== 12) throw new Error(`Expected 12 Tatoeba columns, received ${fields.length}.`);
    return {
      cmnId: fields[0]!,
      cmnText: fields[1]!,
      cmnAuthor: fields[2]!,
      hans: fields[3]!,
      latn: fields[4]!,
      vieId: fields[5]!,
      vieText: fields[6]!,
      vieAuthor: fields[7]!,
      viaEngId: fields[8]!,
      engId: fields[9]!,
      engText: fields[10]!,
      engAuthor: fields[11]!,
    };
  });
}

export function normalizeTatoebaPinyin(value: string): string {
  return value.replace(/u:/g, "v").replace(/U:/g, "V").replace(/ü/g, "v").replace(/Ü/g, "V");
}

function normalizeUmlautForMarks(syllable: string): string {
  return syllable
    .replace(/u:/g, "ü")
    .replace(/U:/g, "Ü")
    .replace(/v/g, "ü")
    .replace(/V/g, "Ü");
}

export function tatoebaPinyinMarks(latn: string): string {
  return latn
    .replace(/[A-Za-zü:]+?[1-5]/g, (syllable) => numberedToMarks(normalizeUmlautForMarks(syllable)))
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s+([,.?!;:])/g, "$1");
}

function compareIds(left: string, right: string): number {
  const a = BigInt(left);
  const b = BigInt(right);
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function codePointLength(value: string): number {
  return Array.from(value).length;
}

function pinyinSegments(latn: string): string[] {
  return latn.normalize("NFC").split(/[^\p{Script=Latin}\p{M}0-9:]+/u).filter(Boolean);
}

function pinyinRuns(latn: string): { exact: Set<string>; lower: Set<string> } {
  const segments = pinyinSegments(latn).map(normalizeTatoebaPinyin);
  const exact = new Set<string>();
  for (let start = 0; start < segments.length; start++) {
    let joined = "";
    for (let end = start; end < Math.min(segments.length, start + 8); end++) {
      joined += segments[end];
      exact.add(joined);
    }
  }
  return { exact, lower: new Set([...exact].map((run) => run.toLowerCase())) };
}

function pinyinSyllables(value: string): string[] {
  return (value.match(/[A-Za-zü:]+[1-5]/g) ?? []).map(normalizeTatoebaPinyin);
}

type PinyinSignature = { letters: string; tones: number[] };

const PINYIN_TONE_MARKS: Record<string, number> = {
  "\u0304": 1,
  "\u0301": 2,
  "\u030c": 3,
  "\u0300": 4,
};

function pinyinLetters(value: string): string {
  const characters = Array.from(value.normalize("NFD"));
  let letters = "";
  for (let index = 0; index < characters.length; index++) {
    const character = characters[index]!;
    if (!/\p{Script=Latin}/u.test(character)) continue;
    let next = index + 1;
    let hasDiaeresis = false;
    while (next < characters.length && /\p{M}/u.test(characters[next]!)) {
      if (characters[next] === "\u0308") hasDiaeresis = true;
      next++;
    }
    if (character.toLowerCase() === "u" && (hasDiaeresis || characters[next] === ":")) {
      letters += character === character.toUpperCase() ? "V" : "v";
      if (characters[next] === ":") next++;
    } else {
      letters += character;
    }
    index = next - 1;
  }
  return letters;
}

function pinyinSignature(value: string): PinyinSignature {
  const tones = /[1-5]/.test(value)
    ? [...value.matchAll(/[1-4]/g)].map((match) => Number(match[0]))
    : [...value.normalize("NFD")].flatMap((character) =>
      PINYIN_TONE_MARKS[character] ? [PINYIN_TONE_MARKS[character]!] : [],
    );
  return { letters: pinyinLetters(value), tones };
}

function samePinyinSignature(left: PinyinSignature, right: PinyinSignature, caseSensitive: boolean): boolean {
  const leftLetters = caseSensitive ? left.letters : left.letters.toLowerCase();
  const rightLetters = caseSensitive ? right.letters : right.letters.toLowerCase();
  return leftLetters === rightLetters
    && left.tones.length === right.tones.length
    && left.tones.every((tone, index) => tone === right.tones[index]);
}

function pinyinSegmentBoundaries(latn: string): Set<number> {
  const boundaries = new Set([0]);
  let syllableCount = 0;
  for (const segment of pinyinSegments(latn)) {
    syllableCount += pinyinSyllables(segment).length;
    boundaries.add(syllableCount);
  }
  return boundaries;
}

function sameSyllables(left: string[], right: string[], caseSensitive: boolean): boolean {
  return left.length === right.length && left.every((syllable, index) =>
    caseSensitive
      ? syllable === right[index]
      : syllable.toLowerCase() === right[index]?.toLowerCase(),
  );
}

function startsLowercase(value: string): boolean {
  const first = value[0] ?? "";
  return first !== "" && first.toLowerCase() === first && first.toUpperCase() !== first;
}

function exampleSourceRef(sentence: TatoebaSentence): string {
  const ref = (language: string, id: string, author: string) => `${language}#${id}${author ? ` ${author}` : ""}`;
  const englishId = sentence.viaEngId || sentence.engId;
  return [
    ref("cmn", sentence.cmnId, sentence.cmnAuthor),
    ref("vie", sentence.vieId, sentence.vieAuthor),
    ...(englishId ? [ref("eng", englishId, sentence.engAuthor)] : []),
  ].join("; ");
}

function compareAttachments(left: TatoebaSentence, right: TatoebaSentence): number {
  return Number(Boolean(left.viaEngId)) - Number(Boolean(right.viaEngId))
    || codePointLength(left.hans) - codePointLength(right.hans)
    || compareIds(left.cmnId, right.cmnId);
}

function compareDuplicateAttachments(left: TatoebaSentence, right: TatoebaSentence): number {
  return Number(Boolean(left.viaEngId)) - Number(Boolean(right.viaEngId))
    || Number(left.cmnText !== left.hans) - Number(right.cmnText !== right.hans)
    || compareIds(left.cmnId, right.cmnId);
}

function deduplicateAttachments(sentences: TatoebaSentence[]): TatoebaSentence[] {
  const byText = new Map<string, TatoebaSentence>();
  for (const sentence of sentences) {
    const text = sentence.hans.replace(/[\p{P}\p{S}\s]/gu, "");
    const current = byText.get(text);
    if (!current || compareDuplicateAttachments(sentence, current) < 0) {
      byText.set(text, sentence);
    }
  }
  return [...byText.values()];
}

export function sortTatoebaExamples<T extends { id: string; textZh: string; source: string; sourceRef: string | null }>(examples: T[]): T[] {
  return [...examples].sort((left, right) => {
    const leftIsTatoeba = isTatoebaSource(left.source);
    const rightIsTatoeba = isTatoebaSource(right.source);
    if (leftIsTatoeba !== rightIsTatoeba) return leftIsTatoeba ? -1 : 1;
    if (!leftIsTatoeba) return compareText(left.id, right.id);
    return Number(left.source === "tatoeba-via-en") - Number(right.source === "tatoeba-via-en")
      || codePointLength(left.textZh) - codePointLength(right.textZh)
      || compareIds(tatoebaSentenceId(left.source, left.sourceRef, left.id) ?? "0", tatoebaSentenceId(right.source, right.sourceRef, right.id) ?? "0");
  });
}

export function buildTatoebaExamples(words: TatoebaWord[], sentences: TatoebaSentence[]): TatoebaImportResult {
  const bySimplified = new Map<string, TatoebaWord[]>();
  for (const word of words) {
    if (/[A-Za-z0-9]/.test(word.simplified)) continue;
    const candidates = bySimplified.get(word.simplified);
    if (candidates) candidates.push(word);
    else bySimplified.set(word.simplified, [word]);
  }
  for (const candidates of bySimplified.values()) candidates.sort((left, right) => compareText(left.id, right.id));
  const readings = new Map(words.map((word) => [word.id, pinyinSignature(word.pinyinNumbered)]));

  const attached = new Map<string, TatoebaSentence[]>();
  let alignedSentences = 0;
  let fallbackSentences = 0;
  for (const sentence of sentences) {
    const runs = pinyinRuns(sentence.latn);
    const runSignatures = {
      exact: [...runs.exact].map(pinyinSignature),
      lower: [...runs.lower].map(pinyinSignature),
    };
    const characters = Array.from(sentence.hans);
    const syllables = pinyinSyllables(sentence.latn);
    const hanPositions = characters.flatMap((character, index) =>
      /\p{Script=Han}/u.test(character) ? [index] : [],
    );
    const isAligned = syllables.length === hanPositions.length;
    if (isAligned) alignedSentences++;
    else fallbackSentences++;
    const hanIndexByPosition = new Map(hanPositions.map((position, index) => [position, index]));
    const segmentBoundaries = isAligned ? pinyinSegmentBoundaries(sentence.latn) : null;
    const seen = new Set<string>();
    const matchedSpans: { start: number; length: number; simplified: string; word: TatoebaWord }[] = [];
    const attachWord = (word: TatoebaWord) => {
      const wordAttachments = attached.get(word.id);
      if (wordAttachments) wordAttachments.push(sentence);
      else attached.set(word.id, [sentence]);
    };
    for (let start = 0; start < characters.length; start++) {
      for (let length = 1; length <= 12 && start + length <= characters.length; length++) {
        const simplified = characters.slice(start, start + length).join("");
        const candidates = bySimplified.get(simplified);
        if (!candidates || (isAligned && seen.has(simplified))) continue;
        const hanIndex = hanIndexByPosition.get(start);
        const isHanSpan = characters.slice(start, start + length)
          .every((character) => /\p{Script=Han}/u.test(character));
        if (isAligned && (
          hanIndex === undefined
          || !isHanSpan
          || !segmentBoundaries!.has(hanIndex)
          || !segmentBoundaries!.has(hanIndex + length)
        )) continue;
        const positionalSyllables = isAligned
          ? syllables.slice(hanIndex!, hanIndex! + length).map(normalizeTatoebaPinyin)
          : null;
        const positionalReading = positionalSyllables
          ? pinyinSignature(positionalSyllables.join(""))
          : null;

        const pinyinMatches = candidates.filter((word) => {
          const reading = readings.get(word.id)!;
          if (positionalReading) return samePinyinSignature(reading, positionalReading, false);
          return runSignatures.lower.some((run) => samePinyinSignature(reading, run, false));
        });
        const exactMatches = pinyinMatches.filter((word) => {
          const reading = readings.get(word.id)!;
          if (positionalReading) return samePinyinSignature(reading, positionalReading, true);
          return runSignatures.exact.some((run) => samePinyinSignature(reading, run, true));
        });
        let selected = exactMatches.length
          ? exactMatches
          : pinyinMatches.filter((word) => startsLowercase(word.pinyinNumbered));
        if (selected.length > 1) {
          const hsk = selected.filter((word) => word.hskLevel !== null);
          if (hsk.length) selected = hsk;
        }
        const word = selected[0];
        if (!word) continue;
        if (!isAligned) {
          matchedSpans.push({ start, length, simplified, word });
          continue;
        }
        seen.add(simplified);
        attachWord(word);
      }
    }
    if (!isAligned) {
      const keptSpans = matchedSpans.filter((span) => !matchedSpans.some((other) =>
        other.length > span.length
        && other.start <= span.start
        && other.start + other.length >= span.start + span.length,
      ));
      for (const { simplified, word } of keptSpans) {
        if (seen.has(simplified)) continue;
        seen.add(simplified);
        attachWord(word);
      }
    }
  }

  const rows: TatoebaExampleRow[] = [];
  let attachmentsBeforeCap = 0;
  let attachmentsAfterCap = 0;
  for (const [wordId, examples] of [...attached].sort(([left], [right]) => compareText(left, right))) {
    const distinctExamples = deduplicateAttachments(examples);
    attachmentsBeforeCap += distinctExamples.length;
    for (const sentence of distinctExamples.sort(compareAttachments).slice(0, 10)) {
      rows.push({
        id: `tatoeba-${sentence.cmnId}-${wordId}`,
        wordId,
        textZh: sentence.hans,
        pinyin: tatoebaPinyinMarks(sentence.latn),
        translationEn: sentence.engText || null,
        translationVi: sentence.vieText,
        source: sentence.viaEngId ? "tatoeba-via-en" : "tatoeba",
        sourceRef: exampleSourceRef(sentence),
        senseId: null,
      });
      attachmentsAfterCap++;
    }
  }

  const direct = sentences.filter((sentence) => !sentence.viaEngId).length;
  return {
    rows,
    sentences: sentences.length,
    direct,
    viaEnglish: sentences.length - direct,
    alignedSentences,
    fallbackSentences,
    attachmentsBeforeCap,
    attachmentsAfterCap,
    wordsWithExamples: attached.size,
  };
}
