import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { logAdminAction } from "./admin-audit";
import { db } from "./db";
import { utcDay } from "./streak";

const lessonWords = {
  orderBy: [{ position: "asc" }, { hskTermId: "asc" }],
  select: { hskTermId: true, hskTerm: { select: { word: { select: { simplified: true, pinyinMarks: true } } } } },
} satisfies Prisma.Lesson$wordsArgs;

export function getAdminPath() {
  return db.unit.findMany({
    orderBy: [{ level: "asc" }, { index: "asc" }],
    select: { id: true, level: true, index: true, lessons: {
      orderBy: { index: "asc" },
      select: { id: true, index: true, pathOrder: true, title: true, published: true, words: lessonWords },
    } },
  });
}

export async function getAdminLesson(id: string) {
  const lesson = await db.lesson.findUnique({
    where: { id },
    select: { id: true, index: true, title: true, published: true, revision: true, unit: true, words: lessonWords },
  });
  if (!lesson) return null;
  const terms = await db.hskTerm.findMany({
    where: { level: lesson.unit.level },
    orderBy: { id: "asc" },
    select: { id: true, word: { select: { simplified: true, pinyinMarks: true } } },
  });
  return { ...lesson, terms };
}

export const lessonEdit = z.object({
  id: z.string().min(1).max(128),
  title: z.string().trim().max(120),
  published: z.boolean(),
  revision: z.number().int().nonnegative(),
  termIds: z.array(z.string().min(1).max(128)).min(1).max(40)
    .refine((ids) => new Set(ids).size === ids.length),
});

export async function updateAdminLesson(actorId: string, input: z.output<typeof lessonEdit>) {
  return db.$transaction(async (tx) => {
    const lesson = await tx.lesson.findUnique({
      where: { id: input.id },
      select: { title: true, published: true, revision: true, unit: { select: { level: true } }, words: lessonWords },
    });
    if (!lesson || lesson.revision !== input.revision) return "conflict";
    const validTerms = await tx.hskTerm.count({ where: { id: { in: input.termIds }, level: lesson.unit.level } });
    if (validTerms !== input.termIds.length) return "invalid";
    const title = input.title || null;
    const wordsChanged = lesson.words.length !== input.termIds.length ||
      lesson.words.some((word, index) => word.hskTermId !== input.termIds[index]);
    const changedFields = [
      ...(lesson.title === title ? [] : ["title"]),
      ...(lesson.published === input.published ? [] : ["published"]),
      ...(wordsChanged ? ["words"] : []),
    ];
    if (!changedFields.length) return "unchanged";
    const written = await tx.lesson.updateMany({
      where: { id: input.id, revision: input.revision },
      data: { title, published: input.published, revision: { increment: 1 } },
    });
    if (!written.count) return "conflict";
    if (wordsChanged) {
      await tx.lessonWord.deleteMany({ where: { lessonId: input.id } });
      await tx.lessonWord.createMany({
        data: input.termIds.map((hskTermId, position) => ({ lessonId: input.id, hskTermId, position })),
      });
    }
    await logAdminAction({
      actorId, action: "learning.lesson.update", targetType: "lesson", targetId: input.id,
      metadata: { changedFields, ...(changedFields.includes("published") ? { published: input.published } : {}) },
    }, tx);
    return "saved";
  });
}

export async function getLearningStats(now = new Date()) {
  const [attempt, progress] = await Promise.all([
    db.$queryRaw<{ started: number; completed: number; passed: number }[]>`
      SELECT COUNT(*)::int AS started,
        COUNT(completed_at)::int AS completed,
        COUNT(*) FILTER (WHERE completed_at IS NOT NULL AND passed)::int AS passed
      FROM lesson_attempt`,
    db.$queryRaw<{ xp: number; activeStreaks: number; longestStreak: number }[]>`
      SELECT COALESCE(SUM(xp), 0)::float8 AS xp,
        COUNT(*) FILTER (WHERE streak_current > 0 AND last_active_utc_date >= ${utcDay(now)}::date - 1)::int AS "activeStreaks",
        COALESCE(MAX(streak_longest), 0) AS "longestStreak"
      FROM user_progress`,
  ]);
  return { ...attempt[0]!, ...progress[0]! };
}
