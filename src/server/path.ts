import { Prisma } from "@prisma/client";
import { db } from "./db";
import { readLessonLedger } from "./lesson-ledger";
import { lessonStatuses, type LessonStatus } from "./path-plan";

/** HSK bands shown on the path. Levels without lessons are "coming soon". */
export const LEVEL_BANDS = [
  { level: 1, label: "1" },
  { level: 2, label: "2" },
  { level: 3, label: "3" },
  { level: 4, label: "4" },
  { level: 5, label: "5" },
  { level: 6, label: "6" },
  { level: 7, label: "7-9" },
];

type HomeLesson = { id: string; level: number; unit: number; index: number };

export type HomeContinueLearning =
  | { state: "guest" | "empty" | "complete" | "unavailable" }
  | { state: "next" | "retry"; lesson: HomeLesson }
  | { state: "resume"; lesson: HomeLesson; attemptId: string; answered: number; total: number; percent: number };

export async function getHomeContinueLearning(userId: string): Promise<HomeContinueLearning> {
  const lessons = await db.$queryRaw<(HomeLesson & { bestScore: number | null; started: boolean })[]>`
    SELECT l.id, u.level, u.index AS unit, l.index, p.best_score::float8 AS "bestScore",
      EXISTS (SELECT 1 FROM lesson_attempt WHERE user_id = ${userId}) AS started
    FROM lesson l JOIN unit u ON u.id = l.unit_id
    LEFT JOIN lesson_progress p ON p.lesson_id = l.id AND p.user_id = ${userId}
    WHERE l.published
    ORDER BY l.path_order`;
  if (!lessons.length) return { state: "unavailable" };
  const statuses = lessonStatuses(lessons.map((lesson) => lesson.bestScore));
  if (statuses.every((status) => status === "completed")) return { state: "complete" };
  if (!lessons[0]?.started && lessons.every((lesson) => lesson.bestScore === null)) return { state: "empty" };
  const unlocked = lessons.filter((_lesson, index) => statuses[index] === "unlocked");
  const next = unlocked[0];
  if (!next) return { state: "unavailable" };
  const [attempt] = await db.$queryRaw<{ id: string; lessonId: string; total: number; answers: unknown }[]>`
    SELECT id, lesson_id AS "lessonId", total, answers
    FROM lesson_attempt
    WHERE user_id = ${userId} AND lesson_id IN (${Prisma.join(unlocked.map((lesson) => lesson.id))})
      AND completed_at IS NULL AND total > 0 AND jsonb_typeof(answers) = 'object'
      AND CASE WHEN jsonb_typeof(exercises->'exercises') = 'array'
        AND jsonb_typeof(exercises->'keys') = 'array'
        THEN jsonb_array_length(exercises->'exercises') = total AND jsonb_array_length(exercises->'keys') = total
          AND NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(exercises->'exercises') WITH ORDINALITY AS exercise(value, position)
            WHERE jsonb_typeof(value->'index') IS DISTINCT FROM 'number'
              OR (value->>'index') IS DISTINCT FROM (position - 1)::text
          )
        ELSE false END
    ORDER BY started_at DESC, id DESC LIMIT 1`;
  const identity = ({ id, level, unit, index }: HomeLesson): HomeLesson => ({ id, level, unit, index });
  if (attempt) {
    const lesson = unlocked.find((candidate) => candidate.id === attempt.lessonId);
    const answers = readLessonLedger(attempt.total, attempt.answers);
    if (lesson && answers) {
      const answered = Object.keys(answers).length;
      return { state: "resume", lesson: identity(lesson), attemptId: attempt.id, answered, total: attempt.total,
        percent: Math.floor(100 * answered / attempt.total) };
    }
  }
  return { state: next.bestScore === null ? "next" : "retry", lesson: identity(next) };
}

export async function getLessonStatuses(userId: string): Promise<Map<string, { status: LessonStatus; bestScore: number | null }>> {
  const [lessons, progress] = await Promise.all([
    db.lesson.findMany({ where: { published: true }, orderBy: { pathOrder: "asc" }, select: { id: true } }),
    db.lessonProgress.findMany({ where: { userId } }),
  ]);
  const best = new Map(progress.map((p) => [p.lessonId, Number(p.bestScore)]));
  const scores = lessons.map((l) => best.get(l.id) ?? null);
  const statuses = lessonStatuses(scores);
  return new Map(lessons.map((l, i) => [l.id, { status: statuses[i]!, bestScore: scores[i] ?? null }]));
}

export async function getPath(userId: string) {
  const [units, statuses] = await Promise.all([
    db.unit.findMany({
      orderBy: [{ level: "asc" }, { index: "asc" }],
      include: { lessons: { orderBy: { index: "asc" }, select: { id: true, index: true } } },
    }),
    getLessonStatuses(userId),
  ]);
  return {
    levels: LEVEL_BANDS.map((band) => {
      const levelUnits = units
        .filter((u) => u.level === band.level && u.lessons.some((lesson) => statuses.has(lesson.id)))
        .map((u) => {
          const lessons = u.lessons.filter((l) => statuses.has(l.id))
            .map((l) => ({ id: l.id, index: l.index, ...statuses.get(l.id)! }));
          const status: LessonStatus = lessons.every((l) => l.status === "completed")
            ? "completed"
            : lessons.some((l) => l.status !== "locked")
              ? "unlocked"
              : "locked";
          return { id: u.id, index: u.index, status, lessons };
        });
      const all = levelUnits.flatMap((u) => u.lessons);
      const done = all.filter((l) => l.status === "completed").length;
      return {
        level: band.level,
        label: band.label,
        playable: all.length > 0,
        progressPct: all.length ? Math.round((done / all.length) * 100) : 0,
        units: levelUnits,
      };
    }),
  };
}

export async function getPracticeWord(lessonId: string) {
  const lessonWord = await db.lessonWord.findFirst({
    where: { lessonId },
    orderBy: [{ position: "asc" }, { hskTermId: "asc" }],
    select: {
      hskTerm: {
        select: {
          word: { select: { simplified: true, pinyinMarks: true } },
        },
      },
    },
  });
  return lessonWord?.hskTerm.word ?? null;
}
