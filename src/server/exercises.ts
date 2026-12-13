import type { Exercise, ExerciseKey, ExerciseType, Label, Option } from "./types";

export type LessonWordData = {
  id: string;
  simplified: string;
  pinyin: string;
  meaningEn: string | null;
  meaningVi: string | null;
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

const CHOICE_CYCLE: Exclude<ExerciseType, "matching">[] = ["mc_meaning", "hanzi_to_pinyin", "pinyin_to_hanzi", "listening"];
export const EXERCISE_TYPES: readonly ExerciseType[] = [...CHOICE_CYCLE, "matching"];
const MATCH_SIZE = 4;

const hasMeaning = (w: LessonWordData) => Boolean(w.meaningEn || w.meaningVi);
const meaningLabel = (w: LessonWordData): Label => ({ en: w.meaningEn, vi: w.meaningVi });

function distinctBy(words: LessonWordData[], key: (w: LessonWordData) => string): LessonWordData[] {
  const seen = new Set<string>();
  return words.filter((w) => {
    const k = key(w);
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

/**
 * One exercise per lesson word with mixed choice types; the last slot is a matching
 * exercise over four of the lesson's words. A 10-word lesson gives 10 exercises.
 * `reviewWords` (from earlier lessons) are interleaved as extra choice exercises.
 */
export function generateExercises(
  lessonWords: LessonWordData[],
  pool: LessonWordData[],
  rng: Rng,
  reviewWords: LessonWordData[] = [],
): { exercises: Exercise[]; keys: ExerciseKey[] } {
  const exercises: Exercise[] = [];
  const keys: ExerciseKey[] = [];
  const words = shuffle(lessonWords, rng);
  const fullPool = distinctBy([...lessonWords, ...pool], (w) => w.id);

  const matchWords = pickDistinct(words.filter(hasMeaning), [], meaningClash, MATCH_SIZE);
  const useMatching = matchWords.length === MATCH_SIZE;
  // Matching takes the place of one choice question, for a word the matching exercise already covers.
  const asked = useMatching ? words.filter((w) => w !== matchWords[0]) : words;

  const choiceWords = reviewWords.length ? shuffle([...asked, ...reviewWords], rng) : asked;
  const reviewIds = new Set(reviewWords.map((w) => w.id));

  for (let i = 0; i < choiceWords.length; i++) {
    const w = choiceWords[i]!;
    let type = CHOICE_CYCLE[i % CHOICE_CYCLE.length]!;
    if (type === "mc_meaning" && !hasMeaning(w)) type = "hanzi_to_pinyin";
    const index = exercises.length;
    let options: Option[];
    let prompt: { hanzi?: string; pinyin?: string; audioText?: string };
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
