import { TIER_ONE_WORD_TYPES, TIER_TWO_WORD_TYPES, type BrowseWordType } from "./word-types";

const WORD_POS_CODES: Record<string, string> = {
  V: "verb",
  N: "noun",
  A: "adjective",
  ADJ: "adjective",
  ADV: "adverb",
  PRON: "pronoun",
  PREP: "preposition",
  CONJ: "conjunction",
  INT: "interjection",
  M: "measure word",
  CL: "classifier",
  NUM: "numeral",
  AUX: "particle",
  INTJ: "interjection",
  PHONETIC: "onomatopoeia",
  PREFIX: "prefix",
  SUFFIX: "suffix",
};

export function normalizeWordPos(pos: string): string {
  const normalized = pos.trim();
  const lower = normalized.toLowerCase();
  if (lower === "proper noun") return "noun";
  return WORD_POS_CODES[normalized.toUpperCase()] ?? lower;
}

const BROWSE_WORD_TYPES = new Set<string>([...TIER_ONE_WORD_TYPES, ...TIER_TWO_WORD_TYPES]);

export function browseTypeForPos(pos: string): BrowseWordType | null {
  const normalized = normalizeWordPos(pos);
  const browseType = normalized === "measure word" ? "classifier" : normalized;
  return BROWSE_WORD_TYPES.has(browseType) ? browseType as BrowseWordType : null;
}

export function posSectionId(pos: string): string {
  const slug = pos.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `pos-${slug || "other"}`;
}

export function posTranslationKey(pos: string): string {
  const words = pos.toLowerCase().trim().split(/[^a-z0-9]+/).filter(Boolean);
  return words.map((word, index) => index === 0 ? word : `${word.charAt(0).toUpperCase()}${word.slice(1)}`).join("");
}
