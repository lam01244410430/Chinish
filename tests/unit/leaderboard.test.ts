import { afterEach, describe, expect, it, vi } from "vitest";

const { rows, users } = vi.hoisted(() => ({ rows: vi.fn(), users: vi.fn() }));
vi.mock("@/server/db", () => ({ db: { $queryRaw: rows, user: { findMany: users } } }));
// Run the loader itself; persistent Next cache needs a Next.js request runtime.
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

afterEach(() => { rows.mockReset(); users.mockReset(); });

import { displayLeaderboardName, getLeaderboard, leaderboardMetric } from "@/server/leaderboard";

describe("leaderboard display names", () => {
  it("uses display names and masks email local parts without exposing domains", () => {
    expect(displayLeaderboardName("Lam", "lam@example.com")).toBe("Lam");
    expect(displayLeaderboardName(null, "longname@example.com")).toBe("lon***");
    expect(displayLeaderboardName("  ", "a@example.com")).toBe("***");
    expect(displayLeaderboardName(null, "ab@example.com")).toBe("a***");
  });
});

it("accepts only the three known leaderboard metrics", () => {
  expect(leaderboardMetric("today")).toBe("today");
  expect(leaderboardMetric("streak")).toBe("streak");
  expect(leaderboardMetric("xp; DROP TABLE user")).toBe("total");
  expect(leaderboardMetric(undefined)).toBe("total");
});

it("filters a cached participant who opted out and keeps private self rank outside top 50", async () => {
  rows.mockResolvedValueOnce([
    { userId: "visible", rank: 1, value: 500, lessonsPassed: 2, showOnLeaderboard: true },
    { userId: "now-hidden", rank: 2, value: 400, lessonsPassed: 1, showOnLeaderboard: true },
    { userId: "self", rank: 72, value: 10, lessonsPassed: 0, showOnLeaderboard: false },
  ]);
  users.mockResolvedValue([
    { id: "visible", name: null, email: "visible@example.com", showOnLeaderboard: true },
    { id: "self", name: "Private self", email: "private@example.com", showOnLeaderboard: false },
  ]);
  const result = await getLeaderboard("self", "total");
  expect(result.entries).toEqual([{ userId: "visible", rank: 1, value: 500, lessonsPassed: 2, name: "vis***" }]);
  expect(result.self).toEqual({ userId: "self", rank: 72, value: 10, lessonsPassed: 0, name: "Private self" });
  expect(result.showOnLeaderboard).toBe(false);
  expect(JSON.stringify(result)).not.toContain("@example.com");
  expect(JSON.stringify(result)).not.toContain("now-hidden");
});

it("uses the rendered row for self even when a separate rank would be stale", async () => {
  rows.mockResolvedValueOnce([{ userId: "self", rank: 8, value: 100, lessonsPassed: 2, showOnLeaderboard: true }])
    .mockResolvedValueOnce([{ userId: "self", rank: 4, value: 200, lessonsPassed: 3 }]);
  users.mockResolvedValue([{ id: "self", name: "Self", email: "self@example.com", showOnLeaderboard: true }]);
  const board = await getLeaderboard("self", "total");
  expect(board.self).toEqual(board.entries[0]);
  expect(rows).toHaveBeenCalledTimes(1);
});

it("reads an outside-top-50 self and table from one score snapshot", async () => {
  rows.mockResolvedValue([
    { userId: "leader", rank: 1, value: 500, lessonsPassed: 2, showOnLeaderboard: true },
    { userId: "self", rank: 72, value: 10, lessonsPassed: 0, showOnLeaderboard: true },
  ]);
  users.mockResolvedValue([
    { id: "leader", name: "Leader", email: "leader@example.com", showOnLeaderboard: true },
    { id: "self", name: "Self", email: "self@example.com", showOnLeaderboard: true },
  ]);
  const board = await getLeaderboard("self", "total");
  expect(board.entries.map((row) => row.userId)).toEqual(["leader"]);
  expect(board.self).toMatchObject({ rank: 72, value: 10 });
  expect(rows).toHaveBeenCalledTimes(1);
});
