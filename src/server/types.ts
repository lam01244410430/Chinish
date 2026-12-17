import type { HanziTreeNode } from "./hanzi-tree";

export type WordSummary = {
  id: string;
  simplified: string;
  traditional: string;
  pinyin: string;
  pinyinNumbered?: string;
  hanViet: string | null;
  meaningEn: string | null;
  meaningVi: string | null;
  hskLevel: number | null;
};

export type WordSenseDetail = {
  id: string;
  ordinal: number;
  pos: string | null;
  meaningVi: string | null;
  meaningEn: string | null;
  source: string;
  sourceRef: string;
  definitionZh?: string | null;
  grammarPattern?: string | null;
};

export type CharacterRadical = { char: string; hanViet: string | null };

export type ClassifierSpelling = {
  traditional: string;
  simplified: string;
  pinyinNumbered: string;
};

export type WordClassifier = ClassifierSpelling & {
  wordId: string | null;
  pinyin: string;
  annotations: { text: string; language: "vi" | "en"; source: string; sourceRef: string | null }[];
};

export type WordRelationDetail = { word: WordSummary; source: string; sourceRef: string };

/**
 * One near-synonym distinction, oriented for the word being viewed:
 * `currentNote` describes that word, `otherNote` the paired word. The
 * stored pair order and its internal `source` never reach the client.
 * Null same/notes mean the corresponding UI block is omitted.
 */
export type WordDistinctionDetail = {
  id: string;
  ordinal: number;
  other: WordSummary;
  same: string | null;
  currentNote: string | null;
  otherNote: string | null;
};

export type WordDetail = {
  id: string;
  simplified: string;
  traditional: string;
  pinyin: string;
  pinyinNumbered: string;
  hanViet: string | null;
  pos: string[];
  meaningEn: string[];
  meaningVi: string[];
  hskLevel: number | null;
  radicals: CharacterRadical[];
  characterRadicals?: Record<string, CharacterRadical>;
  classifiers?: WordClassifier[];
  displayMeanings?: { vi: string[]; en: string[] };
  tree: HanziTreeNode | null;
  senses: WordSenseDetail[];
  synonyms: WordRelationDetail[];
  antonyms: WordRelationDetail[];
  distinctions: WordDistinctionDetail[];
  examples: { id: string; textZh: string; pinyin: string | null; translationEn: string | null; translationVi: string | null; source: string; senseId: string | null; sourceRef: string | null; textLanguage?: "zh-Hans" | "zh-Hant" }[];
};

export type Label = { zh?: string; en?: string | null; vi?: string | null };
export type Option = { id: string; label: Label };

export type ExerciseType = "mc_meaning" | "hanzi_to_pinyin" | "pinyin_to_hanzi" | "listening" | "arrange_chars" | "translate_vi" | "translate_zh" | "matching";

export type ChoiceExercise = {
  index: number;
  type: Exclude<ExerciseType, "matching" | "arrange_chars">;
  prompt: { hanzi?: string; pinyin?: string; audioText?: string; translation?: Label };
  options: Option[];
  /** Word comes from an earlier lesson (interleaved review). */
  review?: boolean;
};
export type ArrangeCharsExercise = {
  index: number;
  type: "arrange_chars";
  prompt: { meaning: Label; pinyin: string };
  tokens: { id: string; text: string }[];
  /** Word comes from an earlier lesson (interleaved review). */
  review?: boolean;
};
export type MatchingExercise = { index: number; type: "matching"; left: Option[]; right: Option[] };
export type Exercise = ChoiceExercise | ArrangeCharsExercise | MatchingExercise;

/** Stored with the attempt; never sent to the client before the answer. */
export type ExerciseKey =
  | { type: Exclude<ExerciseType, "matching">; wordIds: string[]; correct: string }
  | { type: "matching"; wordIds: string[]; pairs: Record<string, string> };

export type Answer = string | Record<string, string>;

export type ExplanationWord = {
  id: string; simplified: string; pinyin: string; meaningEn: string[]; meaningVi: string[];
};
export type LessonAnswerFeedback = {
  correct: boolean;
  correctAnswer: string | Record<string, string>;
  explanation: { words: ExplanationWord[] };
};
