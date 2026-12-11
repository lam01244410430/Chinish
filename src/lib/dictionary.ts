import { hasHan, pinyinPlain } from "./pinyin";
import type { ClassifierSpelling, WordSummary } from "@/server/types";

/** Shared query normalization: trim, NFC, cap at 100 UTF-16 units without splitting a surrogate pair. */
export function normalizeDictionaryQuery(raw: string): string {
  let q = raw.trim().normalize("NFC");
  if (q.length > 100) {
    q = q.slice(0, 100);
    const last = q.charCodeAt(q.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) q = q.slice(0, -1);
  }
  return q;
}

const CLASSIFIER_PREFIX = /^\s*(?:LT|CL|lượng từ)\s*:\s*/iu;
const CLASSIFIER_TOKEN = /^(\p{Script=Han}+)(?:\|(\p{Script=Han}+))?\s*\[([a-züv:]+[1-5](?:\s+[a-züv:]+[1-5])*)\]$/iu;

export function normalizeDisplayPinyin(reading: string): string {
  return reading.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Recognize complete source annotations, leaving mixed or unknown prose intact. */
export function parseClassifierAnnotation(text: string): ClassifierSpelling[] | null {
  if (!CLASSIFIER_PREFIX.test(text)) return null;
  const tokens = text.replace(CLASSIFIER_PREFIX, "").split(/[,;，、]/u);
  const entries: ClassifierSpelling[] = [];
  for (const token of tokens) {
    const match = CLASSIFIER_TOKEN.exec(token.trim());
    if (!match?.[1] || !match[3]) return null;
    entries.push({
      traditional: match[1],
      simplified: match[2] ?? match[1],
      pinyinNumbered: normalizeDisplayPinyin(match[3]),
    });
  }
  return entries;
}

export function dictionaryDisplayMeanings(meanings: readonly string[]): string[] {
  return meanings.filter((meaning) => !parseClassifierAnnotation(meaning));
}

export type SentenceToken = { text: string; word?: WordSummary };

/** Language of dictionary meanings/explanations. The Chinese UI is a
 *  Chinese–English dictionary (Lam 2026-12-11 18:30): headwords stay
 *  Chinese, meanings are the English glosses already in the DB
 *  (CC-CEDICT `meaning_en`). */
export function dictionaryMeaningLanguage(locale: string): "vi" | "en" | null {
  if (locale === "vi") return "vi";
  if (locale === "en" || locale === "zh") return "en";
  return null;
}

export function dictionaryGloss(
  locale: string,
  en: string | null | undefined,
  vi: string | null | undefined,
): string | null {
  const language = dictionaryMeaningLanguage(locale);
  const gloss = language === "vi" ? vi : language === "en" ? en : null;
  return gloss && !parseClassifierAnnotation(gloss) ? gloss : null;
}

/** One word-by-word gloss segment: a stored translation, or the raw token
 *  text when nothing is stored for it (never guessed). */
export type GlossSegment = { text: string; translated: boolean };

export type SentenceView = {
  source: string;
  /** Pinyin of known segments in source order; unknown Han slots stay empty. */
  pinyinLine: string;
  pinyinIncomplete: boolean;
  /** Translated glosses joined with " · ", or null when no target gloss exists. */
  gloss: string | null;
  /** Per-token gloss segments in source order, including untranslated spans. */
  glossSegments: GlossSegment[];
  partial: boolean;
  hasKnownWords: boolean;
  hasKnownReadings: boolean;
  tokens: SentenceToken[];
};

/**
 * Builds the dictionary-backed word-by-word gloss view for a sentence.
 * Uses only stored glosses; nothing is guessed. Unknown Han and known words
 * without a target-language gloss stay untranslated in the output, as
 * visibly untranslated spans; `partial` is true whenever any token is
 * untranslated.
 */
export function buildSentenceView(text: string, tokens: SentenceToken[], target: "vi" | "en" | null): SentenceView {
  const glossSegments: GlossSegment[] = [];
  const pinyinParts: string[] = [];
  let pinyinIncomplete = false;
  let hasKnownWords = false;
  let hasKnownReadings = false;
  for (const token of tokens) {
    if (!token.word) {
      // Separator-only spans (punctuation/whitespace) carry no reading or
      // gloss. Any other unmatched span — digits, Latin text, unknown Han —
      // stays visible as untranslated; only unknown Han marks the pinyin
      // line incomplete.
      if (/^[\s\p{P}]+$/u.test(token.text)) continue;
      if (/[\p{Script=Han}]/u.test(token.text)) {
        pinyinParts.push("");
        pinyinIncomplete = true;
      }
      glossSegments.push({ text: token.text, translated: false });
      continue;
    }
    hasKnownWords = true;
    hasKnownReadings = true;
    pinyinParts.push(token.word.pinyin);
    const gloss = target === "vi" ? token.word.meaningVi : target === "en" ? token.word.meaningEn : null;
    glossSegments.push(gloss != null ? { text: gloss, translated: true } : { text: token.text, translated: false });
  }
  const translated = glossSegments.filter((g) => g.translated);
  return {
    source: text,
    pinyinLine: pinyinParts.join(" ").replace(/\s+/g, " ").trim(),
    pinyinIncomplete,
    gloss: translated.length ? translated.map((g) => g.text).join(" · ") : null,
    glossSegments,
    partial: glossSegments.some((g) => !g.translated),
    hasKnownWords,
    hasKnownReadings,
    tokens,
  };
}

/**
 * Legacy meanings hidden when they contain only classifier metadata or repeat
 * the exact text shown in a curated sense for that language; VI/EN lists are never zipped.
 */
export function filterLegacyMeanings(
  senses: { meaningVi: string | null; meaningEn: string | null }[],
  meaningVi: string[],
  meaningEn: string[],
): { vi: string[]; en: string[] } {
  const shownVi = new Set(senses.map((s) => s.meaningVi).filter((m): m is string => m != null));
  const shownEn = new Set(senses.map((s) => s.meaningEn).filter((m): m is string => m != null));
  return {
    vi: dictionaryDisplayMeanings(meaningVi).filter((m) => !shownVi.has(m)),
    en: dictionaryDisplayMeanings(meaningEn).filter((m) => !shownEn.has(m)),
  };
}

type MeaningExample = { translationVi: string | null; translationEn: string | null };

export const MAX_EXAMPLES_PER_MEANING = 3;

function meaningParts(meaning: string): string[] {
  return meaning
    .replace(/\([^)]*\)/g, "")
    .split(/[;,]/)
    .map((part) => part.trim().toLowerCase().normalize("NFC"))
    .filter((part) => Array.from(part).length >= 2);
}

