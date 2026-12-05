import { expect, it } from "vitest";
import { db } from "@/server/db";
import { createUser } from "@/server/users";
import { answerExercise, prepareLessonSubmission, startLesson } from "@/server/lessons";
import type { Answer, ExerciseKey } from "@/server/types";

it("preserves concurrent first answers and awards exactly 90 XP for 9/10 once", async () => {
  const user = await createUser({ email: `lesson-save-${Date.now()}@example.com`, password: "password123" });
  try {
    const lessonId = "hsk1-u1-l1";
    const { attemptId } = await startLesson(user.id, lessonId, 42);
    const attempt = await db.lessonAttempt.findUniqueOrThrow({ where: { id: attemptId } });
    const keys = (attempt.exercises as unknown as { keys: ExerciseKey[] }).keys;
    const answers: Record<string, Answer> = Object.fromEntries(keys.map((key, i) => [i, i === 0 ? "wrong" : key.type === "matching" ? key.pairs : key.correct]));
    await Promise.all(keys.map((_key, i) => answerExercise(user.id, lessonId, attemptId, i, answers[i]!)));
    const stored = await db.lessonAttempt.findUniqueOrThrow({ where: { id: attemptId } });
    expect(Object.keys(stored.answers as object)).toHaveLength(10);
    const first = keys[0]!;
    expect((await answerExercise(user.id, lessonId, attemptId, 0, first.type === "matching" ? first.pairs : first.correct)).correct).toBe(false);
    const a = await prepareLessonSubmission(user.id, lessonId, attemptId, answers);
    const b = await prepareLessonSubmission(user.id, lessonId, attemptId, answers);
    expect(a.result).toMatchObject({ score: 0.9, correct: 9, total: 10, xpEarned: 90, passed: true });
    await Promise.all([a.persist(), b.persist()]);
    expect((await db.userProgress.findUniqueOrThrow({ where: { userId: user.id } })).xp).toBe(90);
    expect((await db.lessonProgress.findUniqueOrThrow({ where: { userId_lessonId: { userId: user.id, lessonId } } })).attempts).toBe(1);
  } finally { await db.user.delete({ where: { id: user.id } }); }
});

it("re-grades a retained answer ledger on the server before saving any answers", async () => {
  const user = await createUser({ email: `lesson-ledger-${Date.now()}@example.com`, password: "password123" });
  try {
    const lessonId = "hsk1-u1-l1";
    const { attemptId } = await startLesson(user.id, lessonId, 1);
    const attempt = await db.lessonAttempt.findUniqueOrThrow({ where: { id: attemptId } });
    const keys = (attempt.exercises as unknown as { keys: ExerciseKey[] }).keys;
    const answers = Object.fromEntries(keys.map((key, i) => [i, key.type === "matching" ? key.pairs : key.correct]));
    const prepared = await prepareLessonSubmission(user.id, lessonId, attemptId, answers);
    expect(prepared.result).toMatchObject({ score: 1, xpEarned: 100 });
    expect((await db.lessonAttempt.findUniqueOrThrow({ where: { id: attemptId } })).answers).toEqual({});
    await prepared.persist();
    expect((await db.userProgress.findUniqueOrThrow({ where: { userId: user.id } })).xp).toBe(100);
  } finally { await db.user.delete({ where: { id: user.id } }); }
});
