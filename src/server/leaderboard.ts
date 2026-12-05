import { unstable_cache } from "next/cache";
import { db } from "./db";
import { queryLeaderboard, type LeaderboardMetric, type RankedScore } from "./leaderboard-query";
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

// No names, emails or viewer-specific rows enter the shared cache.
const publicScores = unstable_cache(
  async (metric: LeaderboardMetric, day: string) => queryLeaderboard(metric, null, new Date(day)),
  ["leaderboard-v1"],
  { revalidate: 300, tags: [LEADERBOARD_CACHE_TAG] },
);
const viewerScore = unstable_cache(
  async (metric: LeaderboardMetric, day: string, userId: string) => queryLeaderboard(metric, userId, new Date(day)),
  ["leaderboard-viewer-v1"],
  { revalidate: 300, tags: [LEADERBOARD_CACHE_TAG] },
);

export async function getLeaderboard(userId: string, metric: LeaderboardMetric) {
  const now = new Date();
  const day = utcDay(now).toISOString();
  const [scores, ownScores] = await Promise.all([
    publicScores(metric, day),
    viewerScore(metric, day, userId),
  ]);
  // A live privacy check also protects against stale-while-revalidate and in-flight cache fills.
  const people = await db.user.findMany({
    where: { OR: [{ id: { in: scores.map((r) => r.userId) }, showOnLeaderboard: true }, { id: userId }] },
    select: { id: true, name: true, email: true, showOnLeaderboard: true },
  });
  const byId = new Map(people.map((person) => [person.id, person]));
  const entry = (score: RankedScore): LeaderboardEntry | null => {
    const person = byId.get(score.userId);
    return person ? { ...score, name: displayLeaderboardName(person.name, person.email) } : null;
  };
  return {
    entries: scores.filter((score) => byId.get(score.userId)?.showOnLeaderboard).map(entry).filter((r): r is LeaderboardEntry => r !== null),
    self: ownScores[0] ? entry(ownScores[0]) : null,
    showOnLeaderboard: byId.get(userId)?.showOnLeaderboard ?? true,
  };
}
