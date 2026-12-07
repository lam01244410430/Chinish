export const TIER_ONE_WORD_TYPES = ["adverb", "idiom", "proverb"] as const;

export const TIER_TWO_WORD_TYPES = [
  "classifier",
  "interjection",
  "particle",
  "onomatopoeia",
  "conjunction",
  "preposition",
] as const;

export const WORD_TYPE_THRESHOLD = 5;

export const CANONICAL_WORD_TYPE_ORDER = [
  ...TIER_ONE_WORD_TYPES,
  ...TIER_TWO_WORD_TYPES,
  "noun",
  "verb",
] as const;

export type CanonicalWordType = (typeof CANONICAL_WORD_TYPE_ORDER)[number];
export type BrowseWordType = (typeof TIER_ONE_WORD_TYPES)[number] | (typeof TIER_TWO_WORD_TYPES)[number];
