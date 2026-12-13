import { db } from "./db";

const DAY_MS = 86_400_000;
const DAYS = 14;

export async function getAdminOverview(now = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - (DAYS - 1) * DAY_MS);
  const [users, lessons, reviews, exams, contributions, words, senses, examples, terms, signups] = await db.$transaction([
    db.user.count(),
    db.lessonAttempt.count({ where: { completedAt: { not: null } } }),
    db.reviewLog.count(),
    db.examAttempt.count(),
    db.wordContribution.count({ where: { status: "PENDING" } }),
    db.word.count(),
    db.wordSense.count(),
    db.example.count(),
    db.hskTerm.count(),
    db.$queryRaw<{ day: string; total: number }[]>`
      SELECT to_char(created_at, 'YYYY-MM-DD') AS day, COUNT(*)::int AS total
      FROM "user"
      WHERE created_at >= ${start} AND created_at <= ${now}
      GROUP BY 1
    `,
  ]);
  const signupCounts = new Map(signups.map(({ day, total }) => [day, total]));
  return {
    users, lessons, reviews, exams, contributions, words, senses, examples, terms,
    signups: Array.from({ length: DAYS }, (_, index) => {
      const date = new Date(start.getTime() + index * DAY_MS).toISOString().slice(0, 10);
      return { date, signups: signupCounts.get(date) ?? 0 };
    }),
  };
}
