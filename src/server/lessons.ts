import { db } from "./db";
import { ApiError, badRequest, forbidden, notFound } from "./errors";
import { generateExercises, isCorrect, seededRng, shuffle, type LessonWordData } from "./exercises";
import { lockCreditGroup, recordGroupCredits } from "./group-goals";
import { getLessonStatuses } from "./path";
import { readLessonLedger, type StoredAnswers } from "./lesson-ledger";
import { PASS_SCORE, XP_PER_CORRECT } from "./path-plan";
import { recordActivity } from "./progress";
import { addCard } from "./review";
import type { Answer, Exercise, ExerciseKey, LessonAnswerFeedback } from "./types";

const REVIEW_PER_LESSON = 2;

type Stored = { exercises: Exercise[]; keys: ExerciseKey[] };
export type HomeLessonRestore = { attemptId: string; level: number; exercises: Exercise[]; answers: StoredAnswers };

const shortMeaning = (senses: string[]) => senses[0]?.split(";")[0]?.trim() || null;

const toData = (w: { id: string; simplified: string; pinyinMarks: string; meaningEn: string[]; meaningVi: string[] }): LessonWordData => ({
  id: w.id,
  simplified: w.simplified,
  pinyin: w.pinyinMarks,
  meaningEn: shortMeaning(w.meaningEn),
  meaningVi: shortMeaning(w.meaningVi),
});

const wordSelect = { id: true, simplified: true, pinyinMarks: true, meaningEn: true, meaningVi: true } as const;

async function loadLessonContent(lessonId: string) {
  const lesson = await db.lesson.findUnique({
    where: { id: lessonId },
    include: { unit: true, words: { orderBy: { position: "asc" }, include: { hskTerm: { include: { word: { select: wordSelect } } } } } },
  });
  return lesson;
}

async function lessonExercises(lesson: NonNullable<Awaited<ReturnType<typeof loadLessonContent>>>, seed: number) {
  const pool = await db.word.findMany({
    where: { hskTerms: { some: { level: lesson.unit.level } } },
    select: wordSelect,
  });
  const rng = seededRng(seed);
  const words = lesson.words.map((w) => toData(w.hskTerm.word));
  // Interleave a few words from lessons already passed, so old words keep being recalled.
  const [earlier, totalPath, beforePath] = await Promise.all([
    db.lessonWord.findMany({
      where: { lesson: { published: true, pathOrder: { lt: lesson.pathOrder } } },
      select: { hskTerm: { select: { word: { select: wordSelect } } } },
    }),
    db.lesson.count({ where: { published: true } }),
    db.lesson.count({ where: { published: true, pathOrder: { lt: lesson.pathOrder } } }),
  ]);
  const lessonIds = new Set(words.map((w) => w.id));
  const reviewWords = shuffle(earlier.map((e) => toData(e.hskTerm.word)).filter((w) => !lessonIds.has(w.id)), rng).slice(0, REVIEW_PER_LESSON);

  const bankRotation = pool.length ? lesson.pathOrder % pool.length : 0;
  const contextualBankIds = [...pool.slice(bankRotation), ...pool.slice(0, bankRotation)].slice(0, 48).map((w) => w.id);
  const exampleWordIds = [...new Set([...words, ...reviewWords].map((w) => w.id).concat(contextualBankIds))];
  const exampleRows = exampleWordIds.length ? await db.$queryRaw<{
    id: string; wordId: string; textZh: string; translationEn: string | null; translationVi: string | null;
  }[]>`
    SELECT id, word_id AS "wordId", text_zh AS "textZh", translation_en AS "translationEn", translation_vi AS "translationVi"
    FROM (
      SELECT id, word_id, text_zh, translation_en, translation_vi,
        row_number() OVER (PARTITION BY word_id ORDER BY length(text_zh), id) AS row_number
      FROM example
      WHERE word_id = ANY(${exampleWordIds}::text[]) AND translation_vi IS NOT NULL
    ) examples
    WHERE row_number <= 6
  ` : [];
  const examplesByWord = new Map<string, { id: string; textZh: string; translationEn: string | null; translationVi: string | null }[]>();
  for (const example of exampleRows) {
    const entries = examplesByWord.get(example.wordId) ?? [];
    entries.push({ id: example.id, textZh: example.textZh, translationEn: example.translationEn, translationVi: example.translationVi });
    examplesByWord.set(example.wordId, entries);
  }
  const withExamples = (word: LessonWordData): LessonWordData => ({ ...word, examples: examplesByWord.get(word.id) ?? [] });
  const difficulty = totalPath > 1 ? beforePath / (totalPath - 1) : 0;
  const { exercises, keys } = generateExercises(words.map(withExamples), pool.map((word) => withExamples(toData(word))), rng, reviewWords.map(withExamples), difficulty);
  return { words, exercises, keys };
}

