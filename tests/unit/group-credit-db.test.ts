import { randomUUID } from "node:crypto";
import type { GroupGoalUnit } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, expect, it, vi } from "vitest";
import { POST as submit } from "@/app/api/lessons/[id]/submit/route";
import { POST as review } from "@/app/api/review/[cardId]/rate/route";
import { GET as queue } from "@/app/api/review/queue/route";
import { db } from "@/server/db";
import { getWeeklyProgress } from "@/server/group-goals";
import { joinPublic, leaveGroup } from "@/server/groups/membership";
import { utcWeekStart } from "@/server/groups/week";
import { submitLesson } from "@/server/lessons";
import { rateCard } from "@/server/review";
import { newCard, rate } from "@/server/srs";

const { currentUserId } = vi.hoisted(() => ({ currentUserId: vi.fn() }));
vi.mock("@/server/auth", () => ({ currentUserId }));

const lessonId = "hsk1-u1-l1";
const monday = new Date("2026-11-30T00:00:00Z");
const nextMonday = new Date("2026-12-07T00:00:00Z");
const now = new Date("2026-12-02T12:00:00Z");
const userIds: string[] = [];
const groupIds: string[] = [];

async function user(name = "Learner") {
  const record = await db.user.create({ data: { name, email: `${randomUUID()}@example.test` } });
  userIds.push(record.id);
  return record.id;
}

async function group(ownerId: string, unit: GroupGoalUnit, joinedAt = monday) {
  const record = await db.studyGroup.create({
    data: {
      name: "Credit test room", visibility: "PUBLIC", ownerId,
      members: { create: { userId: ownerId, joinedAt } },
      goals: { create: { weekStart: utcWeekStart(joinedAt), unit, target: 10 } },
    },
  });
  groupIds.push(record.id);
  return record.id;
}

async function words() {
  const rows = await db.word.findMany({ orderBy: { id: "asc" }, take: 3, select: { id: true } });
  expect(rows).toHaveLength(3);
  return rows.map(({ id }) => id) as [string, string, string];
}

async function attempt(userId: string, wordIds: string[], startedAt: Date, wrong = -1) {
  const keys = wordIds.map((wordId) => ({ type: "mc_meaning", correct: "yes", wordIds: [wordId] }));
  const answers = Object.fromEntries(keys.map((_, i) => [i, { answer: i === wrong ? "no" : "yes", correct: i !== wrong }]));
  return db.lessonAttempt.create({
    data: { userId, lessonId, total: keys.length, exercises: { keys, exercises: [] }, answers, startedAt },
  });
}

async function card(userId: string, wordId: string) {
  return db.reviewCard.create({ data: { userId, wordId, origin: "saved", ...newCard(new Date(0)) } });
}

function creditRows(userId: string, kind: GroupGoalUnit) {
  return db.groupCredit.findMany({ where: { userId, kind }, orderBy: { sourceKey: "asc" } });
}

