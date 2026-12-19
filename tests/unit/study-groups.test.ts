import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { createUser } from "@/server/users";
import { createStudyGroup, getStudyGroupDetail, joinPublicStudyGroup, joinStudyGroupByCode, leaveStudyGroup, listStudyGroups, normalizeInviteCode, transferStudyGroupOwnership, STUDY_GROUP_MAX_MEMBERS } from "@/server/groups";
import { minutesOf, utcWeekStart } from "@/server/group-progress";
import { recordStudyHeartbeat } from "@/server/study-time";

const stamp = Date.now();
const emails = Array.from({ length: 12 }, (_, index) => `study-group-${stamp}-${index}@example.com`);
const userIds: string[] = [];
const groupIds: string[] = [];

async function user(index: number) {
  if (!userIds[index]) userIds[index] = (await createUser({ email: emails[index]!, password: "password123", name: `Learner ${index}` })).id;
  return userIds[index]!;
}

async function cleanup() {
  if (groupIds.length) await db.studyGroup.deleteMany({ where: { id: { in: groupIds } } });
  if (userIds.length) await db.user.deleteMany({ where: { id: { in: userIds.filter(Boolean) } } });
  await db.$disconnect();
}

afterAll(cleanup);

describe("study groups", () => {
  it("normalizes invite codes and generates unambiguous six-character codes", async () => {
    expect(normalizeInviteCode(" ab-cd23 ")).toBe("ABCD23");
    const owner = await user(0);
    const created = await createStudyGroup(owner, { name: "Nhóm HSK 1", weeklyGoalMinutes: 600, isPublic: true });
    groupIds.push(created.groupId);
    expect(created.inviteCode).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
  });

  it("creates the owner membership and joins by code idempotently", async () => {
    const owner = await user(1);
    const member = await user(2);
    const created = await createStudyGroup(owner, { name: "Cùng qua HSK 2", weeklyGoalMinutes: 300, isPublic: false });
    groupIds.push(created.groupId);
    expect((await joinStudyGroupByCode(member, created.inviteCode.toLowerCase())).groupId).toBe(created.groupId);
    expect((await joinStudyGroupByCode(member, created.inviteCode)).groupId).toBe(created.groupId);
    const detail = await getStudyGroupDetail(owner, created.groupId);
    expect(detail.memberCount).toBe(2);
    expect(detail.members.find((row) => row.userId === owner)?.role).toBe("OWNER");
    expect(detail.members.find((row) => row.userId === member)?.role).toBe("MEMBER");
  });

  it("rejects members when the group is full", async () => {
    const owner = await user(3);
    const created = await createStudyGroup(owner, { name: "Nhóm đầy", weeklyGoalMinutes: 600, isPublic: true });
    groupIds.push(created.groupId);
    for (let index = 4; index < 4 + STUDY_GROUP_MAX_MEMBERS - 1; index += 1) {
      await joinPublicStudyGroup(await user(index), created.groupId);
    }
    await expect(joinPublicStudyGroup(await user(11), created.groupId)).rejects.toMatchObject({ code: "group_full" });
  });

  it("records heartbeat segments idempotently and rejects rapid duplicate sequences", async () => {
    const learner = await user(0);
    const now = new Date("2026-12-14T10:00:00.000Z");
    expect(await recordStudyHeartbeat(learner, { clientId: "client-test-1", seq: 1, surface: "lesson" }, now)).toMatchObject({ counted: true, seconds: 30 });
    expect(await recordStudyHeartbeat(learner, { clientId: "client-test-1", seq: 1, surface: "lesson" }, now)).toMatchObject({ counted: false, reason: "duplicate" });
    expect(await recordStudyHeartbeat(learner, { clientId: "client-test-1", seq: 2, surface: "lesson" }, new Date(now.getTime() + 10_000))).toMatchObject({ counted: false, reason: "too_fast" });
    expect(await recordStudyHeartbeat(learner, { clientId: "client-test-1", seq: 2, surface: "lesson" }, new Date(now.getTime() + 30_000))).toMatchObject({ counted: true });
    expect(await db.studyTimeSegment.count({ where: { userId: learner, clientId: "client-test-1" } })).toBe(2);
  });

  it("counts weekly minutes only after joining and within the current week", async () => {
    const owner = await user(1);
    const member = await user(2);
    const detailGroups = await db.studyGroupMember.findFirstOrThrow({ where: { userId: owner }, select: { groupId: true } });
    const groupId = detailGroups.groupId;
    const now = new Date("2026-12-16T12:00:00.000Z");
    const weekStart = utcWeekStart(now);
    await db.studyGroupMember.update({
      where: { groupId_userId: { groupId, userId: member } },
      data: { joinedAt: new Date("2026-12-15T00:00:00.000Z") },
    });
    await db.studyTimeSegment.createMany({ data: [
      { userId: member, clientId: "before-join", seq: 1, surface: "LESSON", seconds: 30, occurredAt: new Date(weekStart.getTime() + 60_000) },
      { userId: member, clientId: "current-week", seq: 1, surface: "REVIEW", seconds: 30, occurredAt: now },
      { userId: member, clientId: "current-week", seq: 2, surface: "EXAM", seconds: 30, occurredAt: now },
      { userId: member, clientId: "last-week", seq: 1, surface: "LESSON", seconds: 30, occurredAt: new Date(weekStart.getTime() - 60_000) },
    ] });
    const detail = await getStudyGroupDetail(owner, groupId, now);
    const row = detail.members.find((entry) => entry.userId === member)!;
    expect(row.weeklyMinutes).toBe(minutesOf(60));
    expect(detail.weeklyMinutes).toBe(minutesOf(60));
  });

  it("requires ownership transfer before the owner leaves a nonempty group", async () => {
    const owner = await user(1);
    const member = await user(2);
    const groupId = (await db.studyGroupMember.findFirstOrThrow({ where: { userId: owner }, select: { groupId: true } })).groupId;
    await expect(leaveStudyGroup(owner, groupId)).rejects.toMatchObject({ code: "owner_must_transfer" });
    await transferStudyGroupOwnership(owner, groupId, member);
    expect((await db.studyGroupMember.findUniqueOrThrow({ where: { groupId_userId: { groupId, userId: member } } })).role).toBe("OWNER");
    await leaveStudyGroup(owner, groupId);
    expect(await db.studyGroupMember.findUnique({ where: { groupId_userId: { groupId, userId: owner } } })).toBeNull();
  });

  it("lists own private groups and public discovery cards", async () => {
    const owner = await user(5);
    const viewer = await user(6);
    const created = await createStudyGroup(owner, { name: "Nhóm public", weeklyGoalMinutes: 600, isPublic: true });
    groupIds.push(created.groupId);
    const hall = await listStudyGroups(viewer);
    expect(hall.cards.some((card) => card.id === created.groupId && card.role === null)).toBe(true);
    const ownHall = await listStudyGroups(owner);
    expect(ownHall.cards.find((card) => card.id === created.groupId)?.role).toBe("OWNER");
  });
});