export async function previewLesson(lessonId: string, seed = 1) {
  const lesson = await loadLessonContent(lessonId);
  return lesson ? (await lessonExercises(lesson, seed)).exercises : null;
}

export async function startLesson(userId: string, lessonId: string, seed = Math.floor(Math.random() * 2 ** 31)) {
  const lesson = await loadLessonContent(lessonId);
  if (!lesson?.published) throw notFound("Lesson");
  const status = (await getLessonStatuses(userId)).get(lessonId)?.status;
  if (status !== "completed" && status !== "unlocked") throw forbidden("Lesson is locked");
  const { words, exercises, keys } = await lessonExercises(lesson, seed);
  const attempt = await db.$transaction(async (tx) => {
    const [current] = await tx.$queryRaw<{ published: boolean }[]>`SELECT published FROM lesson WHERE id = ${lessonId} FOR SHARE`;
    if (!current?.published) throw notFound("Lesson");
    return tx.lessonAttempt.create({
      data: { userId, lessonId, exercises: { exercises, keys } satisfies Stored, total: exercises.length },
    });
  });
  return { attemptId: attempt.id, lessonId, level: lesson.unit.level, words, exercises };
}

async function loadAttempt(userId: string, lessonId: string, attemptId: string) {
  const attempt = await db.lessonAttempt.findFirst({ where: { id: attemptId, userId, lessonId } });
  if (!attempt) throw notFound("Attempt");
  return attempt;
}

export async function getLessonAttemptStatus(userId: string, lessonId: string, attemptId: string) {
  const attempt = await loadAttempt(userId, lessonId, attemptId);
  return { closed: Boolean(attempt.completedAt) };
}

