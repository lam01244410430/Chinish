import { db } from "./db";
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

export async function getLessonStatuses(userId: string): Promise<Map<string, { status: LessonStatus; bestScore: number | null }>> {
  const [lessons, progress] = await Promise.all([
    db.lesson.findMany({ orderBy: { pathOrder: "asc" }, select: { id: true } }),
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
        .filter((u) => u.level === band.level)
        .map((u) => {
          const lessons = u.lessons.map((l) => ({ id: l.id, index: l.index, ...statuses.get(l.id)! }));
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
