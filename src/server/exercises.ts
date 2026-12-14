import type { ArrangeCharsExercise, ChoiceExercise, Exercise, ExerciseKey, ExerciseType, Label, Option } from "./types";

export type LessonExampleData = {
  id: string;
  textZh: string;
  translationEn: string | null;
  translationVi: string | null;
};

export type LessonWordData = {
  id: string;
  simplified: string;
  pinyin: string;
  meaningEn: string | null;
  meaningVi: string | null;
  examples?: LessonExampleData[];
};

export type Rng = () => number;

/** Small deterministic PRNG (mulberry32) so attempts can be reproduced in tests. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

type ChoiceType = Exclude<ExerciseType, "matching" | "arrange_chars">;
const CHOICE_CYCLE: ChoiceType[] = ["mc_meaning", "hanzi_to_pinyin", "pinyin_to_hanzi", "listening"];
const HARD_CYCLE: Array<"arrange_chars" | "translate_vi" | "translate_zh"> = ["arrange_chars", "translate_vi", "translate_zh"];
export const EXERCISE_TYPES: readonly ExerciseType[] = [...CHOICE_CYCLE, ...HARD_CYCLE, "matching"];
const MATCH_SIZE = 4;

const hasMeaning = (w: LessonWordData) => Boolean(w.meaningEn || w.meaningVi);
const meaningLabel = (w: LessonWordData): Label => ({ en: w.meaningEn, vi: w.meaningVi });

function distinctBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const k = key(item);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

type Clash = (a: LessonWordData, b: LessonWordData) => boolean;

/** Same meaning in either language, or another sense of the same Hanzi, would make two options valid. */
const meaningClash: Clash = (a, b) =>
  a.simplified === b.simplified || Boolean((a.meaningEn && a.meaningEn === b.meaningEn) || (a.meaningVi && a.meaningVi === b.meaningVi));
/** Same pinyin or same Hanzi (a polyphone such as 还 hái / huán) would make two options valid. */
const formClash: Clash = (a, b) => a.pinyin === b.pinyin || a.simplified === b.simplified;

/** Picks words that clash neither with each other nor with any word in `taken`. */
function pickDistinct(candidates: LessonWordData[], taken: LessonWordData[], clash: Clash, count: number): LessonWordData[] {
  const picked: LessonWordData[] = [];
  for (const w of candidates) {
    if (picked.length === count) break;
    if ([...taken, ...picked].some((o) => o.id === w.id || clash(o, w))) continue;
    picked.push(w);
  }
  return picked;
}

type BuiltExercise =
  | { kind: "choice"; type: ChoiceType; prompt: ChoiceExercise["prompt"]; options: Option[]; correct: string }
  | { kind: "arrange"; prompt: ArrangeCharsExercise["prompt"]; tokens: ArrangeCharsExercise["tokens"]; correct: string };

function arrangeExercise(w: LessonWordData, rng: Rng): BuiltExercise | null {
  if (!hasMeaning(w)) return null;
  const chars = [...w.simplified];
  if (chars.length < 2 || new Set(chars).size < 2) return null;
  const ids = new Set<string>();
  while (ids.size < chars.length) ids.add(`t${Math.floor(rng() * 0xffffffff).toString(36)}`);
  const base = chars.map((text, index) => ({ id: [...ids][index]!, text }));
  let tokens = shuffle(base, rng);
  for (let attempt = 0; attempt < 8 && tokens.map((token) => token.text).join("") === w.simplified; attempt++) {
    tokens = shuffle(base, rng);
  }
  if (tokens.map((token) => token.text).join("") === w.simplified) {
    const different = tokens.findIndex((token) => token.text !== tokens[0]!.text);
    [tokens[0], tokens[different]] = [tokens[different]!, tokens[0]!];
  }
  return {
    kind: "arrange",
    prompt: { meaning: meaningLabel(w), pinyin: w.pinyin },
    tokens,
    correct: w.simplified,
  };
}

type SentenceEntry = LessonExampleData & { wordId: string };

function sentenceBank(words: LessonWordData[]): SentenceEntry[] {
  return distinctBy(words.flatMap((w) => (w.examples ?? []).map((example) => ({ ...example, wordId: w.id }))), (entry) => entry.textZh);
}

