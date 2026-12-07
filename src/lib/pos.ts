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
};

export function normalizeWordPos(pos: string): string {
  const normalized = pos.trim();
  return WORD_POS_CODES[normalized.toUpperCase()] ?? normalized.toLowerCase();
}

export function posSectionId(pos: string): string {
  const slug = pos.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `pos-${slug || "other"}`;
}

export function posTranslationKey(pos: string): string {
  const words = pos.toLowerCase().trim().split(/[^a-z0-9]+/).filter(Boolean);
  return words.map((word, index) => index === 0 ? word : `${word.charAt(0).toUpperCase()}${word.slice(1)}`).join("");
}
