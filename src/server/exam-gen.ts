import { shuffle, type LessonWordData, type Rng } from "./exercises";
import type { SectionSpec } from "./exam-spec";
import type { Label } from "./types";

export type ExamQuestionType = "l_tf" | "l_hanzi" | "l_meaning" | "r_tf" | "r_meaning" | "r_hanzi" | "w_hanzi" | "w_essay";

export type ExamQuestion = {
  number: number;
  type: ExamQuestionType;
  /** Spoken by the browser voice. For listening questions `pinyin` is shown instead when the browser has no Mandarin voice. */
  audioText?: string;
  hanzi?: string;
  pinyin?: string;
  meaning?: Label;
  /** Words to use in a free-writing task. */
  words?: string[];
  options?: { id: string; label: Label }[];
};
export type ExamPaper = { sections: (Omit<SectionSpec, "questions"> & { items: ExamQuestion[] })[] };
/** Question number -> correct option id or Hanzi. Free-writing tasks have no key. */
export type ExamKeys = Record<string, string>;

export const TRUE = "T";
export const FALSE = "F";
const LETTERS = ["A", "B", "C", "D"];

const meaning = (w: LessonWordData): Label => ({ en: w.meaningEn, vi: w.meaningVi });
const sameMeaning = (a: LessonWordData, b: LessonWordData) =>
  Boolean((a.meaningEn && a.meaningEn === b.meaningEn) || (a.meaningVi && a.meaningVi === b.meaningVi));
/** Two words that could both be a right answer for the same prompt. */
const clash = (a: LessonWordData, b: LessonWordData) => a.simplified === b.simplified || a.pinyin === b.pinyin || sameMeaning(a, b);

const LISTENING: ExamQuestionType[] = ["l_tf", "l_hanzi", "l_meaning"];
const READING: ExamQuestionType[] = ["r_tf", "r_meaning", "r_hanzi"];
const ESSAY_WORDS = 5;

/**
 * Builds a practice paper with the section sizes of `spec` from vocabulary only.
 * Each section is split into equal parts, one question type per part, like the parts of a real paper.
 * `targets` are the words being tested (the paper's level); `pool` supplies distractors.
 */
export function generateExam(spec: SectionSpec[], targets: LessonWordData[], pool: LessonWordData[], rng: Rng, optionCount: number, freeWriting: boolean): { paper: ExamPaper; keys: ExamKeys } {
  const usable = shuffle(targets.filter((w) => w.meaningEn || w.meaningVi), rng);
  const others = pool.filter((w) => w.meaningEn || w.meaningVi);
  const keys: ExamKeys = {};
  let cursor = 0;
  let number = 0;
  const nextWord = () => usable[cursor++ % usable.length]!;
  const distractors = (w: LessonWordData, count: number) => {
    const picked: LessonWordData[] = [];
    for (const c of shuffle(others, rng)) {
      if (picked.length === count) break;
      if (c.id !== w.id && ![w, ...picked].some((o) => clash(o, c))) picked.push(c);
    }
    return picked;
  };

  const choice = (w: LessonWordData, label: (x: LessonWordData) => Label) => {
    const all = shuffle([w, ...distractors(w, optionCount - 1)], rng);
    keys[number] = LETTERS[all.indexOf(w)]!;
    return all.map((x, i) => ({ id: LETTERS[i]!, label: label(x) }));
  };
  const trueFalse = (w: LessonWordData) => {
    const truth = rng() < 0.5;
    const shown = truth ? w : (distractors(w, 1)[0] ?? w);
    keys[number] = shown === w ? TRUE : FALSE;
    return shown;
  };

  const build = (type: ExamQuestionType): ExamQuestion => {
    number += 1;
    if (type === "w_essay") {
      return { number, type, words: Array.from({ length: ESSAY_WORDS }, () => nextWord().simplified) };
    }
    const w = nextWord();
    switch (type) {
      case "l_tf":
        return { number, type, audioText: w.simplified, pinyin: w.pinyin, meaning: meaning(trueFalse(w)) };
      case "l_hanzi":
        return { number, type, audioText: w.simplified, pinyin: w.pinyin, options: choice(w, (x) => ({ zh: x.simplified })) };
      case "l_meaning":
        return { number, type, audioText: w.simplified, pinyin: w.pinyin, options: choice(w, meaning) };
      case "r_tf":
        return { number, type, hanzi: w.simplified, pinyin: w.pinyin, meaning: meaning(trueFalse(w)) };
      case "r_meaning":
        return { number, type, hanzi: w.simplified, options: choice(w, meaning) };
      case "r_hanzi":
        return { number, type, meaning: meaning(w), options: choice(w, (x) => ({ zh: x.simplified })) };
      default:
        keys[number] = w.simplified;
        return { number, type: "w_hanzi", pinyin: w.pinyin, meaning: meaning(w) };
    }
  };

  const sections = spec.map(({ kind, questions, minutes }) => {
    let types: ExamQuestionType[];
    if (kind === "writing") {
      // Papers with one or two writing tasks are all free writing; other papers from level 4 up end with one.
      const essays = questions <= 2 ? questions : freeWriting ? 1 : 0;
      types = [...Array<ExamQuestionType>(questions - essays).fill("w_hanzi"), ...Array<ExamQuestionType>(essays).fill("w_essay")];
    } else {
      const parts = kind === "listening" ? LISTENING : READING;
      types = Array.from({ length: questions }, (_, i) => parts[Math.min(parts.length - 1, Math.floor((i * parts.length) / questions))]!);
    }
    return { kind, minutes, items: types.map(build) };
  });
  return { paper: { sections }, keys };
}

export type SectionResult = { kind: SectionSpec["kind"]; correct: number; total: number; ungraded: number };

/** Free-writing tasks are not graded and are left out of the totals. */
export function gradeExam(paper: ExamPaper, keys: ExamKeys, answers: Record<string, string>): SectionResult[] {
  return paper.sections.map((sec) => {
    const graded = sec.items.filter((q) => keys[q.number] !== undefined);
    return {
      kind: sec.kind,
      total: graded.length,
      ungraded: sec.items.length - graded.length,
      correct: graded.filter((q) => (answers[q.number] ?? "").trim() === keys[q.number]).length,
    };
  });
}
