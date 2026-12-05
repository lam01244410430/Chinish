import { Prisma } from "@prisma/client";
import { db } from "./db";
import { PASS_SCORE } from "./path-plan";
import { utcDay } from "./streak";

export type LeaderboardMetric = "total" | "today" | "streak";
export type RankedScore = { userId: string; rank: number; value: number; lessonsPassed: number };

/** Rank only public participants, plus the viewer when requesting their private rank. */
export async function queryLeaderboard(metric: LeaderboardMetric, viewerId: string | null, now: Date): Promise<RankedScore[]> {
  const start = utcDay(now);
  const end = new Date(start.getTime() + 86_400_000);
  const yesterday = new Date(start.getTime() - 86_400_000);
  const value = metric === "today" ? Prisma.sql`COALESCE(today.xp, 0)`
    : metric === "streak" ? Prisma.sql`CASE WHEN p.last_active_utc_date >= ${yesterday}::date THEN COALESCE(p.streak_current, 0) ELSE 0 END`
      : Prisma.sql`COALESCE(p.xp, 0)`;
  const dailyJoin = metric === "today" ? Prisma.sql`
    LEFT JOIN (
      SELECT user_id, SUM(xp_earned) AS xp FROM lesson_attempt
      WHERE completed_at >= ${start} AND completed_at < ${end}
      GROUP BY user_id
    ) today ON today.user_id = u.id` : Prisma.empty;

  return db.$queryRaw<RankedScore[]>(Prisma.sql`
    WITH scores AS (
      SELECT u.id, (${value})::integer AS value
      FROM "user" u
      LEFT JOIN user_progress p ON p.user_id = u.id
      ${dailyJoin}
      WHERE u.show_on_leaderboard = true OR u.id = ${viewerId}
    ), ranked AS (
      SELECT id, value, (ROW_NUMBER() OVER (ORDER BY value DESC, id COLLATE "C" ASC))::integer AS rank
      FROM scores
    )
    SELECT r.id AS "userId", r.rank, r.value,
      (SELECT COUNT(*)::integer FROM lesson_progress lp
       WHERE lp.user_id = r.id AND lp.best_score >= ${PASS_SCORE}) AS "lessonsPassed"
    FROM ranked r
    WHERE ${viewerId === null ? Prisma.sql`r.rank <= 50` : Prisma.sql`r.id = ${viewerId}`}
    ORDER BY r.rank
  `);
}
