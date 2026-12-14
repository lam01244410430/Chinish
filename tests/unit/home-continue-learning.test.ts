import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { db } from "@/server/db";
import { getHomeContinueLearning } from "@/server/path";
import { answerExercise, getHomeLessonAttempt, prepareLessonSubmission, startLesson } from "@/server/lessons";
import type { ExerciseKey } from "@/server/types";

const lessonId = "hsk1-u1-l1";

it("selects the newest usable unlocked attempt, counting only valid first answers", async () => {
  const user = await db.user.create({ data: { email: `${randomUUID()}@example.com` } });
  try {
    await db.userProgress.create({ data: { userId: user.id } });
    expect(await getHomeContinueLearning(user.id)).toEqual({ state: "empty" });
    const older = await startLesson(user.id, lessonId, 42);
    const newest = await startLesson(user.id, lessonId, 43);
    await db.lessonAttempt.update({ where: { id: older.attemptId }, data: {
      startedAt: new Date(1),
      answers: { "0": { answer: "choice", correct: true }, "1": { answer: { left: "right" }, correct: false },
        "2": { answer: 42, correct: true }, "00": { answer: "choice", correct: true },
        "3": { answer: "choice", correct: "true" }, "99": { answer: "choice", correct: true } },
    } });
    await db.lessonAttempt.update({ where: { id: newest.attemptId }, data: { startedAt: new Date(2), answers: [] } });

    expect(await getHomeContinueLearning(user.id)).toMatchObject({
      state: "resume", lesson: { id: lessonId, level: 1, unit: 1, index: 1 },
      attemptId: older.attemptId, answered: 2, total: 10, percent: 20,
    });
    const restored = await getHomeLessonAttempt(user.id, lessonId, older.attemptId);
    expect(restored).toEqual({ attemptId: older.attemptId, level: 1, exercises: older.exercises, answers: {
      "0": { answer: "choice", correct: true }, "1": { answer: { left: "right" }, correct: false },
    } });
    expect(await getHomeLessonAttempt("foreign", lessonId, older.attemptId)).toBeNull();
    expect(await answerExercise(user.id, lessonId, older.attemptId, 2, "wrong")).toMatchObject({ correct: false });
    expect(await getHomeContinueLearning(user.id)).toMatchObject({ state: "resume", answered: 3 });

    await db.lessonAttempt.update({ where: { id: older.attemptId }, data: { completedAt: new Date() } });
    expect(await getHomeLessonAttempt(user.id, lessonId, older.attemptId)).toBeNull();
    expect(await getHomeContinueLearning(user.id)).toMatchObject({ state: "next" });
    await db.lessonProgress.create({ data: { userId: user.id, lessonId, bestScore: 0.7, status: "unlocked" } });
    expect(await getHomeContinueLearning(user.id)).toMatchObject({ state: "retry" });
    await db.lessonProgress.update({ where: { userId_lessonId: { userId: user.id, lessonId } }, data: { bestScore: 0.8 } });
    expect(await getHomeContinueLearning(user.id)).toMatchObject({ state: "next", lesson: { id: "hsk1-u1-l2" } });
  } finally {
    await db.user.delete({ where: { id: user.id } });
  }
});

it("keeps valid first answers and replaces malformed entries when persisting a submission", async () => {
  const user = await db.user.create({ data: { email: `${randomUUID()}@example.com` } });
  try {
    const { attemptId } = await startLesson(user.id, lessonId, 42);
    const attempt = await db.lessonAttempt.update({ where: { id: attemptId }, data: { answers: {
      "0": { answer: 42, correct: true },
      "1": { answer: "wrong", correct: false },
    } } });
    const keys = (attempt.exercises as unknown as { keys: ExerciseKey[] }).keys;
    const ledger = Object.fromEntries(keys.map((key, index) => [index, key.type === "matching" ? key.pairs : key.correct]));
    const submission = await prepareLessonSubmission(user.id, lessonId, attemptId, ledger);
    expect(submission.result.correct).toBe(9);
    expect((await submission.persist()).correct).toBe(9);
  } finally {
    await db.user.delete({ where: { id: user.id } });
  }
});
