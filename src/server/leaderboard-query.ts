import { Prisma } from "@prisma/client";
import { db } from "./db";
import { PASS_SCORE } from "./path-plan";
import { utcDay } from "./streak";

export type LeaderboardMetric = "total" | "today" | "streak";
export type RankedScore = { userId: string; rank: number; value: number; lessonsPassed: number };

export type SnapshotScore = RankedScore & { showOnLeaderboard: boolean };

/** One statement snapshots the public table and the viewer's private insertion rank. */
export async function queryLeaderboardSnapshot(metric: LeaderboardMetric, viewerId: string | null, now: Date): Promise<SnapshotScore[]> {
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

  return db.$queryRaw<SnapshotScore[]>(Prisma.sql`
    WITH scores AS (
      SELECT u.id, (u.show_on_leaderboard AND NOT u.leaderboard_hidden) AS visible, (${value})::integer AS value
      FROM "user" u
      LEFT JOIN user_progress p ON p.user_id = u.id
      ${dailyJoin}
      WHERE (u.show_on_leaderboard AND NOT u.leaderboard_hidden) OR u.id = ${viewerId}
    ), ranked AS (
      SELECT id, value, visible,
        (COUNT(*) FILTER (WHERE visible) OVER (
          ORDER BY value DESC, id COLLATE "C" ASC ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
        ) + CASE WHEN visible THEN 0 ELSE 1 END)::integer AS rank
      FROM scores
    )
    SELECT r.id AS "userId", r.rank, r.value, r.visible AS "showOnLeaderboard",
      (SELECT COUNT(*)::integer FROM lesson_progress lp
       WHERE lp.user_id = r.id AND lp.best_score >= ${PASS_SCORE}) AS "lessonsPassed"
    FROM ranked r
    WHERE (r.visible AND r.rank <= 50) OR r.id = ${viewerId}
    ORDER BY r.rank
  `);
}

/** Rank only public participants, plus the viewer when requesting their private rank. */
export async function queryLeaderboard(metric: LeaderboardMetric, viewerId: string | null, now: Date): Promise<RankedScore[]> {
  const snapshot = await queryLeaderboardSnapshot(metric, viewerId, now);
  return snapshot.filter((row) => viewerId === null || row.userId === viewerId)
    .map(({ userId, rank, value, lessonsPassed }) => ({ userId, rank, value, lessonsPassed }));
}
