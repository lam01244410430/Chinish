const MARKS: Record<string, string[]> = {
  a: ["ā", "á", "ǎ", "à"],
  e: ["ē", "é", "ě", "è"],
  i: ["ī", "í", "ǐ", "ì"],
  o: ["ō", "ó", "ǒ", "ò"],
  u: ["ū", "ú", "ǔ", "ù"],
  ü: ["ǖ", "ǘ", "ǚ", "ǜ"],
};

/** Mandarin tone encoded by a combining tone mark; an unmarked syllable is neutral. */
export function toneOf(syllable: string): number {
  const marks = syllable.normalize("NFD");
  if (marks.includes("\u0304")) return 1;
  if (marks.includes("\u0301")) return 2;
  if (marks.includes("\u030c")) return 3;
  if (marks.includes("\u0300")) return 4;
  return 5;
}

function markSyllable(syllable: string): string {
  const m = /^([A-Za-zü:]+)([1-5])$/.exec(syllable);
  if (!m) return syllable;
  const body = m[1]!.replace(/u:/g, "ü").replace(/U:/g, "Ü");
  const tone = Number(m[2]);
  if (tone === 5) return body;
  const lower = body.toLowerCase();
  let idx = lower.indexOf("a");
  if (idx < 0) idx = lower.indexOf("e");
  if (idx < 0) idx = lower.indexOf("ou");
  if (idx < 0) {
    for (let i = lower.length - 1; i >= 0; i--) {
      if ("iouü".includes(lower[i]!)) {
        idx = i;
        break;
      }
    }
  }
  if (idx < 0) return body;
  const vowel = lower[idx]!;
  const marked = MARKS[vowel]?.[tone - 1];
  if (!marked) return body;
  const isUpper = body[idx] !== vowel;
  return body.slice(0, idx) + (isUpper ? marked.toUpperCase() : marked) + body.slice(idx + 1);
}

/** `ni3 hao3` -> `nǐ hǎo` */
export function numberedToMarks(numbered: string): string {
  return numbered.split(" ").map(markSyllable).join(" ");
}

/** Convert tone-marked or neutral pinyin syllables to numbered form, preserving existing tone numbers. */
export function pinyinToNumbered(pinyin: string): string {
  return pinyin.normalize("NFC").replace(/[\p{Script=Latin}:]+[1-5]?/gu, (syllable) => {
    if (/[1-5]$/.test(syllable)) return syllable;
    const body = syllable
      .normalize("NFD")
      .replace(/[\u0304\u0301\u030c\u0300]/g, "")
      .normalize("NFC");
    return `${body}${toneOf(syllable)}`;
  });
}

/** Lowercase, no tones, no spaces, `ü` -> `v`. Works for numbered and marked pinyin. */
export function pinyinPlain(pinyin: string): string {
  return pinyin
    .toLowerCase()
    .replace(/u:/g, "v")
    .replace(/ü/g, "v")
    .normalize("NFD")
    .replace(/\u0308/g, "\u0001")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/u\u0001/g, "v")
    .replace(/\u0001/g, "")
    .replace(/[^a-z]/g, "");
}

/** Lowercase, Vietnamese/Latin diacritics removed, whitespace collapsed. */
export function foldText(text: string): string {
  return text
    .toLowerCase()
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function hasHan(text: string): boolean {
  return /[\u3400-\u9fff\uf900-\ufaff]/.test(text);
}

/** Split CC-CEDICT style senses into short lookup glosses. */
export function toGlosses(senses: string[]): string[] {
  const out = new Set<string>();
  for (const sense of senses) {
    for (const part of sense.split(";")) {
      const g = foldText(part);
      if (g && g.length <= 60) out.add(g);
      const stripped = foldText(part.replace(/\([^)]*\)/g, " "));
      if (stripped && stripped.length <= 60) out.add(stripped);
    }
  }
  return [...out];
}
