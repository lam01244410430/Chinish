import { hasHan, pinyinPlain } from "./pinyin";
import type { WordSummary } from "@/server/types";

export function searchGroup(word: WordSummary, query: string) {
  if (word.simplified === query || word.traditional === query) return "exact";
  if (hasHan(query) && (word.simplified.includes(query) || word.traditional.includes(query))) return "contains";
  if (!hasHan(query) && pinyinPlain(word.pinyin).startsWith(pinyinPlain(query))) return "pinyin";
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
