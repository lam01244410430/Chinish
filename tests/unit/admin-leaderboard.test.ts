import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { getAdminLeaderboardOverview, setUserLeaderboardHidden } from "@/server/admin-leaderboard";
import { db } from "@/server/db";
import { getHomeExamBoard } from "@/server/dictionary-home";
import { getLeaderboard, LEADERBOARD_CACHE_TAG } from "@/server/leaderboard";
import { utcDay } from "@/server/streak";

const revalidateTag = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidateTag }));

const run = randomUUID();
const actorId = `${run}-admin`;
const learnerId = `${run}-learner`;
const otherId = `${run}-other`;
const unsubmittedId = `${run}-unfinished`;
const ids = [actorId, learnerId, otherId, unsubmittedId];

beforeAll(async () => {
  await db.user.createMany({
    data: ids.map((id) => ({ id, email: `${id}@example.test`, name: id, showOnLeaderboard: id !== actorId })),
  });
  await db.userProgress.create({
    data: { userId: learnerId, xp: 900, streakCurrent: 25, streakLongest: 22, lastActiveUtcDate: utcDay(new Date()) },
  });
  await db.examAttempt.createMany({
    data: [learnerId, otherId, unsubmittedId].map((userId, index) => ({
      userId, standard: "3.0", level: 3, paper: {}, keys: {}, submittedAt: index === 2 ? null : new Date(),
      result: [{ correct: index === 1 ? 2 : 3, total: 3 }],
    })),
  });
});

afterAll(async () => {
  await db.adminAuditLog.deleteMany({ where: { actorId } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
});

it("audits hiding and unhiding, removes the user from every public board, and preserves consent and private rank", async () => {
  const args = { actorId, userId: learnerId };
  const original = await getAdminLeaderboardOverview(run);
  expect(original.accounts).toHaveLength(ids.length);
  expect(original.anomalies).toContainEqual(expect.objectContaining({
    id: learnerId, flags: expect.arrayContaining(["xpWithoutPass", "streakInconsistent"]),
  }));
  expect(original.exam).toMatchObject({ state: "ok", rows: expect.arrayContaining([expect.objectContaining({ userId: learnerId })]) });
  expect(original.boards.total).toContainEqual(expect.objectContaining({ userId: learnerId }));

  await setUserLeaderboardHidden({ ...args, hidden: true, reason: "Review XP" });
  await setUserLeaderboardHidden({ ...args, hidden: true });
  expect(revalidateTag).toHaveBeenCalledWith(LEADERBOARD_CACHE_TAG);
  const hidden = await getAdminLeaderboardOverview();
  expect(hidden.counts).toMatchObject({ hidden: original.counts.hidden + 1, optedIn: original.counts.optedIn, visible: original.counts.visible - 1 });
  expect(hidden.accounts).toEqual([]);
  expect(hidden.hidden).toContainEqual(expect.objectContaining({ id: learnerId, showOnLeaderboard: true }));
  for (const metric of ["total", "today", "streak"] as const) {
    const board = await getLeaderboard(learnerId, metric);
    expect(board.entries.some(({ userId }) => userId === learnerId)).toBe(false);
    expect(hidden.boards[metric].some(({ userId }) => userId === learnerId)).toBe(false);
    expect(board).toMatchObject({ self: { userId: learnerId }, showOnLeaderboard: true });
  }
  const exam = await getHomeExamBoard();
  expect(exam.state).toBe("ok");
  if (exam.state === "ok") {
    expect(exam.rows.some(({ userId }) => userId === learnerId || userId === unsubmittedId)).toBe(false);
  }

  await db.user.update({ where: { id: learnerId }, data: { showOnLeaderboard: false } });
  await setUserLeaderboardHidden({ ...args, hidden: false });
  const unhidden = await db.user.findUniqueOrThrow({ where: { id: learnerId }, select: { showOnLeaderboard: true, leaderboardHidden: true } });
  expect(unhidden).toEqual({ showOnLeaderboard: false, leaderboardHidden: false });
  expect((await getLeaderboard(null, "total")).entries.some(({ userId }) => userId === learnerId)).toBe(false);
  const audit = await db.adminAuditLog.findMany({ where: { actorId, targetId: learnerId }, orderBy: { action: "asc" } });
  expect(audit).toMatchObject([
    { action: "leaderboard.user.hide", targetType: "user", metadata: { hidden: true, reason: "Review XP" } },
    { action: "leaderboard.user.unhide", targetType: "user", metadata: { hidden: false } },
  ]);
});

it("rejects a missing account without writing a successful audit event", async () => {
  const userId = `${run}-missing`;
  await expect(setUserLeaderboardHidden({ actorId, userId, hidden: true })).rejects.toMatchObject({ status: 404 });
  expect(await db.adminAuditLog.count({ where: { actorId, targetId: userId } })).toBe(0);
});

it("treats wildcard characters literally in account names, emails, and exact IDs", async () => {
  const search = `${run}_%-\\Match`;
  const matchingEmailId = `${run}-literal-email`;
  const matchingNameId = `${run}-literal-name`;
  const decoyId = `${run}-wildcard-decoy`;
  const fixtureIds = [search, matchingNameId, matchingEmailId, decoyId];
  try {
    await db.user.createMany({ data: [
      { id: search, email: `${run}-literal-id@example.test` },
      { id: matchingNameId, name: `Learner ${search}`, email: `${matchingNameId}@example.test` },
      { id: matchingEmailId, email: `learner.${search}@example.test` },
      { id: decoyId, name: `Learner ${run}xx-Match`, email: `${run}xx-Match@example.test` },
    ] });
    const { accounts } = await getAdminLeaderboardOverview(search);
    expect(accounts.map(({ id }) => id).sort()).toEqual([search, matchingNameId, matchingEmailId].sort());
  } finally {
    await db.user.deleteMany({ where: { id: { in: fixtureIds } } });
  }
});
