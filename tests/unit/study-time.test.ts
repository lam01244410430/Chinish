import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { db } from "@/server/db";
import { getWeeklyProgress } from "@/server/group-goals";
import { utcWeekStart } from "@/server/groups/week";
import { recordStudyHeartbeat } from "@/server/study-time";

const userIds: string[] = [];
const groupIds: string[] = [];
const monday = new Date("2026-12-14T00:00:00Z");
const now = new Date("2026-12-16T12:00:00Z");

async function user() {
  const record = await db.user.create({ data: { email: `${randomUUID()}@example.test`, name: "Heartbeat learner" } });
  userIds.push(record.id);
  return record.id;
}

async function group(userId: string) {
  const record = await db.studyGroup.create({
    data: {
      name: "Heartbeat test group",
      visibility: "PRIVATE",
      ownerId: userId,
      members: { create: { userId, joinedAt: monday } },
      goals: { create: { weekStart: monday, unit: "MINUTES", target: 10 } },
    },
  });
  groupIds.push(record.id);
  return record.id;
}

afterAll(async () => {
  await db.studyGroup.deleteMany({ where: { id: { in: groupIds } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
});

it("does not count heartbeats before joining a group", async () => {
  const userId = await user();
  await expect(recordStudyHeartbeat(userId, { clientId: "client-one", seq: 1, surface: "review" }, now)).resolves.toEqual({ counted: false, reason: "no_group" });
  expect(await db.groupCredit.count({ where: { userId } })).toBe(0);
});

it("writes idempotent 30-second minute credits into the active group ledger", async () => {
  const userId = await user();
  const groupId = await group(userId);
  const clientId = "client-two";

  await expect(recordStudyHeartbeat(userId, { clientId, seq: 1, surface: "review" }, now)).resolves.toEqual({ counted: true, seconds: 30 });
  expect(await db.groupCredit.findFirst({ where: { groupId, userId, kind: "MINUTES" } })).toMatchObject({
    weekStart: monday,
    sourceKey: `heartbeat:${clientId}:1:review`,
    seconds: 30,
  });

  await expect(recordStudyHeartbeat(userId, { clientId, seq: 1, surface: "review" }, new Date(now.getTime() + 30_000))).resolves.toEqual({ counted: false, reason: "duplicate" });
  await expect(recordStudyHeartbeat(userId, { clientId, seq: 2, surface: "review" }, new Date(now.getTime() + 10_000))).resolves.toEqual({ counted: false, reason: "too_fast" });
  await expect(recordStudyHeartbeat(userId, { clientId, seq: 2, surface: "review" }, new Date(now.getTime() + 21_000))).resolves.toEqual({ counted: true, seconds: 30 });

  expect(await db.groupCredit.count({ where: { groupId, userId, kind: "MINUTES" } })).toBe(2);
  expect(await getWeeklyProgress(groupId, utcWeekStart(now))).toMatchObject({ total: 1 });
});

it("does not double count overlapping windows from the same member", async () => {
  const userId = await user();
  const groupId = await group(userId);

  await expect(recordStudyHeartbeat(userId, { clientId: "window-one", seq: 1, surface: "lesson" }, now)).resolves.toEqual({ counted: true, seconds: 30 });
  await expect(recordStudyHeartbeat(userId, { clientId: "window-two", seq: 1, surface: "review" }, new Date(now.getTime() + 15_000))).resolves.toEqual({ counted: false, reason: "too_fast" });
  await expect(recordStudyHeartbeat(userId, { clientId: "window-two", seq: 1, surface: "review" }, new Date(now.getTime() + 21_000))).resolves.toEqual({ counted: true, seconds: 30 });

  expect(await db.groupCredit.count({ where: { groupId, userId, kind: "MINUTES" } })).toBe(2);
});
