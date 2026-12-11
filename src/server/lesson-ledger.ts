import type { Answer } from "./types";

export type StoredAnswers = Record<string, { answer: Answer; correct: boolean }>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isAnswer(value: unknown): value is Answer {
  return typeof value === "string" || (isRecord(value) && Object.values(value).every((entry) => typeof entry === "string"));
}

export function readLessonLedger(total: number, value: unknown): StoredAnswers | null {
  if (!Number.isInteger(total) || total <= 0 || !isRecord(value)) return null;
  const answers: StoredAnswers = {};
  for (const [key, entry] of Object.entries(value)) {
    const index = Number(key);
    if (String(index) !== key || !Number.isInteger(index) || index < 0 || index >= total) continue;
    if (isRecord(entry) && isAnswer(entry.answer) && typeof entry.correct === "boolean") {
      answers[key] = { answer: entry.answer, correct: entry.correct };
    }
  }
  return answers;
}
