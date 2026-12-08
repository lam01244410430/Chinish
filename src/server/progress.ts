import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { PASS_SCORE } from "./path-plan";
import { nextStreak, utcDay, visibleStreak } from "./streak";

export const DAILY_GOAL_XP = 100;

type Tx = Prisma.TransactionClient;

/** Adds XP and counts today's activity towards the streak. */
export async function recordActivity(tx: Tx, userId: string, xp: number, now: Date) {
  const p = await tx.userProgress.upsert({ where: { userId }, create: { userId }, update: {} });
  const streak = nextStreak(p.streakCurrent, p.lastActiveUtcDate, now);
  return tx.userProgress.update({
    where: { userId },
    data: {
      xp: p.xp + xp,
      streakCurrent: streak,
      streakLongest: Math.max(p.streakLongest, streak),
      lastActiveUtcDate: utcDay(now),
    },
  });
}

export async function recordOfflineActivity(tx: Tx, userId: string, reviewedAt: Date) {
  const progress = await tx.userProgress.findUnique({ where: { userId } });
  const last = progress?.lastActiveUtcDate;
  if (!progress || !last || reviewedAt >= last) return recordActivity(tx, userId, 0, reviewedAt);

  const activity = await tx.$queryRaw<{ day: Date }[]>`
    SELECT DATE(completed_at) AS day FROM lesson_attempt WHERE user_id = ${userId} AND completed_at IS NOT NULL
    UNION
    SELECT DATE(reviewed_at) AS day FROM review_log WHERE user_id = ${userId}
  `;
  const days = new Set(activity.map(({ day }) => day.getTime()));
  days.add(last.getTime());
  for (let i = 1; i < progress.streakCurrent; i++) {
    days.add(last.getTime() - i * 86_400_000);
  }
  let previous: Date | null = null;
  let streak = 0;
  let longest = progress.streakLongest;
  for (const day of [...days].sort((a, b) => a - b)) {
    const date = new Date(day);
    streak = nextStreak(streak, previous, date);
    longest = Math.max(longest, streak);
    previous = date;
  }
  return tx.userProgress.update({
    where: { userId },
    data: { streakCurrent: streak, streakLongest: longest, lastActiveUtcDate: previous },
  });
}

export async function getProgress(userId: string, now = new Date()) {
  const [p, lessons, passed, reviewsDue, reviewsToday, today] = await Promise.all([
    db.userProgress.findUnique({ where: { userId } }),
    db.lesson.findMany({ select: { id: true, unit: { select: { level: true } } } }),
    db.lessonProgress.findMany({ where: { userId, bestScore: { gte: PASS_SCORE } }, select: { lessonId: true } }),
    db.reviewCard.count({ where: { userId, due: { lte: now } } }),
    db.reviewLog.count({ where: { userId, reviewedAt: { gte: utcDay(now) } } }),
    db.lessonAttempt.aggregate({ where: { userId, completedAt: { gte: utcDay(now) } }, _sum: { xpEarned: true } }),
  ]);
  const passedIds = new Set(passed.map((x) => x.lessonId));
  const byLevel = new Map<number, { total: number; done: number }>();
  for (const l of lessons) {
    const e = byLevel.get(l.unit.level) ?? { total: 0, done: 0 };
    e.total += 1;
    if (passedIds.has(l.id)) e.done += 1;
    byLevel.set(l.unit.level, e);
  }
  return {
    xp: p?.xp ?? 0,
    xpToday: today._sum.xpEarned ?? 0,
    dailyGoal: DAILY_GOAL_XP,
    streak: visibleStreak(p?.streakCurrent ?? 0, p?.lastActiveUtcDate ?? null, now),
    longestStreak: p?.streakLongest ?? 0,
    levels: [...byLevel.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([level, e]) => ({ level, progressPct: Math.round((e.done / e.total) * 100), lessonsDone: e.done, lessonsTotal: e.total })),
    reviewsDue,
    reviewsToday,
  };
}
