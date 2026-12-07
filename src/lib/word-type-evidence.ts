import { CANONICAL_WORD_TYPE_ORDER, type CanonicalWordType } from "./word-types";

export type EvidenceSource = "cedict" | "cvdict";

export function hasHanCharacter(simplified: string): boolean {
  return /\p{Script=Han}/u.test(simplified);
}

type Rule = {
  key: string;
  type: CanonicalWordType;
  matches: (sense: string) => boolean;
};

const RULES: Record<EvidenceSource, Rule[]> = {
  cedict: [
    { key: "cedict.idiom", type: "idiom", matches: (sense) => sense.includes("(idiom)") },
    { key: "cedict.proverb", type: "proverb", matches: (sense) => sense.includes("(proverb)") },
    {
      key: "cedict.onomatopoeia",
      type: "onomatopoeia",
      matches: (sense) => sense.includes("(onom.)") || /^onomatopoeia (?:for|of)\b/.test(sense),
    },
    { key: "cedict.classifier", type: "classifier", matches: (sense) => /^classifier for /.test(sense) },
    {
      key: "cedict.interjection",
      type: "interjection",
      matches: (sense) => /^interjection (?:of|expressing|indicating|used|to)\b/.test(sense),
    },
    {
      key: "cedict.particle",
      type: "particle",
      matches: (sense) =>
        /^\(?(?:(?:modal|sentence-final|final|aspect|structural|question|interrogative|possessive|emphatic|exclamatory|classical|literary) )+particle\b(?! physics)/i.test(sense)
        || /^\(?particle (?:used|indicating|expressing|marking|denoting|placed|after|before|at|of|similar|introducing|in|equivalent|calling)\b/i.test(sense),
    },
    { key: "cedict.preposition", type: "preposition", matches: (sense) => /^\(preposition\) /.test(sense) },
  ],
  cvdict: [
    { key: "cvdict.idiom", type: "idiom", matches: (sense) => sense.includes("(thành ngữ)") },
    { key: "cvdict.proverb", type: "proverb", matches: (sense) => sense.includes("(tục ngữ)") },
    {
      key: "cvdict.onomatopoeia",
      type: "onomatopoeia",
      matches: (sense) => sense.includes("(từ tượng thanh)") || sense.includes("(tượng thanh)"),
    },
    {
      key: "cvdict.classifier",
      type: "classifier",
      matches: (sense) =>
        /^lượng từ cho\b/.test(sense)
        || /^\(lượng từ\)/.test(sense)
        || (/^lượng từ:/.test(sense) && !/[\[|]/.test(sense)),
    },
    {
      key: "cvdict.interjection",
      type: "interjection",
      matches: (sense) =>
        /^\(thán từ\)/.test(sense)
        || /^thán từ (?:biểu thị|thể hiện|chỉ|dùng)(?=$|[^\p{L}\p{N}_])/u.test(sense),
    },
    {
      key: "cvdict.particle",
      type: "particle",
      matches: (sense) => /^\(?trợ từ(?=$|[^\p{L}\p{N}_])/u.test(sense),
    },
    { key: "cvdict.conjunction", type: "conjunction", matches: (sense) => /^\(liên từ\)/.test(sense) },
    { key: "cvdict.preposition", type: "preposition", matches: (sense) => /^\(giới từ\)/.test(sense) },
    { key: "cvdict.adverb", type: "adverb", matches: (sense) => /^\(phó từ\)/.test(sense) },
    { key: "cvdict.verb", type: "verb", matches: (sense) => sense.endsWith(" (động từ)") },
  ],
};

const POS_NAME_ONLY = new Set([
  "adverb",
  "idiom",
  "proverb",
  "classifier",
  "interjection",
  "particle",
  "modal particle",
  "sentence-final particle",
  "final particle",
  "aspect particle",
  "structural particle",
  "question particle",
  "interrogative particle",
  "possessive particle",
  "emphatic particle",
  "exclamatory particle",
  "classical particle",
  "literary particle",
  "conjunction",
  "preposition",
  "noun",
  "verb",
  "adjective",
  "pronoun",
  "auxiliary verb",
  "numeral",
  "prefix",
  "suffix",
  "measure word",
  "onomatopoeia",
  "onom.",
  "phó từ",
  "thành ngữ",
  "tục ngữ",
  "lượng từ",
  "thán từ",
  "thán từ (loại từ)",
  "trợ từ",
  "liên từ",
  "giới từ",
  "danh từ",
  "động từ",
  "tính từ",
  "đại từ",
  "số từ",
  "tiền tố",
  "hậu tố",
  "từ tượng thanh",
  "tượng thanh",
  "连词",
  "介词",
  "感叹词",
  "副词",
  "名词",
  "动词",
  "形容词",
  "代词",
  "量词",
  "助词",
  "拟声词",
  "成语",
  "谚语",
  "前缀",
  "后缀",
  "助动词",
  "lượng từ:",
  "lượng từ cho",
]);

function stripLeadingParentheticals(sense: string): string {
  let text = sense.trim();
  while (text.startsWith("(")) {
    let depth = 0;
    let end = -1;
    for (let i = 0; i < text.length; i++) {
      if (text[i] === "(") depth++;
      else if (text[i] === ")" && --depth === 0) {
        end = i;
        break;
      }
    }
    if (end < 0) break;
    text = text.slice(end + 1).trimStart();
  }
  return text;
}

function onlyLeadingParentheticalsArePosNames(sense: string): boolean {
  const labels: string[] = [];
  let remaining = sense.trim();
  while (remaining.startsWith("(")) {
    let depth = 0;
    let end = -1;
    for (let index = 0; index < remaining.length; index++) {
      if (remaining[index] === "(") depth++;
      else if (remaining[index] === ")" && --depth === 0) {
        end = index;
        break;
      }
    }
    if (end < 0) return false;
    labels.push(remaining.slice(1, end).trim());
    remaining = remaining.slice(end + 1).trimStart();
  }
  return remaining === "" && labels.length > 0 && labels.every((label) => POS_NAME_ONLY.has(label));
}

export type SenseEvidence = {
  types: CanonicalWordType[];
  ruleKeys: string[];
  exclusions: string[];
};

export function classifySenses(source: EvidenceSource, senses: string[]): SenseEvidence {
  const types = new Set<CanonicalWordType>();
  const ruleKeys = new Set<string>();
  const exclusions = new Set<string>();

  for (const rawSense of senses) {
    const sense = rawSense.trim();
    if (!sense) continue;
    const hasReference = /\b(?:CL|LT):/.test(sense);
    const isPosNameOnly =
      POS_NAME_ONLY.has(stripLeadingParentheticals(sense))
      || onlyLeadingParentheticalsArePosNames(sense);
    if (hasReference) exclusions.add("global.cl-lt-reference");
    if (isPosNameOnly) exclusions.add("global.pos-name-only");
    if (hasReference || isPosNameOnly) continue;
    for (const rule of RULES[source]) {
      if (!rule.matches(sense)) continue;
      ruleKeys.add(rule.key);
      types.add(rule.type);
    }
  }

  return {
    types: CANONICAL_WORD_TYPE_ORDER.filter((type) => types.has(type)),
    ruleKeys: [...ruleKeys],
    exclusions: [...exclusions],
  };
}

export const EVIDENCE_RULE_KEYS = [
  "global.cl-lt-reference",
  "global.pos-name-only",
  ...Object.values(RULES).flatMap((rules) => rules.map((rule) => rule.key)),
  "wiktionary.idiom",
  "wiktionary.adverb",
  "wiktionary.noun",
  "wiktionary.conjunction",
] as const;
