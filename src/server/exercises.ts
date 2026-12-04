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

function pickDistractors(
  target: LessonWordData,
  pool: LessonWordData[],
  key: (w: LessonWordData) => string,
  count: number,
  rng: Rng,
  filter: (w: LessonWordData) => boolean = () => true,
): LessonWordData[] {
  const candidates = distinctBy(
    shuffle(pool, rng).filter((w) => w.id !== target.id && key(w) !== key(target) && filter(w)),
    key,
  );
  return candidates.slice(0, count);
}

/**
 * One exercise per lesson word with mixed choice types; the last slot is a matching
 * exercise over four of the lesson's words. A 10-word lesson gives 10 exercises.
 */
export function generateExercises(
  lessonWords: LessonWordData[],
  pool: LessonWordData[],
  rng: Rng,
): { exercises: Exercise[]; keys: ExerciseKey[] } {
  const exercises: Exercise[] = [];
  const keys: ExerciseKey[] = [];
  const words = shuffle(lessonWords, rng);
  const fullPool = distinctBy([...lessonWords, ...pool], (w) => w.id);

  const matchWords = distinctBy(words.filter(hasMeaning), (w) => w.simplified)
    .filter((w, _i, all) => all.filter((o) => (o.meaningEn ?? o.meaningVi) === (w.meaningEn ?? w.meaningVi)).length === 1)
    .slice(0, MATCH_SIZE);
  const useMatching = matchWords.length === MATCH_SIZE;
  const choiceCount = useMatching ? words.length - 1 : words.length;

  for (let i = 0; i < choiceCount; i++) {
    const w = words[i]!;
    let type = CHOICE_CYCLE[i % CHOICE_CYCLE.length]!;
    if (type === "mc_meaning" && !hasMeaning(w)) type = "hanzi_to_pinyin";
    const index = exercises.length;
    let options: Option[];
    let prompt: { hanzi?: string; pinyin?: string; audioText?: string };
    if (type === "mc_meaning") {
      const key = (x: LessonWordData) => x.meaningEn ?? x.meaningVi ?? "";
      const ds = pickDistractors(w, fullPool, key, 3, rng, hasMeaning);
      options = shuffle([w, ...ds], rng).map((x) => ({ id: x.id, label: meaningLabel(x) }));
      prompt = { hanzi: w.simplified, pinyin: w.pinyin };
    } else if (type === "hanzi_to_pinyin") {
      const ds = pickDistractors(w, fullPool, (x) => x.pinyin, 3, rng);
      options = shuffle([w, ...ds], rng).map((x) => ({ id: x.id, label: { zh: x.pinyin } }));
      prompt = { hanzi: w.simplified };
    } else {
      const ds = pickDistractors(w, fullPool, (x) => x.simplified, 3, rng, (x) => x.pinyin !== w.pinyin);
      options = shuffle([w, ...ds], rng).map((x) => ({ id: x.id, label: { zh: x.simplified } }));
      prompt = type === "listening" ? { audioText: w.simplified, pinyin: w.pinyin } : { pinyin: w.pinyin };
    }
    exercises.push({ index, type, prompt, options });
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
