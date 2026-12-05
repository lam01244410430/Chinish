import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { queryLeaderboard, queryLeaderboardSnapshot } from "@/server/leaderboard-query";

const prefix = `leaderboard-${Date.now()}-`;
const ids = Array.from({ length: 56 }, (_, i) => `${prefix}${String(i).padStart(2, "0")}`);
const now = new Date("2026-12-05T12:00:00.000Z");
const first = ids[0]!;
const self = ids[55]!;

beforeAll(async () => {
  await db.user.createMany({ data: ids.map((id) => ({ id, email: `${id}@example.com`, showOnLeaderboard: true })) });
  await db.userProgress.createMany({ data: ids.map((userId, i) => ({ userId, xp: 10000 - i * 100, streakCurrent: i === 0 ? 99 : 56 - i, lastActiveUtcDate: new Date(i === 0 ? "2026-12-03" : "2026-12-04") })) });
  await db.lessonProgress.createMany({ data: [
    { userId: first, lessonId: "hsk1-u1-l1", bestScore: 0.8, status: "completed" },
    { userId: first, lessonId: "hsk1-u1-l2", bestScore: 0.799, status: "completed" },
    { userId: first, lessonId: "hsk1-u1-l3", bestScore: 1, status: "completed" },
  ] });
  await db.lessonAttempt.createMany({ data: [
    { completedAt: new Date("2026-12-05T00:00:00Z"), xpEarned: 100 },
    { completedAt: new Date("2026-12-05T23:59:59.999Z"), xpEarned: 20 },
    { completedAt: new Date("2026-12-04T23:59:59.999Z"), xpEarned: 900 },
    { completedAt: new Date("2026-12-06T00:00:00Z"), xpEarned: 700 },
    { completedAt: null, xpEarned: 500 },
  ].map((attempt) => ({ ...attempt, userId: first, lessonId: "hsk1-u1-l1", exercises: {}, total: 10 })) });
});

afterAll(async () => {
  await db.user.deleteMany({ where: { id: { startsWith: prefix } } });
});

describe("leaderboard PostgreSQL ranking", () => {
  it("returns only top 50, counts the 80% boundary and returns self beyond the cutoff", async () => {
    const board = await queryLeaderboard("total", null, now);
    expect(board).toHaveLength(50);
    expect(board[0]).toEqual({ userId: first, rank: 1, value: 10000, lessonsPassed: 2 });
    expect(board.some((row) => row.userId === self)).toBe(false);
    expect(await queryLeaderboard("total", self, now)).toEqual([{ userId: self, rank: 56, value: 4500, lessonsPassed: 0 }]);
  });

  it("sums completed attempts only inside the UTC day", async () => {
    const today = await queryLeaderboard("today", null, now);
    expect(today.find((row) => row.userId === first)).toMatchObject({ value: 120 });
  });

  it("expires stale streaks while preserving yesterday's streak", async () => {
    expect((await queryLeaderboard("streak", null, now))[0]).toMatchObject({ userId: ids[1], value: 55 });
    expect((await queryLeaderboard("streak", first, now))[0]?.value).toBe(0);
  });

  it("excludes hidden users but still returns their private insertion rank", async () => {
    await db.user.update({ where: { id: first }, data: { showOnLeaderboard: false } });
    try {
      const snapshot = await queryLeaderboardSnapshot("total", first, now);
      expect(snapshot.find((row) => row.userId === ids[1])).toMatchObject({ rank: 1 });
      expect(snapshot.find((row) => row.userId === first)).toMatchObject({ rank: 1, showOnLeaderboard: false });
      expect(snapshot.filter((row) => row.showOnLeaderboard)).toHaveLength(50);
      const board = await queryLeaderboard("total", null, now);
      expect(board[0]).toMatchObject({ userId: ids[1], rank: 1 });
      expect(board.some((row) => row.userId === first)).toBe(false);
      expect((await queryLeaderboard("total", first, now))[0]).toMatchObject({ rank: 1, value: 10000 });
    } finally {
      await db.user.update({ where: { id: first }, data: { showOnLeaderboard: true } });
    }
  });

  it("breaks ties by account ID and includes users without progress as zero", async () => {
    const id = `${prefix}no-progress`;
    await db.user.create({ data: { id, email: `${id}@example.com` } });
    try {
      const today = await queryLeaderboard("today", null, now);
      expect(today.filter((row) => ids.includes(row.userId) && row.userId !== first).slice(0, 3).map((row) => row.userId)).toEqual(ids.slice(1, 4));
      expect((await queryLeaderboard("total", id, now))[0]).toMatchObject({ value: 0, lessonsPassed: 0 });
    } finally {
      await db.user.delete({ where: { id } });
    }
  });
});
