export type WordSummary = {
  id: string;
  simplified: string;
  traditional: string;
  pinyin: string;
  meaningEn: string | null;
  meaningVi: string | null;
  hskLevel: number | null;
};

export type WordDetail = {
  id: string;
  simplified: string;
  traditional: string;
  pinyin: string;
  pinyinNumbered: string;
  pos: string[];
  meaningEn: string[];
  meaningVi: string[];
  hskLevel: number | null;
  examples: { id: string; textZh: string; pinyin: string | null; translationEn: string | null; translationVi: string | null; source: string }[];
};

export type Label = { zh?: string; en?: string | null; vi?: string | null };
export type Option = { id: string; label: Label };

export type ExerciseType = "mc_meaning" | "hanzi_to_pinyin" | "pinyin_to_hanzi" | "listening" | "matching";

export type ChoiceExercise = {
  index: number;
  type: Exclude<ExerciseType, "matching">;
  prompt: { hanzi?: string; pinyin?: string; audioText?: string };
  options: Option[];
  /** Word comes from an earlier lesson (interleaved review). */
  review?: boolean;
};
export type MatchingExercise = { index: number; type: "matching"; left: Option[]; right: Option[] };
export type Exercise = ChoiceExercise | MatchingExercise;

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