function meaningPattern(part: string): RegExp {
  const escaped = part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u");
}

export function assignExamplesToMeanings<T extends MeaningExample>(
  examples: T[],
  meanings: string[],
  lang: "vi" | "en" | null,
): { byMeaning: T[][]; general: T[] } {
  const byMeaning = meanings.map(() => [] as T[]);
  const general: T[] = [];
  if (lang === null) return { byMeaning, general: [...examples] };

  const patterns = meanings.map((meaning) => meaningParts(meaning).map(meaningPattern));
  for (const example of examples) {
    const translation = lang === "vi" ? example.translationVi : example.translationEn;
    if (!translation) {
      general.push(example);
      continue;
    }
    const normalized = translation.normalize("NFC").toLowerCase();
    const matchedIndex = patterns.findIndex((parts) => parts.some((pattern) => pattern.test(normalized)));
    if (matchedIndex < 0 || byMeaning[matchedIndex]!.length >= MAX_EXAMPLES_PER_MEANING) general.push(example);
    else byMeaning[matchedIndex]!.push(example);
  }
  return { byMeaning, general };
}

export function searchGroup(word: WordSummary, query: string) {
  if (word.simplified === query || word.traditional === query) return "exact";
  if (/\p{Script=Han}/u.test(query) && (word.simplified.includes(query) || word.traditional.includes(query))) return "contains";
  if (!/\p{Script=Han}/u.test(query) && pinyinPlain(word.pinyin).startsWith(pinyinPlain(query))) return "pinyin";
  return "meaning";
}

/** Longest dictionary match at each position; unknown input remains verbatim. */
export function segmentKnownWords(text: string, words: WordSummary[]) {
  const byText = new Map<string, WordSummary>();
  for (const word of words) {
    if (!byText.has(word.simplified)) byText.set(word.simplified, word);
    if (!byText.has(word.traditional)) byText.set(word.traditional, word);
  }
  const chars = [...text];
  const tokens: { text: string; word?: WordSummary }[] = [];
  for (let at = 0; at < chars.length;) {
    let found = false;
    for (let length = Math.min(12, chars.length - at); length > 0; length--) {
      const part = chars.slice(at, at + length).join("");
      const word = byText.get(part);
      if (!word) continue;
      tokens.push({ text: part, word });
      at += length;
      found = true;
      break;
    }
    if (found) continue;
    const last = tokens.at(-1);
    if (last && !last.word) last.text += chars[at]!;
    else tokens.push({ text: chars[at]! });
    at++;
  }
  return tokens;
}

/** Splits stored example text into literal matches of either spelling of the word. Longer spelling first; every character preserved. */
export function highlightWordInExample(text: string, simplified: string, traditional: string): { text: string; highlighted: boolean }[] {
  const candidates = [simplified, traditional].filter(Boolean).sort((a, b) => b.length - a.length);
  if (!candidates.length) return [{ text, highlighted: false }];
  const parts: { text: string; highlighted: boolean }[] = [];
  let rest = text;
  while (rest) {
    let found: { at: number; len: number } | null = null;
    for (const c of candidates) {
      const at = rest.indexOf(c);
      if (at >= 0 && (!found || at < found.at)) found = { at, len: c.length };
    }
    if (!found) {
      parts.push({ text: rest, highlighted: false });
      break;
    }
    if (found.at > 0) parts.push({ text: rest.slice(0, found.at), highlighted: false });
    parts.push({ text: rest.slice(found.at, found.at + found.len), highlighted: true });
    rest = rest.slice(found.at + found.len);
  }
  return parts;
}

/** Character links and readings follow the selected script and existing dictionary data. */
export function wordCharacters(word: Pick<WordSummary, "id" | "simplified" | "traditional" | "pinyin">, characters: WordSummary[], traditional: boolean) {
  const script = traditional ? "traditional" : "simplified";
  const chars = [...word[script]].filter(hasHan);
  const syllables = word.pinyin.trim().split(/\s+/);
  return chars.map((char, i) => {
    const pinyin = syllables.length === chars.length ? syllables[i] : undefined;
    const matches = characters.filter((entry) => entry[script] === char);
    const entry = matches.find((entry) => entry.pinyin.toLowerCase() === pinyin?.toLowerCase())
      ?? matches[0] ?? (chars.length === 1 ? word : null);
    return { char, entry, pinyin: pinyin || entry?.pinyin || undefined };
  });
}