function pickExample(w: LessonWordData, rng: Rng, difficulty: number): LessonExampleData | null {
  const examples = [...(w.examples ?? [])].filter((example) => example.translationVi || example.translationEn)
    .sort((a, b) => a.textZh.length - b.textZh.length || a.id.localeCompare(b.id));
  if (!examples.length) return null;
  const hardest = examples.length - 1;
  const base = Math.min(hardest, Math.floor(difficulty * hardest));
  const jitter = hardest > base && rng() < 0.5 ? 1 : 0;
  return examples[Math.min(hardest, base + jitter)]!;
}

function normalizedTranslation(value: string | null) {
  return value?.normalize("NFKC").toLocaleLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "") ?? null;
}

function sentenceDistractors(target: LessonWordData, correct: LessonExampleData, bank: SentenceEntry[], rng: Rng, count: number) {
  const correctKeys = new Set([correct.translationVi, correct.translationEn].map(normalizedTranslation).filter(Boolean));
  const candidates = shuffle(bank.filter((entry) => entry.wordId !== target.id && entry.textZh !== correct.textZh
    && !correctKeys.has(normalizedTranslation(entry.translationVi)) && !correctKeys.has(normalizedTranslation(entry.translationEn))), rng);
  return distinctBy(candidates, (entry) => normalizedTranslation(entry.translationVi) ?? normalizedTranslation(entry.translationEn) ?? entry.textZh).slice(0, count);
}

function translationExercise(type: "translate_vi" | "translate_zh", w: LessonWordData, bank: SentenceEntry[], rng: Rng, difficulty: number): BuiltExercise | null {
  const correct = pickExample(w, rng, difficulty);
  if (!correct) return null;
  const distractors = sentenceDistractors(w, correct, bank, rng, 3);
  if (distractors.length < 3) return null;
  const examples = shuffle([{ ...correct, wordId: w.id }, ...distractors], rng);
  if (type === "translate_vi") {
    return {
      kind: "choice", type,
      prompt: { hanzi: correct.textZh },
      options: examples.map((example) => ({ id: example.id, label: { vi: example.translationVi, en: example.translationEn } })),
      correct: correct.id,
    };
  }
  return {
    kind: "choice", type,
    prompt: { translation: { vi: correct.translationVi, en: correct.translationEn } },
    options: examples.map((example) => ({ id: example.id, label: { zh: example.textZh } })),
    correct: correct.id,
  };
}

function hardExercise(preferred: "arrange_chars" | "translate_vi" | "translate_zh", w: LessonWordData, bank: SentenceEntry[], rng: Rng, difficulty: number): BuiltExercise | null {
  const order = [preferred, ...HARD_CYCLE.filter((type) => type !== preferred)];
  for (const type of order) {
    const built = type === "arrange_chars" ? arrangeExercise(w, rng) : translationExercise(type, w, bank, rng, difficulty);
    if (built) return built;
  }
  return null;
}

/**
 * One exercise per lesson word. Questions move from recognition to production inside
 * the lesson, while `difficulty` (0..1 across the whole path) increases the share of
 * arrangement and sentence-translation work. The final slot is a matching capstone.
 */
