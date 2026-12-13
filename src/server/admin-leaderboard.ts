import { Prisma } from "@prisma/client";
import { revalidateTag } from "next/cache";
import { escapePrismaContains, logAdminAction } from "./admin-audit";
import { db } from "./db";
import { getHomeExamBoard, getRankedExamBoard, type HomeExamBoardResult } from "./dictionary-home";
import { notFound } from "./errors";
import { displayLeaderboardName, getLeaderboard, LEADERBOARD_CACHE_TAG } from "./leaderboard";
import { PASS_SCORE } from "./path-plan";
import { utcDay } from "./streak";

const accountFields = { id: true, name: true, email: true, showOnLeaderboard: true, leaderboardHidden: true } as const;
const anomalyFlags = ["xpWithoutPass", "xpOutlier", "dailyXpHigh", "streakInconsistent", "streakHigh"] as const;
type AnomalyFlag = (typeof anomalyFlags)[number];
type Account = Prisma.UserGetPayload<{ select: typeof accountFields }>;
type AnomalyRecord = Account & Record<AnomalyFlag, boolean> & {
  xp: number;
  xpToday: number;
  lessonsPassed: number;
  streakCurrent: number;
  streakLongest: number;
};

async function findAnomalies(now: Date) {
  const start = utcDay(now);
  const end = new Date(+start + 86_400_000);
  const rows = await db.$queryRaw<AnomalyRecord[]>`
    WITH today AS (
      SELECT user_id, SUM(xp_earned)::integer AS xp
      FROM lesson_attempt WHERE completed_at >= ${start} AND completed_at < ${end}
      GROUP BY user_id
    ), passed AS (
      SELECT user_id, COUNT(*)::integer AS lessons FROM lesson_progress
      WHERE best_score >= ${PASS_SCORE} GROUP BY user_id
    ), cohort AS (
      SELECT u.id, u.name, u.email, u.show_on_leaderboard AS "showOnLeaderboard",
        u.leaderboard_hidden AS "leaderboardHidden",
        COALESCE(p.xp, 0) AS xp, COALESCE(today.xp, 0) AS "xpToday",
        COALESCE(passed.lessons, 0) AS "lessonsPassed",
        COALESCE(p.streak_current, 0) AS "streakCurrent", COALESCE(p.streak_longest, 0) AS "streakLongest"
      FROM "user" u
      LEFT JOIN user_progress p ON p.user_id = u.id
      LEFT JOIN today ON today.user_id = u.id
      LEFT JOIN passed ON passed.user_id = u.id
      WHERE u.status = 'ACTIVE'
    ), threshold AS (
      SELECT GREATEST(1000, 3 * percentile_cont(0.95) WITHIN GROUP (ORDER BY xp)) AS xp
      FROM cohort WHERE xp > 0
    ), flagged AS (
      SELECT cohort.*, cohort.xp > 0 AND "lessonsPassed" = 0 AS "xpWithoutPass",
        cohort.xp > threshold.xp AS "xpOutlier", "xpToday" > 500 AS "dailyXpHigh",
        "streakCurrent" > "streakLongest" AS "streakInconsistent", "streakCurrent" > 365 AS "streakHigh"
      FROM cohort CROSS JOIN threshold
    )
    SELECT * FROM flagged
    WHERE "xpWithoutPass" OR "xpOutlier" OR "dailyXpHigh" OR "streakInconsistent" OR "streakHigh"
    ORDER BY xp DESC, id
  `;
  return rows.map((row) => ({
    ...row,
    flags: anomalyFlags.filter((flag) => row[flag]),
  }));
}

export async function getAdminLeaderboardOverview(search = "") {
  const now = new Date();
  const searchText = escapePrismaContains(search);
  const [active, optedIn, visible, hidden, total, today, streak, podium, exam, anomalies, accounts] = await Promise.all([
    db.user.count({ where: { status: "ACTIVE" } }),
    db.user.count({ where: { showOnLeaderboard: true } }),
    db.user.count({ where: { showOnLeaderboard: true, leaderboardHidden: false } }),
    db.user.findMany({ where: { leaderboardHidden: true }, select: accountFields, orderBy: { id: "asc" } }),
    getLeaderboard(null, "total", now),
    getLeaderboard(null, "today", now),
    getLeaderboard(null, "streak", now),
    getHomeExamBoard(),
    getRankedExamBoard(),
    findAnomalies(now),
    search ? db.user.findMany({
      where: { OR: [
        { id: search },
        { email: { contains: searchText, mode: "insensitive" } },
        { name: { contains: searchText, mode: "insensitive" } },
      ] },
      select: accountFields,
      orderBy: { id: "asc" },
      take: 25,
    }) : Promise.resolve([]),
  ]);
  const examDTO = (board: HomeExamBoardResult) => board.state === "ok"
    ? { state: board.state, rows: board.rows.map(({ image: _image, ...row }) => row) }
    : board;
  return {
    counts: { active, optedIn, visible, hidden: hidden.length, anomalies: anomalies.length },
    boards: { total: total.entries, today: today.entries, streak: streak.entries },
    podium: examDTO(podium),
    exam: examDTO(exam),
    anomalies: anomalies.map(({ id, name, email, showOnLeaderboard, leaderboardHidden, xp, xpToday, lessonsPassed, streakCurrent, streakLongest, flags }) => ({
      id, name: displayLeaderboardName(name, email), showOnLeaderboard, leaderboardHidden, xp, xpToday, lessonsPassed, streakCurrent, streakLongest, flags,
    })),
    hidden: hidden.map(({ id, name, email, showOnLeaderboard, leaderboardHidden }) => ({
      id, name: displayLeaderboardName(name, email), showOnLeaderboard, leaderboardHidden,
    })),
    accounts: accounts.map(({ name, ...account }) => ({ ...account, name: displayLeaderboardName(name, account.email) })),
  };
}

export async function setUserLeaderboardHidden({ actorId, userId, hidden, reason }: {
  actorId: string;
  userId: string;
  hidden: boolean;
  reason?: string;
}) {
  const result = await db.$transaction(async (tx) => {
    const changed = await tx.user.updateMany({
      where: { id: userId, leaderboardHidden: !hidden },
      data: { leaderboardHidden: hidden },
    });
    if (!changed.count) {
      const user = await tx.user.findUnique({ where: { id: userId }, select: { leaderboardHidden: true } });
      if (!user) throw notFound("User");
      return user;
    }
    await logAdminAction({
      actorId,
      action: hidden ? "leaderboard.user.hide" : "leaderboard.user.unhide",
      targetType: "user",
      targetId: userId,
      metadata: { hidden, ...(reason ? { reason } : {}) },
    }, tx);
    return { leaderboardHidden: hidden };
  });
  revalidateTag(LEADERBOARD_CACHE_TAG);
  return result;
}