afterAll(async () => {
  await db.studyGroup.deleteMany({ where: { id: { in: groupIds } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
});

it("credits just one lesson across 10 mixed JSON/NDJSON submissions from two tabs", async () => {
  const userId = await user();
  const groupId = await group(userId, "LESSONS", new Date(Date.now() - 86_400_000));
  const [wordId] = await words();
  const tabs = await Promise.all([1, 2].map(() => attempt(userId, [wordId], new Date(Date.now() - 50_000))));
  currentUserId.mockResolvedValue(userId);
  const responses = await Promise.all(Array.from({ length: 10 }, async (_, i) => {
    const ndjson = i % 2 === 1;
    const response = await submit(new Request(`http://localhost/api/lessons/${lessonId}/submit`, {
      method: "POST",
      headers: { Accept: ndjson ? "application/x-ndjson" : "application/json" },
      body: JSON.stringify({ attemptId: tabs[Math.floor(i / 2) % 2]!.id }),
    }), { params: Promise.resolve({ id: lessonId }) });
    expect(response.status).toBe(200);
    return ndjson ? (await response.text()).trim().split("\n").map((line) => JSON.parse(line)).at(-1) : await response.json();
  }));
  // Responses 0,1,4,5,8,9 belong to the first attempt, 2,3,6,7 to the second.
  const xpOfAttempt = (indexes: number[]) => [...new Set(indexes.map((i) => (responses[i]!.data ?? responses[i]!).xpEarned as number))];
  const firstAttemptXp = xpOfAttempt([0, 1, 4, 5, 8, 9]);
  const secondAttemptXp = xpOfAttempt([2, 3, 6, 7]);
  // Every submission of the same attempt reports the same stored XP, passed or not.
  expect(firstAttemptXp).toHaveLength(1);
  expect(secondAttemptXp).toHaveLength(1);
  for (const response of responses) expect((response.data ?? response).passed).toBe(true);
  // Both attempts are perfect, but only the one whose submission committed first
  // earns XP; the repeat adds nothing over the existing best score.
  expect([...firstAttemptXp, ...secondAttemptXp].sort()).toEqual([0, 10]);
  expect(await creditRows(userId, "LESSONS")).toMatchObject([{ groupId, sourceKey: lessonId }]);
  expect(await creditRows(userId, "MINUTES")).toEqual([]);
  expect(await db.userProgress.findUnique({ where: { userId } })).toMatchObject({ xp: 10 });
});

it("credits only correct words from passed lessons", async () => {
  const userId = await user();
  const groupId = await group(userId, "WORDS");
  const [correct, missed, failed] = await words();
  const idle = await attempt(userId, [correct, correct, correct, correct, missed], new Date(now.getTime() - 7_200_000), 4);
  const incomplete = await attempt(userId, [failed, missed], new Date(now.getTime() - 1_000), 1);
  expect(await submitLesson(userId, lessonId, idle.id, now)).toMatchObject({ passed: true, xpEarned: 40 });
  // No XP: 1/2 correct adds nothing over the 4/5 best of the earlier attempt.
  expect(await submitLesson(userId, lessonId, incomplete.id, now)).toMatchObject({ passed: false, xpEarned: 0 });
  expect(await creditRows(userId, "MINUTES")).toEqual([]);
  expect(await creditRows(userId, "WORDS")).toMatchObject([{ groupId, sourceKey: correct }]);
  const reviewCard = await card(userId, correct);
  const missedCard = await db.reviewCard.findUniqueOrThrow({ where: { userId_wordId: { userId, wordId: missed } } });
  await rateCard(userId, reviewCard.id, 2, now);
  await rateCard(userId, missedCard.id, 1, now);
  expect(await creditRows(userId, "WORDS")).toMatchObject([{ groupId, sourceKey: correct }]);
  await rateCard(userId, missedCard.id, 3, new Date(now.getTime() + 600_000));
  expect(await getWeeklyProgress(groupId, monday)).toMatchObject({ total: 2 });
});

it("floors the sum, selects the effective goal and keeps departed members with credits on the board", async () => {
  const owner = await user("Owner");
  const zero = await user("Zero");
  const peer = await user("Peer");
  const departed = await user("Departed");
  const groupId = await group(owner, "MINUTES", new Date("2026-11-23T00:00:00Z"));
  await db.groupMember.createMany({ data: [
    { userId: zero, groupId, joinedAt: monday },
    { userId: peer, groupId, joinedAt: monday, alias: "P" },
    { userId: departed, groupId, joinedAt: monday, leftAt: now },
  ] });
  await db.groupCredit.createMany({ data: [
    { groupId, userId: owner, weekStart: monday, kind: "MINUTES", sourceKey: "owner-minute-1", seconds: 40 },
    { groupId, userId: owner, weekStart: monday, kind: "MINUTES", sourceKey: "owner-minute-2", seconds: 30 },
    { groupId, userId: peer, weekStart: monday, kind: "MINUTES", sourceKey: "peer-minute-1", seconds: 60 },
    { groupId, userId: departed, weekStart: monday, kind: "MINUTES", sourceKey: "departed-minute-1", seconds: 90 },
  ] });
  await db.groupGoal.create({ data: { groupId, weekStart: nextMonday, unit: "WORDS", target: 100 } });

  const members = [
    { userId: owner, alias: null, name: "Owner", value: 1, departed: false },
    { userId: departed, alias: null, name: "Departed", value: 1, departed: true },
    { userId: peer, alias: "P", name: "Peer", value: 1, departed: false },
  ].sort((a, b) => a.userId < b.userId ? -1 : 1);
  const progress = await getWeeklyProgress(groupId, monday);
  expect(progress).toEqual({
    goal: { unit: "MINUTES", target: 10 },
    total: 3,
    members: [...members, { userId: zero, alias: null, name: "Zero", value: 0, departed: false }],
    ranks: { [owner]: 1, [departed]: 1, [peer]: 1, [zero]: 4 },
  });
  // A departed member with no credit this week does not clutter the board.
  const quiet = await user("Quiet");
  await db.groupMember.create({ data: { userId: quiet, groupId, joinedAt: monday, leftAt: now } });
  expect((await getWeeklyProgress(groupId, monday)).members).toEqual(progress.members);

  // Rejoining creates a second membership row; the board still shows the user once
  // and treats the newest active row as not departed.
  await db.groupMember.create({ data: { userId: departed, groupId, joinedAt: new Date(now.getTime() + 1_000) } });
  const rejoinedProgress = await getWeeklyProgress(groupId, monday);
  const rejoinedRows = rejoinedProgress.members.filter((member) => member.userId === departed);
  expect(rejoinedRows).toHaveLength(1);
  expect(rejoinedRows[0]).toMatchObject({ value: 1, departed: false });
  expect(await getWeeklyProgress(groupId, nextMonday)).toMatchObject({ goal: { unit: "WORDS" }, total: 0 });
});

it("replays a UUID without changing FSRS, XP or minute credits", async () => {
  const userId = await user();
  await group(userId, "MINUTES");
  await db.userProgress.create({ data: { userId, xp: 123 } });
  const [first, second] = await Promise.all((await words()).map((wordId) => card(userId, wordId)));
  currentUserId.mockResolvedValue(userId);
  const firstQueue = await queue();
  const cookie = firstQueue.headers.get("set-cookie")!.split(";")[0]!;
  const requestId = randomUUID();
  const request = (cardId: string, body: object) => review(new NextRequest(`http://localhost/api/review/${cardId}/rate`, {
    method: "POST", headers: { cookie }, body: JSON.stringify(body),
  }), { params: Promise.resolve({ cardId }) });

  await expect(request(first!.id, { rating: 3, requestId: "not-a-uuid" })).resolves.toMatchObject({ status: 400 });
  const results = await Promise.all([1, 2, 3, 4].map(() => request(first!.id, { rating: 3, requestId })));
  for (const result of results) expect(result.status).toBe(200);
  const [original, ...replays] = await Promise.all(results.map((result) => result.json()));
  replays.forEach((replay) => expect(replay).toEqual(original));
  const firstLog = await db.reviewLog.findUniqueOrThrow({ where: { userId_requestId: { userId, requestId } } });
  const expected = rate(newCard(new Date(0)), 3, firstLog.reviewedAt);
  expect(await db.reviewCard.findUnique({ where: { id: first!.id } })).toMatchObject(expected);

  await rateCard(userId, second!.id, 1, new Date(firstLog.reviewedAt.getTime() + 7_200_000), { sessionId: firstLog.sessionId! });
  expect(await creditRows(userId, "MINUTES")).toEqual([]);
  const later = new Date(firstLog.reviewedAt.getTime() + 7_240_000);
  await rateCard(userId, first!.id, 4, later, { sessionId: randomUUID() });
  expect(await creditRows(userId, "MINUTES")).toEqual([]);
  expect(await (await request(first!.id, { rating: 2, requestId })).json()).toEqual(original);
  expect(await db.reviewLog.count({ where: { userId } })).toBe(3);
  expect(await db.userProgress.findUnique({ where: { userId } })).toMatchObject({ xp: 123 });
});

it("attributes events to the active group from its join time and cascades group deletion", async () => {
  const userId = await user();
  const [wordId] = await words();
  const groupA = await group(await user(), "LESSONS");
  const groupB = await group(await user(), "LESSONS");
  const row = await attempt(userId, [wordId], monday);
  await submitLesson(userId, lessonId, row.id, now);
  await rateCard(userId, (await card(userId, wordId)).id, 4, now);
  expect(await db.groupCredit.count({ where: { userId } })).toBe(0);

  const a = await joinPublic(userId, groupA);
  const eventA = new Date(a.joinedAt.getTime() + 1);
  await submitLesson(userId, lessonId, (await attempt(userId, [wordId], monday)).id, eventA);
  await leaveGroup(userId, groupA);
  const b = await joinPublic(userId, groupB);
  await submitLesson(userId, lessonId, (await attempt(userId, [wordId], monday)).id, new Date(b.joinedAt.getTime() - 1));
  expect(await creditRows(userId, "LESSONS")).toMatchObject([{ groupId: groupA }]);
  await submitLesson(userId, lessonId, (await attempt(userId, [wordId], monday)).id, new Date(b.joinedAt.getTime() + 1));
  expect((await creditRows(userId, "LESSONS")).map(({ groupId }) => groupId).sort()).toEqual([groupA, groupB].sort());
  const progress = await getWeeklyProgress(groupA, utcWeekStart(eventA));
  expect(progress.total).toBe(1);
  // Minutes earned while in the group stay visible with the departed flag so
  // the weekly total matches what the member list shows.
  expect(progress.ranks).toHaveProperty(userId);
  expect(progress.members.find((member) => member.userId === userId)).toMatchObject({ departed: true, value: 1 });
  await db.studyGroup.delete({ where: { id: groupA } });
  expect(await db.groupCredit.count({ where: { groupId: groupA } })).toBe(0);
});
