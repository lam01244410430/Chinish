export const WORDS_PER_LESSON = 10;
export const LESSONS_PER_UNIT = 5;
export const PASS_SCORE = 0.8;
export const XP_PER_CORRECT = 10;

/** Cuts an ordered list of term ids into units of lessons. A short tail (< 8 words) joins the last lesson. */
export function planLevel(termIds: string[]): string[][][] {
  const lessons: string[][] = [];
  for (let i = 0; i < termIds.length; i += WORDS_PER_LESSON) lessons.push(termIds.slice(i, i + WORDS_PER_LESSON));
  const tail = lessons[lessons.length - 1];
  if (lessons.length > 1 && tail && tail.length < 8 && tail.length + WORDS_PER_LESSON <= 12) {
    lessons.pop();
    lessons[lessons.length - 1]!.push(...tail);
  }
  const units: string[][][] = [];
  for (let i = 0; i < lessons.length; i += LESSONS_PER_UNIT) units.push(lessons.slice(i, i + LESSONS_PER_UNIT));
  return units;
}

export type LessonStatus = "locked" | "unlocked" | "completed";

/** Lesson statuses in path order. `bestScores[i]` is the user's best score for lesson i, if any. */
export function lessonStatuses(bestScores: (number | null)[]): LessonStatus[] {
  const out: LessonStatus[] = [];
  let previousPassed = true;
  for (const score of bestScores) {
    const passed = score !== null && score >= PASS_SCORE;
    out.push(passed ? "completed" : previousPassed ? "unlocked" : "locked");
    previousPassed = passed;
  }
  return out;
}
