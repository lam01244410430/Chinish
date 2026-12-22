import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { getGroup, getMyGroup, listLobby } from "@/server/groups/access";
import { digestClientIp, inviteCodeDigest } from "@/server/groups/invites";
import { heartbeat } from "@/server/groups/lifecycle";
import {
  createGroup,
  deleteGroup,
  joinByCode,
  joinPublic,
  leaveGroup,
  removeMember,
  revokeInvites,
  rotateInvite,
  transferOwner,
  unblock,
  updateGroup,
} from "@/server/groups/membership";
import { utcWeekStart } from "@/server/groups/week";

const prefix = `study-groups-${randomUUID()}-`;
const userIds = new Set<string>();
const groupIds = new Set<string>();
const previousSecret = process.env.AUTH_SECRET;
process.env.AUTH_SECRET ??= "groups-db-test-secret";

async function makeUser(label = "member"): Promise<string> {
  const id = `${prefix}${label}-${randomUUID()}`;
  await db.user.create({ data: { id, email: `${id}@example.test`, name: label } });
  userIds.add(id);
  return id;
}

async function makeGroup(
  ownerId: string,
  options: { name?: string; visibility?: "PRIVATE" | "PUBLIC"; capacity?: number } = {},
) {
  const result = await createGroup(ownerId, {
    name: options.name ?? `Room ${randomUUID().slice(0, 8)}`,
    visibility: options.visibility ?? "PRIVATE",
    goalUnit: "MINUTES",
    goalTarget: 60,
    capacity: options.capacity,
  });
  groupIds.add(result.group.id);
  return result;
}

async function expectError(promise: Promise<unknown>, status: number, code: string) {
  await expect(promise).rejects.toMatchObject({ status, code });
}

async function unknownInviteCode() {
  for (const code of ["222222", "222223", "223222"]) {
    if (!(await db.groupInvite.findFirst({ where: { codeDigest: inviteCodeDigest(code) } }))) return code;
  }
  throw new Error("Could not find an unused test invite code");
}

afterAll(async () => {
  const groups = [...groupIds];
  const users = [...userIds];
  if (groups.length) await db.studyGroup.deleteMany({ where: { id: { in: groups } } });
  if (users.length) {
    await db.groupJoinAttempt.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  }
  if (previousSecret === undefined) delete process.env.AUTH_SECRET;
  else process.env.AUTH_SECRET = previousSecret;
});

