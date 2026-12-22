import { expect, it } from "vitest";
import { db } from "@/server/db";
import { createUser } from "@/server/users";
import { answerExercise, getLessonAttemptStatus, prepareLessonAnswer, prepareLessonSubmission, startLesson } from "@/server/lessons";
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

it("awards repeat attempts only the XP they add over the best score so far", async () => {
  const user = await createUser({ email: `lesson-repeat-${Date.now()}@example.com`, password: "password123" });
  const lessonId = "hsk1-u1-l1";
  try {
    const xpOf = () => db.userProgress.findUniqueOrThrow({ where: { userId: user.id } }).then((p) => p.xp);
    const run = async (wrongIndexes: number[]) => {
      const { attemptId } = await startLesson(user.id, lessonId, 42);
      const attempt = await db.lessonAttempt.findUniqueOrThrow({ where: { id: attemptId } });
      const keys = (attempt.exercises as unknown as { keys: ExerciseKey[] }).keys;
      const answers = Object.fromEntries(keys.map((key, i) => [i, wrongIndexes.includes(i) ? "wrong" : key.type === "matching" ? key.pairs : key.correct]));
      return (await prepareLessonSubmission(user.id, lessonId, attemptId, answers));
    };

    // First attempt 9/10: full XP for every correct answer.
    const first = await run([0]);
    expect(first.result).toMatchObject({ correct: 9, xpEarned: 90 });
    await first.persist();
    expect(await xpOf()).toBe(90);

    // Repeat with 10/10: only the one added correct answer earns XP.
    const second = await run([]);
    expect(second.result).toMatchObject({ correct: 10, xpEarned: 10 });
    await second.persist();
    expect(await xpOf()).toBe(100);

    // Another perfect repeat adds nothing, so replaying cannot farm XP.
    const third = await run([]);
    expect(third.result).toMatchObject({ correct: 10, xpEarned: 0 });
    await third.persist();
    expect(await xpOf()).toBe(100);
  } finally { await db.user.delete({ where: { id: user.id } }); }
});

it("identifies closed attempts on resume and rejects answers with a recoverable code", async () => {
  const user = await createUser({ email: `lesson-closed-${Date.now()}@example.com`, password: "password123" });
  const lessonId = "hsk1-u1-l1";
  try {
    const { attemptId } = await startLesson(user.id, lessonId, 42);
    expect(await getLessonAttemptStatus(user.id, lessonId, attemptId)).toEqual({ closed: false });
    await expect(getLessonAttemptStatus("another-user", lessonId, attemptId)).rejects.toMatchObject({ status: 404 });
    await expect(getLessonAttemptStatus(user.id, "another-lesson", attemptId)).rejects.toMatchObject({ status: 404 });
    const pending = await prepareLessonAnswer(user.id, lessonId, attemptId, 0, "wrong");
    await (await prepareLessonSubmission(user.id, lessonId, attemptId, {})).persist();
    expect(await getLessonAttemptStatus(user.id, lessonId, attemptId)).toEqual({ closed: true });
    await expect(prepareLessonAnswer(user.id, lessonId, attemptId, 0, "wrong")).rejects.toMatchObject({ status: 409, code: "attempt_closed" });
    await expect(pending.persist()).rejects.toMatchObject({ code: "attempt_closed" });
  } finally { await db.user.delete({ where: { id: user.id } }); }
});