export async function getHomeLessonAttempt(userId: string, lessonId: string, attemptId: string): Promise<HomeLessonRestore | null> {
  try {
    const [attempt, lesson] = await Promise.all([
      loadAttempt(userId, lessonId, attemptId),
      db.lesson.findUnique({ where: { id: lessonId }, include: { unit: true } }),
    ]);
    if (attempt.completedAt || !lesson) return null;
    const status = (await getLessonStatuses(userId)).get(lessonId)?.status;
    if (status && status !== "unlocked") return null;
    const stored = attempt.exercises as unknown as Stored | null;
    const exercises = stored?.exercises;
    const answers = readLessonLedger(attempt.total, attempt.answers);
    if (!answers || !Array.isArray(exercises) || !Array.isArray(stored?.keys)
      || exercises.length !== attempt.total || stored.keys.length !== attempt.total
      || exercises.some((exercise, index) => exercise?.index !== index)) return null;
    return { attemptId, level: lesson.unit.level, exercises, answers };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

const attemptClosed = () => new ApiError(409, "attempt_closed", "Attempt is already submitted");

// XP measures mastery, not grinding: a repeat attempt earns only what it adds
// on top of the best correct count so far, so replaying an easy lesson cannot
// farm the weekly leaderboard.
function repeatSafeXp(correct: number, total: number, bestScoreBefore: number | null) {
  const previousBestCorrect = bestScoreBefore === null ? 0 : Math.round(bestScoreBefore * total);
  return Math.max(0, correct - previousBestCorrect) * XP_PER_CORRECT;
}

export async function prepareLessonAnswer(userId: string, lessonId: string, attemptId: string, exerciseIndex: number, answer: Answer) {
  const attempt = await loadAttempt(userId, lessonId, attemptId);
  if (attempt.completedAt) throw attemptClosed();
  const { keys, exercises } = attempt.exercises as unknown as Stored;
  const key = keys[exerciseIndex];
  if (!key) throw badRequest("Unknown exercise");
  const answerIndex = String(exerciseIndex);
  // The first answer counts; a repeated call returns the stored result.
  const existing = readLessonLedger(keys.length, attempt.answers)?.[answerIndex];
  const storedEntry = attempt.answers !== null && typeof attempt.answers === "object" && !Array.isArray(attempt.answers)
    ? attempt.answers[answerIndex] : undefined;
  const correct = existing ? existing.correct : isCorrect(key, answer);
  const exercise = exercises[exerciseIndex]!;
  const ids = exercise.type === "matching" ? [...exercise.left, ...exercise.right].map((o) => o.id)
    : "options" in exercise ? exercise.options.map((o) => o.id) : [];
  const orderedIds = [...new Set([...key.wordIds, ...ids])];
  const rows = await db.word.findMany({ where: { id: { in: orderedIds } }, select: wordSelect });
  const byId = new Map(rows.map((w) => [w.id, w]));
  const words = orderedIds.flatMap((id) => byId.get(id) ?? []);
  const feedback: LessonAnswerFeedback = {
    correct, correctAnswer: key.type === "matching" ? key.pairs : key.correct,
    explanation: { words: words.map((w) => ({ id: w.id, simplified: w.simplified, pinyin: w.pinyinMarks, meaningEn: w.meaningEn, meaningVi: w.meaningVi })) },
  };
  return { feedback, persist: async () => {
    if (existing) return feedback;
    // Replace a missing or malformed entry only while it matches the original read.
    const rows = await db.$queryRaw<{ answers: unknown }[]>`
      UPDATE lesson_attempt SET answers = jsonb_set(
        CASE WHEN jsonb_typeof(answers) = 'object' THEN answers ELSE '{}'::jsonb END,
        ARRAY[${answerIndex}], ${JSON.stringify({ answer, correct })}::jsonb, true
      )
      WHERE id = ${attemptId} AND user_id = ${userId} AND lesson_id = ${lessonId} AND completed_at IS NULL
        AND (answers -> ${answerIndex}::text) IS NOT DISTINCT FROM ${storedEntry === undefined ? null : JSON.stringify(storedEntry)}::jsonb
      RETURNING answers`;
    const latest = rows[0] ? null : await loadAttempt(userId, lessonId, attemptId);
    if (latest?.completedAt) throw attemptClosed();
    const saved = readLessonLedger(keys.length, rows[0]?.answers ?? latest?.answers)?.[answerIndex];
    if (!saved) throw badRequest("Answer was not saved");
    return { ...feedback, correct: saved.correct };
  } };
}

export async function answerExercise(userId: string, lessonId: string, attemptId: string, exerciseIndex: number, answer: Answer) {
  return (await prepareLessonAnswer(userId, lessonId, attemptId, exerciseIndex, answer)).persist();
}

/** Re-grade the answer ledger on the server; return before XP, progress and review writes. */
export async function prepareLessonSubmission(userId: string, lessonId: string, attemptId: string, ledger: Record<string, Answer>, now = new Date()) {
  const attempt = await loadAttempt(userId, lessonId, attemptId);
  const { keys } = attempt.exercises as unknown as Stored;
  const answers = readLessonLedger(keys.length, attempt.answers) ?? {};
  for (const [index, answer] of Object.entries(ledger)) {
    if (!/^(0|[1-9]\d*)$/.test(index) || !keys[Number(index)]) throw badRequest("Unknown exercise");
    if (!answers[index]) answers[index] = { answer, correct: isCorrect(keys[Number(index)]!, answer) };
  }
  const correct = keys.filter((_k, i) => answers[i]?.correct).length;
  const score = keys.length ? correct / keys.length : 0;
  const passed = score >= PASS_SCORE;
  const [lesson, progress] = await Promise.all([
    db.lesson.findUniqueOrThrow({ where: { id: lessonId } }),
    db.lessonProgress.findUnique({ where: { userId_lessonId: { userId, lessonId } } }),
  ]);
  const next = await db.lesson.findFirst({ where: { published: true, pathOrder: { gt: lesson.pathOrder } }, orderBy: { pathOrder: "asc" } });
  const result = attempt.completedAt
    ? { score: Number(attempt.score), correct: attempt.correct, total: attempt.total, passed: attempt.passed, xpEarned: attempt.xpEarned, nextLessonId: attempt.passed && next ? next.id : null }
    : { score, correct, total: keys.length, passed, xpEarned: repeatSafeXp(correct, keys.length, progress ? Number(progress.bestScore) : null), nextLessonId: passed && next ? next.id : null };
  return { result, persist: async () => {
    if (!attempt.completedAt) {
      // Valid first answers win, including any saved concurrently by another request.
      await db.$executeRaw`
        UPDATE lesson_attempt SET answers = ${JSON.stringify(answers)}::jsonb || coalesce((
          SELECT jsonb_object_agg(entry.key, entry.value)
          FROM jsonb_each(CASE WHEN jsonb_typeof(answers) = 'object' THEN answers ELSE '{}'::jsonb END) AS entry
          WHERE jsonb_typeof(entry.value->'correct') = 'boolean'
            AND CASE jsonb_typeof(entry.value->'answer')
              WHEN 'string' THEN true
              WHEN 'object' THEN NOT EXISTS (
                SELECT 1 FROM jsonb_each(entry.value->'answer') AS pair WHERE jsonb_typeof(pair.value) <> 'string'
              )
              ELSE false
            END
        ), '{}'::jsonb)
        WHERE id = ${attemptId} AND user_id = ${userId} AND lesson_id = ${lessonId} AND completed_at IS NULL`;
    }
    const saved = await submitLesson(userId, lessonId, attemptId, now);
    return { ...saved, nextLessonId: saved.passed && next ? next.id : null };
  } };
}

export async function submitLesson(userId: string, lessonId: string, attemptId: string, now = new Date()) {
  const attempt = await loadAttempt(userId, lessonId, attemptId);
  const { keys } = attempt.exercises as unknown as Stored;
  const answers = readLessonLedger(keys.length, attempt.answers) ?? {};
  const correct = keys.filter((_k, i) => answers[i]?.correct).length;
  const score = keys.length ? correct / keys.length : 0;
  const passed = score >= PASS_SCORE;

  if (attempt.completedAt) {
    return { score: Number(attempt.score), correct: attempt.correct, total: attempt.total, passed: attempt.passed, xpEarned: attempt.xpEarned, nextLessonId: null, nextLessonUnlocked: false };
  }

  const failedWordIds = [...new Set(keys.flatMap((k, i) => (answers[i]?.correct ? [] : k.wordIds)))];
  let xpEarned = 0;
  let wasPassed = false;
  let claimedHere = false;

  await db.$transaction(async (tx) => {
    const groupId = await lockCreditGroup(tx, userId, now);
    const claimed = await tx.lessonAttempt.updateMany({
      where: { id: attempt.id, completedAt: null },
      data: { correct, score, passed, completedAt: now },
    });
    if (claimed.count === 0) return;
    claimedHere = true;
    // Lock the progress row before reading the best score: concurrent submissions
    // of different attempts of the same lesson serialize here, so two racing
    // attempts cannot both earn XP for the same correct answers.
    // Prisma's upsert is not atomic under concurrency, so the row is created
    // with a real INSERT .. ON CONFLICT before being locked.
    await tx.$executeRaw`
      INSERT INTO lesson_progress (user_id, lesson_id, status) VALUES (${userId}, ${lessonId}, 'unlocked')
      ON CONFLICT (user_id, lesson_id) DO NOTHING`;
    const locked = await tx.$queryRaw<{ best_score: string | number }[]>`
      SELECT best_score FROM lesson_progress WHERE user_id = ${userId} AND lesson_id = ${lessonId} FOR UPDATE`;
    const bestBefore = Number(locked[0]?.best_score ?? 0);
    wasPassed = bestBefore >= PASS_SCORE;
    const best = Math.max(score, bestBefore);
    xpEarned = repeatSafeXp(correct, keys.length, bestBefore);
    await tx.lessonAttempt.update({ where: { id: attempt.id }, data: { xpEarned } });
    await tx.lessonProgress.update({
      where: { userId_lessonId: { userId, lessonId } },
      data: {
        status: best >= PASS_SCORE ? "completed" : "unlocked",
        bestScore: best,
        attempts: { increment: 1 },
        ...(passed && !wasPassed ? { completedAt: now } : {}),
      },
    });
    await recordActivity(tx, userId, xpEarned, now);
    const groupCredits = passed ? [
      { kind: "LESSONS" as const, sourceKey: lessonId },
      ...keys.flatMap((key, index) => answers[index]?.correct
        ? key.wordIds.map((sourceKey) => ({ kind: "WORDS" as const, sourceKey }))
        : []),
    ] : [];
    if (groupCredits.length) await recordGroupCredits(tx, groupId, userId, now, groupCredits);
    if (failedWordIds.length) {
      const words = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM word WHERE id = ANY(${failedWordIds}::text[]) ORDER BY id FOR KEY SHARE
      `;
      for (const { id } of words) await addCard(tx, userId, id, "lesson_fail", now);
    }
  });

  if (!claimedHere) {
    // A concurrent submission won the claim; report its stored result.
    const stored = await loadAttempt(userId, lessonId, attemptId);
    return { score: Number(stored.score), correct: stored.correct, total: stored.total, passed: stored.passed, xpEarned: stored.xpEarned, nextLessonId: null, nextLessonUnlocked: false };
  }

  const lesson = await db.lesson.findUniqueOrThrow({ where: { id: lessonId } });
  const next = await db.lesson.findFirst({ where: { published: true, pathOrder: { gt: lesson.pathOrder } }, orderBy: { pathOrder: "asc" } });
  return { score, correct, total: keys.length, passed, xpEarned, nextLessonId: passed && next ? next.id : null, nextLessonUnlocked: passed && !wasPassed && Boolean(next) };
}
