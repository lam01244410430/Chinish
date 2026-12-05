import { db } from "./db";
import { badRequest, forbidden, notFound } from "./errors";
import { generateExercises, isCorrect, seededRng, shuffle, type LessonWordData } from "./exercises";
import { getLessonStatuses } from "./path";
import { PASS_SCORE, XP_PER_CORRECT } from "./path-plan";
import { recordActivity } from "./progress";
import { addCard } from "./review";
import type { Answer, Exercise, ExerciseKey } from "./types";

const REVIEW_PER_LESSON = 2;

type Stored = { exercises: Exercise[]; keys: ExerciseKey[] };
type StoredAnswers = Record<string, { answer: Answer; correct: boolean }>;

const shortMeaning = (senses: string[]) => senses[0]?.split(";")[0]?.trim() || null;

const toData = (w: { id: string; simplified: string; pinyinMarks: string; meaningEn: string[]; meaningVi: string[] }): LessonWordData => ({
  id: w.id,
  simplified: w.simplified,
  pinyin: w.pinyinMarks,
  meaningEn: shortMeaning(w.meaningEn),
  meaningVi: shortMeaning(w.meaningVi),
});

const wordSelect = { id: true, simplified: true, pinyinMarks: true, meaningEn: true, meaningVi: true } as const;

export async function startLesson(userId: string, lessonId: string, seed = Math.floor(Math.random() * 2 ** 31)) {
  const lesson = await db.lesson.findUnique({
    where: { id: lessonId },
    include: { unit: true, words: { orderBy: { position: "asc" }, include: { hskTerm: { include: { word: { select: wordSelect } } } } } },
  });
  if (!lesson) throw notFound("Lesson");
  const status = (await getLessonStatuses(userId)).get(lessonId)?.status;
  if (status === "locked") throw forbidden("Lesson is locked");

  const pool = await db.word.findMany({
    where: { hskTerms: { some: { level: lesson.unit.level } } },
    select: wordSelect,
  });
  const rng = seededRng(seed);
  const words = lesson.words.map((w) => toData(w.hskTerm.word));
  // Interleave a few words from lessons already passed, so old words keep being recalled.
  const earlier = await db.lessonWord.findMany({
    where: { lesson: { pathOrder: { lt: lesson.pathOrder } } },
    select: { hskTerm: { select: { word: { select: wordSelect } } } },
  });
  const lessonIds = new Set(words.map((w) => w.id));
  const reviewWords = shuffle(earlier.map((e) => toData(e.hskTerm.word)).filter((w) => !lessonIds.has(w.id)), rng).slice(0, REVIEW_PER_LESSON);
  const { exercises, keys } = generateExercises(words, pool.map(toData), rng, reviewWords);
  const attempt = await db.lessonAttempt.create({
    data: { userId, lessonId, exercises: { exercises, keys } satisfies Stored, total: exercises.length },
  });
  return { attemptId: attempt.id, lessonId, level: lesson.unit.level, words, exercises };
}

async function loadAttempt(userId: string, lessonId: string, attemptId: string) {
  const attempt = await db.lessonAttempt.findFirst({ where: { id: attemptId, userId, lessonId } });
  if (!attempt) throw notFound("Attempt");
  return attempt;
}

export async function answerExercise(userId: string, lessonId: string, attemptId: string, exerciseIndex: number, answer: Answer) {
  const attempt = await loadAttempt(userId, lessonId, attemptId);
  if (attempt.completedAt) throw badRequest("Attempt is already submitted");
  const { keys, exercises } = attempt.exercises as unknown as Stored;
  const key = keys[exerciseIndex];
  if (!key) throw badRequest("Unknown exercise");
  const answers = attempt.answers as unknown as StoredAnswers;
  // The first answer counts; a repeated call returns the stored result.
  const existing = answers[exerciseIndex];
  const correct = existing ? existing.correct : isCorrect(key, answer);
  if (!existing) {
    answers[exerciseIndex] = { answer, correct };
    await db.lessonAttempt.update({ where: { id: attempt.id }, data: { answers } });
  }
  const exercise = exercises[exerciseIndex]!;
  const ids = exercise.type === "matching" ? [...exercise.left, ...exercise.right].map((o) => o.id) : exercise.options.map((o) => o.id);
  const words = await db.word.findMany({ where: { id: { in: [...new Set([...key.wordIds, ...ids])] } }, select: wordSelect });
  return {
    correct, correctAnswer: key.type === "matching" ? key.pairs : key.correct,
    explanation: { words: words.map((w) => ({ id: w.id, simplified: w.simplified, pinyin: w.pinyinMarks, meaningEn: w.meaningEn, meaningVi: w.meaningVi })) },
  };
}

export async function submitLesson(userId: string, lessonId: string, attemptId: string, now = new Date()) {
  const attempt = await loadAttempt(userId, lessonId, attemptId);
  const { keys } = attempt.exercises as unknown as Stored;
  const answers = attempt.answers as unknown as StoredAnswers;
  const correct = keys.filter((_k, i) => answers[i]?.correct).length;
  const score = keys.length ? correct / keys.length : 0;
  const passed = score >= PASS_SCORE;
  const xpEarned = correct * XP_PER_CORRECT;

  if (attempt.completedAt) {
    return { score: Number(attempt.score), correct: attempt.correct, total: attempt.total, passed: attempt.passed, xpEarned: attempt.xpEarned, nextLessonId: null, nextLessonUnlocked: false };
  }

  const failedWordIds = [...new Set(keys.flatMap((k, i) => (answers[i]?.correct ? [] : k.wordIds)))];
  const before = await db.lessonProgress.findUnique({ where: { userId_lessonId: { userId, lessonId } } });
  const wasPassed = before ? Number(before.bestScore) >= PASS_SCORE : false;
  const best = Math.max(score, before ? Number(before.bestScore) : 0);

  await db.$transaction(async (tx) => {
    const claimed = await tx.lessonAttempt.updateMany({
      where: { id: attempt.id, completedAt: null },
      data: { correct, score, passed, xpEarned, completedAt: now },
    });
    if (claimed.count === 0) return;
    await tx.lessonProgress.upsert({
      where: { userId_lessonId: { userId, lessonId } },
      create: { userId, lessonId, status: passed ? "completed" : "unlocked", bestScore: best, attempts: 1, completedAt: passed ? now : null },
      update: {
        status: best >= PASS_SCORE ? "completed" : "unlocked",
        bestScore: best,
        attempts: { increment: 1 },
        ...(passed && !wasPassed ? { completedAt: now } : {}),
      },
    });
    await recordActivity(tx, userId, xpEarned, now);
    for (const wordId of failedWordIds) await addCard(tx, userId, wordId, "lesson_fail", now);
  });

  const lesson = await db.lesson.findUniqueOrThrow({ where: { id: lessonId } });
  const next = await db.lesson.findFirst({ where: { pathOrder: lesson.pathOrder + 1 } });
  return { score, correct, total: keys.length, passed, xpEarned, nextLessonId: passed && next ? next.id : null, nextLessonUnlocked: passed && !wasPassed && Boolean(next) };
}
