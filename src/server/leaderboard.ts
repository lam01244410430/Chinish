import { unstable_cache } from "next/cache";
import { db } from "./db";
import { queryLeaderboardSnapshot, type LeaderboardMetric, type RankedScore } from "./leaderboard-query";
import { utcDay } from "./streak";

export const LEADERBOARD_CACHE_TAG = "leaderboard";
export type LeaderboardEntry = RankedScore & { name: string };

export function leaderboardMetric(value: string | undefined): LeaderboardMetric {
  return value === "today" || value === "streak" ? value : "total";
}

export function displayLeaderboardName(name: string | null, email: string): string {
  if (name?.trim()) return name.trim();
  const local = [...email.split("@")[0]!];
  return `${local.slice(0, Math.min(3, Math.max(0, local.length - 1))).join("")}***`;
}

// Names and emails stay out of the cache; each viewer gets one table-and-self snapshot.
const scoreSnapshot = unstable_cache(
  async (metric: LeaderboardMetric, day: string, userId: string) => queryLeaderboardSnapshot(metric, userId, new Date(day)),
  ["leaderboard-snapshot-v3"],
  { revalidate: 300, tags: [LEADERBOARD_CACHE_TAG] },
);

export async function getLeaderboard(userId: string | null, metric: LeaderboardMetric, now = new Date()) {
  const day = utcDay(now).toISOString();
  const scores = userId === null ? await queryLeaderboardSnapshot(metric, null, now) : await scoreSnapshot(metric, day, userId);
  // A live privacy check also protects against stale-while-revalidate and in-flight cache fills.
  const people = await db.user.findMany({
    where: { OR: [
      { id: { in: scores.map((r) => r.userId) }, showOnLeaderboard: true, leaderboardHidden: false },
      ...(userId === null ? [] : [{ id: userId }]),
    ] },
    select: { id: true, name: true, email: true, showOnLeaderboard: true, leaderboardHidden: true },
  });
  const byId = new Map(people.map((person) => [person.id, person]));
  const entry = (score: RankedScore): LeaderboardEntry | null => {
    const person = byId.get(score.userId);
    return person ? { userId: score.userId, rank: score.rank, value: score.value, lessonsPassed: score.lessonsPassed, name: displayLeaderboardName(person.name, person.email) } : null;
  };
  const entries = scores.filter((score) => {
    const person = byId.get(score.userId);
    return score.showOnLeaderboard && score.rank <= 50 && person?.showOnLeaderboard && !person.leaderboardHidden;
  })
    .map(entry).filter((r): r is LeaderboardEntry => r !== null);
  const ownScore = scores.find((score) => score.userId === userId);
  return {
    entries,
    self: entries.find((row) => row.userId === userId) ?? (ownScore ? entry(ownScore) : null),
    showOnLeaderboard: (userId === null ? undefined : byId.get(userId)?.showOnLeaderboard) ?? true,
  };
}