describe("study group transactions", () => {
  it("creates an owner membership and current-week goal, then joins by the issued code", async () => {
    const ownerId = await makeUser("owner");
    const joinerId = await makeUser("joiner");
    const created = await makeGroup(ownerId);

    const ownerMembership = await db.groupMember.findFirst({
      where: { groupId: created.group.id, userId: ownerId, leftAt: null },
    });
    expect(ownerMembership).not.toBeNull();
    expect(
      await db.groupGoal.findUnique({
        where: { groupId_weekStart: { groupId: created.group.id, weekStart: utcWeekStart(new Date()) } },
      }),
    ).toMatchObject({ unit: "MINUTES", target: 60 });

    const joined = await joinByCode(joinerId, ` ${created.inviteCode.toLowerCase()} `, null);
    expect(joined).toMatchObject({ groupId: created.group.id, userId: joinerId });
    const storedInvite = await db.groupInvite.findFirst({ where: { groupId: created.group.id, revokedAt: null } });
    expect(storedInvite?.codeDigest).toBe(inviteCodeDigest(created.inviteCode));
    expect(storedInvite?.codeDigest).not.toContain(created.inviteCode);
  });

  it("returns member online flags and a distinct online count", async () => {
    const ownerId = await makeUser("online-owner");
    const memberId = await makeUser("online-member");
    const room = await makeGroup(ownerId, { visibility: "PUBLIC" });
    await joinPublic(memberId, room.group.id);
    const now = new Date();

    await Promise.all([
      heartbeat(ownerId, room.group.id, randomUUID(), "LOBBY", now),
      heartbeat(ownerId, room.group.id, randomUUID(), "REVIEW", now),
      heartbeat(memberId, room.group.id, randomUUID(), "DICTIONARY", now),
    ]);

    expect(await getGroup(ownerId, room.group.id)).toMatchObject({
      onlineCount: 2,
      members: expect.arrayContaining([
        expect.objectContaining({ userId: ownerId, online: true }),
        expect.objectContaining({ userId: memberId, online: true }),
      ]),
    });

    await db.groupConnection.updateMany({
      where: { groupId: room.group.id, userId: memberId },
      data: { validUntil: new Date(now.getTime() - 1_000) },
    });

    expect(await getGroup(ownerId, room.group.id)).toMatchObject({
      onlineCount: 1,
      members: expect.arrayContaining([
        expect.objectContaining({ userId: ownerId, online: true }),
        expect.objectContaining({ userId: memberId, online: false }),
      ]),
    });
  });

  it("uses the latest goal at or before the current week across my group, detail, and lobby", async () => {
    const ownerId = await makeUser("weekly-goal-owner");
    const room = await makeGroup(ownerId, { visibility: "PUBLIC" });
    const currentWeek = utcWeekStart(new Date());
    const weekW = new Date(currentWeek);
    weekW.setUTCDate(weekW.getUTCDate() - 14);
    const weekWPlusOne = new Date(weekW);
    weekWPlusOne.setUTCDate(weekWPlusOne.getUTCDate() + 7);
    const futureWeek = new Date(weekW);
    futureWeek.setUTCDate(futureWeek.getUTCDate() + 21);
    expect(new Date(weekW.getTime() + 14 * 24 * 60 * 60 * 1000).getTime()).toBe(currentWeek.getTime());

    await db.groupGoal.deleteMany({ where: { groupId: room.group.id } });
    await db.groupGoal.create({
      data: { groupId: room.group.id, weekStart: weekW, unit: "MINUTES", target: 30 },
    });

    expect((await getMyGroup(ownerId))?.goal).toEqual({ unit: "MINUTES", target: 30 });
    expect((await getGroup(ownerId, room.group.id)).goal).toEqual({ unit: "MINUTES", target: 30 });
    expect((await listLobby()).items.find((item) => item.id === room.group.id)?.goal).toEqual({
      unit: "MINUTES",
      target: 30,
    });
    await db.groupCredit.create({
      data: { groupId: room.group.id, userId: ownerId, weekStart: currentWeek, kind: "MINUTES", sourceKey: "lobby-minute-progress", seconds: 150 },
    });
    expect((await listLobby()).items.find((item) => item.id === room.group.id)?.progress).toBe(2);

    await db.groupGoal.create({
      data: { groupId: room.group.id, weekStart: weekWPlusOne, unit: "LESSONS", target: 6 },
    });
    await db.groupGoal.create({
      data: { groupId: room.group.id, weekStart: futureWeek, unit: "WORDS", target: 500 },
    });
    expect((await getMyGroup(ownerId))?.goal).toEqual({ unit: "LESSONS", target: 6 });
    expect((await getGroup(ownerId, room.group.id)).goal).toEqual({ unit: "LESSONS", target: 6 });
    expect((await listLobby()).items.find((item) => item.id === room.group.id)?.goal).toEqual({
      unit: "LESSONS",
      target: 6,
    });
    expect((await listLobby()).items.find((item) => item.id === room.group.id)?.progress).toBe(0);
  });

  it("enforces one active room per account and makes same-room joins idempotent", async () => {
    const ownerId = await makeUser("owner");
    const roomA = await makeGroup(ownerId);
    const roomB = await makeGroup(await makeUser("owner-b"), { visibility: "PUBLIC" });

    await expectError(createGroup(ownerId, {
      name: "Another room",
      visibility: "PRIVATE",
      goalUnit: "WORDS",
      goalTarget: 12,
    }), 409, "already_in_room");
    await expectError(joinByCode(ownerId, roomB.inviteCode, null), 409, "already_in_room");
    await expectError(joinPublic(ownerId, roomB.group.id), 409, "already_in_room");

    const first = await joinByCode(ownerId, roomA.inviteCode, null);
    const second = await joinByCode(ownerId, roomA.inviteCode, null);
    expect(second.id).toBe(first.id);
    expect(await db.groupMember.count({ where: { userId: ownerId, leftAt: null } })).toBe(1);
  });

  it("allows only one of ten concurrent cross-room membership operations", async () => {
    const userId = await makeUser("racing-user");
    const roomA = await makeGroup(await makeUser("race-owner-a"));
    const roomB = await makeGroup(await makeUser("race-owner-b"), { visibility: "PUBLIC" });
    const roomC = await makeGroup(await makeUser("race-owner-c"));
    const operations = [
      () => createGroup(userId, { name: "Concurrent A", visibility: "PRIVATE", goalUnit: "MINUTES", goalTarget: 10 }),
      () => createGroup(userId, { name: "Concurrent B", visibility: "PRIVATE", goalUnit: "WORDS", goalTarget: 10 }),
      () => createGroup(userId, { name: "Concurrent C", visibility: "PUBLIC", goalUnit: "LESSONS", goalTarget: 10 }),
      () => joinByCode(userId, roomA.inviteCode, null),
      () => joinByCode(userId, roomA.inviteCode, null),
      () => joinByCode(userId, roomC.inviteCode, null),
      () => joinPublic(userId, roomB.group.id),
      () => joinPublic(userId, roomB.group.id),
      () => joinPublic(userId, roomB.group.id),
      () => joinPublic(userId, roomB.group.id),
    ];

    const settled = await Promise.allSettled(operations.map((operation) => operation()));
    for (const result of settled) {
      if (result.status === "fulfilled" && "group" in result.value) groupIds.add(result.value.group.id);
    }
    expect(settled.some((result) => result.status === "fulfilled")).toBe(true);
    for (const result of settled) {
      if (result.status === "rejected") {
        expect(result.reason).toMatchObject({ status: 409, code: "already_in_room" });
      }
    }
    expect(await db.groupMember.count({ where: { userId, leftAt: null } })).toBe(1);
  });

  it("serializes capacity races so only the final available seat is taken", async () => {
    const ownerId = await makeUser("capacity-owner");
    const room = await makeGroup(ownerId, { visibility: "PUBLIC", capacity: 100 });
    const fillerIds = await Promise.all(Array.from({ length: 98 }, () => makeUser("capacity-filler")));
    await db.groupMember.createMany({ data: fillerIds.map((userId) => ({ groupId: room.group.id, userId })) });
    expect(await db.groupMember.count({ where: { groupId: room.group.id, leftAt: null } })).toBe(99);

    const joinerIds = await Promise.all(Array.from({ length: 20 }, () => makeUser("capacity-joiner")));
    const settled = await Promise.allSettled(joinerIds.map((userId) => joinPublic(userId, room.group.id)));
    expect(settled.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(settled.filter((result) => result.status === "rejected")).toHaveLength(19);
    for (const result of settled) {
      if (result.status === "rejected") expect(result.reason).toMatchObject({ status: 409, code: "room_full" });
    }
    expect(await db.groupMember.count({ where: { groupId: room.group.id, leftAt: null } })).toBe(100);
  });

  it("selects an online owner-leave successor, otherwise the earliest member, and deletes an empty room", async () => {
    const onlineOwner = await makeUser("online-owner");
    const onlineRoom = await makeGroup(onlineOwner);
    const earliest = await makeUser("earliest");
    const laterOnline = await makeUser("later-online");
    const earlyMember = await joinByCode(earliest, onlineRoom.inviteCode, null);
    const onlineMember = await joinByCode(laterOnline, onlineRoom.inviteCode, null);
    await db.groupMember.update({ where: { id: earlyMember.id }, data: { joinedAt: new Date("2020-01-01T00:00:00Z") } });
    await db.groupMember.update({ where: { id: onlineMember.id }, data: { joinedAt: new Date("2021-01-01T00:00:00Z") } });
    await db.groupConnection.create({
      data: {
        groupId: onlineRoom.group.id,
        userId: laterOnline,
        connectionId: randomUUID(),
        validUntil: new Date(Date.now() + 60_000),
      },
    });

    await leaveGroup(onlineOwner, onlineRoom.group.id);
    expect((await db.studyGroup.findUnique({ where: { id: onlineRoom.group.id } }))?.ownerId).toBe(laterOnline);

    const offlineOwner = await makeUser("offline-owner");
    const offlineRoom = await makeGroup(offlineOwner);
    const firstJoined = await makeUser("first-joined");
    const secondJoined = await makeUser("second-joined");
    const firstMember = await joinByCode(firstJoined, offlineRoom.inviteCode, null);
    await joinByCode(secondJoined, offlineRoom.inviteCode, null);
    await db.groupMember.update({ where: { id: firstMember.id }, data: { joinedAt: new Date("2022-01-01T00:00:00Z") } });
    await leaveGroup(offlineOwner, offlineRoom.group.id);
    expect((await db.studyGroup.findUnique({ where: { id: offlineRoom.group.id } }))?.ownerId).toBe(firstJoined);

    const soloOwner = await makeUser("solo-owner");
    const soloRoom = await makeGroup(soloOwner);
    const result = await leaveGroup(soloOwner, soloRoom.group.id);
    expect(result.deleted).toBe(true);
    expect(await db.studyGroup.findUnique({ where: { id: soloRoom.group.id } })).toBeNull();
    expect((await makeGroup(soloOwner)).group.ownerId).toBe(soloOwner);
  });

  it("rejects a stale expected member count without leaving or deleting the room", async () => {
    const ownerId = await makeUser("expected-count-owner");
    const room = await makeGroup(ownerId);

    await expectError(leaveGroup(ownerId, room.group.id, { expectedMemberCount: 2 }), 409, "group_changed");
    expect(await db.studyGroup.findUnique({ where: { id: room.group.id } })).not.toBeNull();
    expect(await db.groupMember.findFirst({ where: { groupId: room.group.id, userId: ownerId, leftAt: null } })).not.toBeNull();

    const result = await leaveGroup(ownerId, room.group.id, { expectedMemberCount: 1 });
    expect(result.deleted).toBe(true);
    expect(await db.studyGroup.findUnique({ where: { id: room.group.id } })).toBeNull();
  });

  it("prefers active members over suspended online successors", async () => {
    const ownerId = await makeUser("status-owner");
    const suspendedId = await makeUser("suspended-successor");
    const activeId = await makeUser("active-successor");
    const room = await makeGroup(ownerId);
    const suspendedMember = await joinByCode(suspendedId, room.inviteCode, null);
    const activeMember = await joinByCode(activeId, room.inviteCode, null);
    await db.groupMember.update({
      where: { id: suspendedMember.id },
      data: { joinedAt: new Date("2020-01-01T00:00:00Z") },
    });
    await db.groupMember.update({
      where: { id: activeMember.id },
      data: { joinedAt: new Date("2021-01-01T00:00:00Z") },
    });
    await db.user.update({ where: { id: suspendedId }, data: { status: "SUSPENDED" } });
    await db.groupConnection.create({
      data: {
        groupId: room.group.id,
        userId: suspendedId,
        connectionId: randomUUID(),
        validUntil: new Date(Date.now() + 60_000),
      },
    });

    await leaveGroup(ownerId, room.group.id);
    expect((await db.studyGroup.findUnique({ where: { id: room.group.id } }))?.ownerId).toBe(activeId);
  });

  it("rejects ownership transfer to a suspended member", async () => {
    const ownerId = await makeUser("transfer-suspended-owner");
    const targetId = await makeUser("transfer-suspended-target");
    const room = await makeGroup(ownerId);
    await joinByCode(targetId, room.inviteCode, null);
    await db.user.update({ where: { id: targetId }, data: { status: "SUSPENDED" } });

    await expectError(transferOwner(ownerId, room.group.id, targetId), 409, "target_unavailable");
    expect((await db.studyGroup.findUnique({ where: { id: room.group.id } }))?.ownerId).toBe(ownerId);
  });

  it("keeps ownership and active membership consistent when transfer and owner leave race", async () => {
    const ownerId = await makeUser("concurrent-owner");
    const targetId = await makeUser("concurrent-target");
    const room = await makeGroup(ownerId);
    await joinByCode(targetId, room.inviteCode, null);

    const results = await Promise.allSettled([
      transferOwner(ownerId, room.group.id, targetId),
      leaveGroup(ownerId, room.group.id),
    ]);
    expect(results.some((result) => result.status === "fulfilled")).toBe(true);
    const group = await db.studyGroup.findUniqueOrThrow({ where: { id: room.group.id } });
    const activeOwners = await db.groupMember.count({ where: { groupId: room.group.id, userId: group.ownerId, leftAt: null } });
    expect(activeOwners).toBe(1);
    expect(await db.groupMember.count({ where: { groupId: room.group.id, leftAt: null } })).toBeGreaterThan(0);
  });

  it("deletes group-scoped rows without deleting personal learning data", async () => {
    const ownerId = await makeUser("delete-owner");
    const memberId = await makeUser("delete-member");
    const room = await makeGroup(ownerId);
    await joinByCode(memberId, room.inviteCode, null);
    await expectError(deleteGroup(memberId, room.group.id), 403, "forbidden");

    const lesson = await db.lesson.findFirstOrThrow({ select: { id: true } });
    const word = await db.word.findFirstOrThrow({ select: { id: true } });
    const lessonAttempt = await db.lessonAttempt.create({
      data: { userId: memberId, lessonId: lesson.id, exercises: {}, total: 1 },
    });
    const examAttempt = await db.examAttempt.create({
      data: { userId: memberId, standard: "3.0", level: 1, paper: {}, keys: {} },
    });
    const reviewCard = await db.reviewCard.create({
      data: { userId: memberId, wordId: word.id, due: new Date(), origin: "groups-test" },
    });

    await deleteGroup(ownerId, room.group.id);
    expect(await db.groupMember.count({ where: { groupId: room.group.id } })).toBe(0);
    await expectError(joinByCode(memberId, room.inviteCode, null), 404, "invalid_code");
    await expectError(getGroup(memberId, room.group.id), 404, "not_found");
    expect(await db.lessonAttempt.findUnique({ where: { id: lessonAttempt.id } })).not.toBeNull();
    expect(await db.examAttempt.findUnique({ where: { id: examAttempt.id } })).not.toBeNull();
    expect(await db.reviewCard.findUnique({ where: { id: reviewCard.id } })).not.toBeNull();

    const nextRoom = await makeGroup(await makeUser("post-delete-room-owner"), { visibility: "PUBLIC" });
    expect((await joinPublic(ownerId, nextRoom.group.id)).userId).toBe(ownerId);
    expect((await joinPublic(memberId, nextRoom.group.id)).userId).toBe(memberId);
  });

  it("hides private group existence from former members on owner-only actions", async () => {
    const ownerId = await makeUser("former-member-owner");
    const formerMemberId = await makeUser("former-member");
    const currentMemberId = await makeUser("current-member");
    const room = await makeGroup(ownerId);
    await joinByCode(formerMemberId, room.inviteCode, null);
    await leaveGroup(formerMemberId, room.group.id);

    await expectError(revokeInvites(formerMemberId, room.group.id), 404, "not_found");
    await expectError(deleteGroup(formerMemberId, room.group.id), 404, "not_found");

    await joinByCode(currentMemberId, room.inviteCode, null);
    await expectError(revokeInvites(currentMemberId, room.group.id), 403, "forbidden");
    await expectError(deleteGroup(currentMemberId, room.group.id), 403, "forbidden");
  });

  it("blocks a removed member from rejoining until the owner unblocks them", async () => {
    const ownerId = await makeUser("block-owner");
    const memberId = await makeUser("blocked-member");
    const room = await makeGroup(ownerId);
    await joinByCode(memberId, room.inviteCode, null);
    expect(await removeMember(ownerId, room.group.id, memberId, { block: true })).toEqual({ removed: true, blocked: true });

    const otherRoom = await makeGroup(await makeUser("other-room-owner"), { visibility: "PUBLIC" });
    await joinPublic(memberId, otherRoom.group.id);
    await leaveGroup(memberId, otherRoom.group.id);
    await expectError(joinByCode(memberId, room.inviteCode, null), 403, "blocked");
    expect(await unblock(ownerId, room.group.id, memberId)).toEqual({ unblocked: true });
    expect((await joinByCode(memberId, room.inviteCode, null)).groupId).toBe(room.group.id);
  });

  it("rotates and revokes invites without exposing old codes", async () => {
    const ownerId = await makeUser("invite-owner");
    const firstJoiner = await makeUser("first-invite-joiner");
    const secondJoiner = await makeUser("second-invite-joiner");
    const room = await makeGroup(ownerId);
    const rotated = await rotateInvite(ownerId, room.group.id);

    await expectError(joinByCode(firstJoiner, room.inviteCode, null), 404, "invalid_code");
    expect((await joinByCode(firstJoiner, rotated.inviteCode, null)).groupId).toBe(room.group.id);
    expect(await revokeInvites(ownerId, room.group.id)).toEqual({ revoked: true });
    await expectError(joinByCode(secondJoiner, rotated.inviteCode, null), 404, "invalid_code");
  });

  it("limits failed invite attempts by user and hashed IP window", async () => {
    const wrongCode = await unknownInviteCode();
    const inviteOwner = await makeUser("rate-limit-room-owner");
    const inviteRoom = await makeGroup(inviteOwner);
    const userId = await makeUser("rate-limited-user");
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await expectError(joinByCode(userId, wrongCode, null), 404, "invalid_code");
    }
    await expectError(joinByCode(userId, wrongCode, null), 429, "too_many_requests");
    await expectError(joinByCode(userId, inviteRoom.inviteCode, null), 429, "too_many_requests");
    expect(await db.groupMember.count({ where: { userId, leftAt: null } })).toBe(0);

    const sharedIp = digestClientIp("198.51.100.73");
    expect(sharedIp).not.toBe("198.51.100.73");
    for (let userIndex = 0; userIndex < 3; userIndex += 1) {
      const sharedUser = await makeUser(`shared-ip-${userIndex}`);
      for (let attempt = 0; attempt < 10; attempt += 1) {
        await expectError(joinByCode(sharedUser, wrongCode, sharedIp), 404, "invalid_code");
      }
    }
    const fourthUser = await makeUser("shared-ip-fourth");
    await expectError(joinByCode(fourthUser, inviteRoom.inviteCode, sharedIp), 429, "too_many_requests");
    expect(await db.groupMember.count({ where: { userId: fourthUser, leftAt: null } })).toBe(0);
    const storedAttempt = await db.groupJoinAttempt.findFirst({ where: { ipDigest: sharedIp } });
    expect(storedAttempt?.ipDigest).toBe(sharedIp);
    expect(storedAttempt?.ipDigest).not.toBe("198.51.100.73");
  });

  it("hides private rooms from non-members and lists public rooms only", async () => {
    const ownerId = await makeUser("privacy-owner");
    const viewerId = await makeUser("privacy-viewer");
    const privateRoom = await makeGroup(ownerId, { visibility: "PRIVATE" });
    const publicRoom = await makeGroup(await makeUser("public-owner"), { visibility: "PUBLIC" });

    await expectError(getGroup(viewerId, privateRoom.group.id), 404, "not_found");
    const lobby = await listLobby();
    expect(lobby.items.some((item) => item.id === privateRoom.group.id)).toBe(false);
    expect(lobby.items.some((item) => item.id === publicRoom.group.id)).toBe(true);
    const visibleGroups = await db.studyGroup.findMany({
      where: { id: { in: lobby.items.map((item) => item.id) } },
      select: { id: true, visibility: true },
    });
    expect(visibleGroups.every((group) => group.visibility === "PUBLIC")).toBe(true);
  });

  it("reactivates a pending room before its deadline and rejects one after it", async () => {
    const ownerId = await makeUser("pending-owner");
    const rejoinerId = await makeUser("pending-rejoiner");
    const activePending = await makeGroup(ownerId, { visibility: "PUBLIC" });
    await db.studyGroup.update({
      where: { id: activePending.group.id },
      data: { status: "EMPTY_PENDING", emptySince: new Date(), deleteAfter: new Date(Date.now() + 60_000), lifecycleVersion: 5 },
    });
    await joinPublic(rejoinerId, activePending.group.id);
    expect(await db.studyGroup.findUnique({ where: { id: activePending.group.id } })).toMatchObject({
      status: "ACTIVE",
      emptySince: null,
      deleteAfter: null,
      lifecycleVersion: 6,
    });

    const expired = await makeGroup(await makeUser("expired-owner"), { visibility: "PUBLIC" });
    await db.studyGroup.update({
      where: { id: expired.group.id },
      data: { status: "EMPTY_PENDING", emptySince: new Date(Date.now() - 120_000), deleteAfter: new Date(Date.now() - 60_000) },
    });
    await expectError(joinPublic(await makeUser("expired-joiner"), expired.group.id), 404, "not_found");
    await expectError(joinByCode(await makeUser("expired-code-joiner"), expired.inviteCode, null), 404, "invalid_code");
  });

  it("validates capacity and schedules a next-week goal without changing this week", async () => {
    const ownerId = await makeUser("update-owner");
    await expect(createGroup(ownerId, {
      name: "Invalid capacity",
      visibility: "PRIVATE",
      goalUnit: "MINUTES",
      goalTarget: 10,
      capacity: 101,
    })).rejects.toThrow();
    const room = await makeGroup(ownerId, { capacity: 100 });
    await joinByCode(await makeUser("update-member-a"), room.inviteCode, null);
    await joinByCode(await makeUser("update-member-b"), room.inviteCode, null);
    await expectError(updateGroup(ownerId, room.group.id, { capacity: 2 }), 409, "capacity_below_members");

    const currentWeek = utcWeekStart(new Date());
    const nextWeek = new Date(currentWeek);
    nextWeek.setUTCDate(nextWeek.getUTCDate() + 7);
    await updateGroup(ownerId, room.group.id, { nextGoal: { unit: "WORDS", target: 250 } });
    expect(
      await db.groupGoal.findUnique({
        where: { groupId_weekStart: { groupId: room.group.id, weekStart: currentWeek } },
      }),
    ).toMatchObject({ unit: "MINUTES", target: 60 });
    expect(
      await db.groupGoal.findUnique({
        where: { groupId_weekStart: { groupId: room.group.id, weekStart: nextWeek } },
      }),
    ).toMatchObject({ unit: "WORDS", target: 250 });
  });
});