export function generateExercises(
  lessonWords: LessonWordData[],
  pool: LessonWordData[],
  rng: Rng,
  reviewWords: LessonWordData[] = [],
  difficulty = 0,
): { exercises: Exercise[]; keys: ExerciseKey[] } {
  const exercises: Exercise[] = [];
  const keys: ExerciseKey[] = [];
  const words = shuffle(lessonWords, rng);
  const fullPool = distinctBy([...lessonWords, ...pool], (w) => w.id);
  const sentences = sentenceBank([...lessonWords, ...reviewWords, ...pool]);
  const levelDifficulty = Math.min(1, Math.max(0, difficulty));

  const matchWords = pickDistinct(words.filter(hasMeaning), [], meaningClash, MATCH_SIZE);
  const useMatching = matchWords.length === MATCH_SIZE;
  // Matching takes the place of one choice question, for a word the matching exercise already covers.
  const asked = useMatching ? words.filter((w) => w !== matchWords[0]) : words;

  const shuffledWords = reviewWords.length ? shuffle([...asked, ...reviewWords], rng) : asked;
  const reviewIds = new Set(reviewWords.map((w) => w.id));
  const hardCount = shuffledWords.length > 2
    ? Math.max(1, Math.round(shuffledWords.length * (0.2 + levelDifficulty * 0.5)))
    : 0;
  const remainingWords = [...shuffledWords];
  const hardWords: LessonWordData[] = [];
  const canArrange = (w: LessonWordData) => [...w.simplified].length > 1 && hasMeaning(w);
  const canTranslate = (w: LessonWordData) => (w.examples?.length ?? 0) > 0;
  for (let slot = 0; slot < hardCount; slot++) {
    const preferred = HARD_CYCLE[slot % HARD_CYCLE.length]!;
    const capable = (w: LessonWordData) => preferred === "arrange_chars" ? canArrange(w) : canTranslate(w);
    const index = remainingWords.findIndex(capable) >= 0
      ? remainingWords.findIndex(capable)
      : remainingWords.findIndex((w) => canArrange(w) || canTranslate(w));
    if (index >= 0) hardWords.push(...remainingWords.splice(index, 1));
  }
  const choiceWords = hardWords.length ? [...remainingWords, ...hardWords] : shuffledWords;
  const hardStart = choiceWords.length - hardCount;

  for (let i = 0; i < choiceWords.length; i++) {
    const w = choiceWords[i]!;
    const index = exercises.length;
    const hard = i >= hardStart
      ? hardExercise(HARD_CYCLE[(i - hardStart) % HARD_CYCLE.length]!, w, sentences, rng, levelDifficulty)
      : null;
    if (hard) {
      if (hard.kind === "arrange") {
        exercises.push({ index, type: "arrange_chars", prompt: hard.prompt, tokens: hard.tokens, ...(reviewIds.has(w.id) ? { review: true } : {}) });
      } else {
        exercises.push({ index, type: hard.type, prompt: hard.prompt, options: hard.options, ...(reviewIds.has(w.id) ? { review: true } : {}) });
      }
      keys.push({ type: hard.kind === "arrange" ? "arrange_chars" : hard.type, wordIds: [w.id], correct: hard.correct });
      continue;
    }

    let type = CHOICE_CYCLE[i % CHOICE_CYCLE.length]!;
    if (type === "mc_meaning" && !hasMeaning(w)) type = "hanzi_to_pinyin";
    let options: Option[];
    let prompt: ChoiceExercise["prompt"];
    if (type === "mc_meaning") {
      const ds = pickDistinct(shuffle(fullPool, rng).filter(hasMeaning), [w], meaningClash, 3);
      options = shuffle([w, ...ds], rng).map((x) => ({ id: x.id, label: meaningLabel(x) }));
      prompt = { hanzi: w.simplified, pinyin: w.pinyin };
    } else if (type === "hanzi_to_pinyin") {
      const ds = pickDistinct(shuffle(fullPool, rng), [w], formClash, 3);
      options = shuffle([w, ...ds], rng).map((x) => ({ id: x.id, label: { zh: x.pinyin } }));
      prompt = { hanzi: w.simplified };
    } else {
      const ds = pickDistinct(shuffle(fullPool, rng), [w], formClash, 3);
      options = shuffle([w, ...ds], rng).map((x) => ({ id: x.id, label: { zh: x.simplified } }));
      prompt = type === "listening" ? { audioText: w.simplified, pinyin: w.pinyin } : { pinyin: w.pinyin };
    }
    exercises.push({ index, type, prompt, options, ...(reviewIds.has(w.id) ? { review: true } : {}) });
    keys.push({ type, wordIds: [w.id], correct: w.id });
  }

  if (useMatching) {
    const index = exercises.length;
    exercises.push({
      index,
      type: "matching",
      left: shuffle(matchWords, rng).map((w) => ({ id: w.id, label: { zh: w.simplified } })),
      right: shuffle(matchWords, rng).map((w) => ({ id: w.id, label: meaningLabel(w) })),
    });
    keys.push({
      type: "matching",
      wordIds: matchWords.map((w) => w.id),
      pairs: Object.fromEntries(matchWords.map((w) => [w.id, w.id])),
    });
  }
  return { exercises, keys };
}

export function isCorrect(key: ExerciseKey, answer: unknown): boolean {
  if (key.type === "matching") {
    if (!answer || typeof answer !== "object") return false;
    const given = answer as Record<string, unknown>;
    const ids = Object.keys(key.pairs);
    return ids.length === Object.keys(given).length && ids.every((id) => given[id] === key.pairs[id]);
  }
  return answer === key.correct;
}
