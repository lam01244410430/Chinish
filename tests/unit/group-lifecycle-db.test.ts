import { randomUUID } from "node:crypto";
import type { GroupActivity } from "@prisma/client";
import { afterAll, describe, expect, it, vi } from "vitest";
import { GET as cronGet } from "@/app/api/cron/groups-sweep/route";
import { db } from "@/server/db";
import { createGroup, deleteGroup, joinByCode, leaveGroup, removeMember, transferOwner } from "@/server/groups/membership";
import { disconnect, heartbeat, sweepGroup } from "@/server/groups/lifecycle";
import { EMPTY_DELETE_MS, OWNER_OFFLINE_MS, PRESENCE_TTL_MS } from "@/server/groups/presence-config";
import { utcWeekStart } from "@/server/groups/week";
import { newCard } from "@/server/srs";

const { currentUserId, sweepDueGroupsMock } = vi.hoisted(() => ({
  currentUserId: vi.fn(),
  sweepDueGroupsMock: vi.fn(),
}));
vi.mock("@/server/auth", () => ({ currentUserId }));
vi.mock("@/server/groups/lifecycle", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/groups/lifecycle")>();
  return { ...actual, sweepDueGroups: sweepDueGroupsMock };
});

const prefix = `group-lifecycle-${randomUUID()}-`;
const userIds = new Set<string>();
const groupIds = new Set<string>();
const previousAuthSecret = process.env.AUTH_SECRET;
process.env.AUTH_SECRET ??= "group-lifecycle-db-test-secret";
sweepDueGroupsMock.mockImplementation(async () => ({
  deleted: 0,
  pending: 0,
  transferred: 0,
  processed: 0,
}));

async function makeUser(label = "member"): Promise<string> {
  const id = `${prefix}${label}-${randomUUID()}`;
  await db.user.create({ data: { id, email: `${id}@example.test`, name: label } });
  userIds.add(id);
  return id;
}

async function makeGroup(ownerId: string, visibility: "PRIVATE" | "PUBLIC" = "PRIVATE") {
  const result = await createGroup(ownerId, {
    name: `Lifecycle room ${randomUUID().slice(0, 8)}`,
    visibility,
    goalUnit: "MINUTES",
    goalTarget: 60,
  });
  groupIds.add(result.group.id);
  return result;
}

async function addConnection(
  groupId: string,
  userId: string,
  validUntil: Date,
  activity: GroupActivity = "LOBBY",
  connectionId = randomUUID(),
) {
  await db.groupConnection.create({ data: { groupId, userId, connectionId, validUntil, activity } });
  return connectionId;
}

async function expectError(promise: Promise<unknown>, status: number, code: string) {
  await expect(promise).rejects.toMatchObject({ status, code });
}

afterAll(async () => {
  const groups = [...groupIds];
  const users = [...userIds];
  if (groups.length) await db.studyGroup.deleteMany({ where: { id: { in: groups } } });
  if (users.length) {
    await db.groupJoinAttempt.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  }
  if (previousAuthSecret === undefined) delete process.env.AUTH_SECRET;
  else process.env.AUTH_SECRET = previousAuthSecret;
});

describe("group presence and lifecycle", () => {
  it("requires membership, records heartbeat activity, and supports multiple devices", async () => {
    const ownerId = await makeUser("heartbeat-owner");
    const nonMemberId = await makeUser("heartbeat-nonmember");
    const room = await makeGroup(ownerId);
    const now = new Date();

    await expectError(heartbeat(nonMemberId, room.group.id, randomUUID(), "LESSON", now), 404, "not_found");
    const firstConnectionId = randomUUID();
    const first = await heartbeat(ownerId, room.group.id, firstConnectionId, "LESSON", now);
    expect(first.validUntil).toEqual(new Date(now.getTime() + PRESENCE_TTL_MS));
    expect(first).toMatchObject({ status: "ACTIVE", ownerId, lifecycleVersion: 1 });
    expect(await db.groupConnection.findUnique({
      where: { groupId_userId_connectionId: { groupId: room.group.id, userId: ownerId, connectionId: firstConnectionId } },
    })).toMatchObject({ activity: "LESSON", updatedAt: now });

    const second = await heartbeat(ownerId, room.group.id, randomUUID(), "REVIEW", new Date(now.getTime() + 1_000));
    expect(second.validUntil).toEqual(new Date(now.getTime() + 1_000 + PRESENCE_TTL_MS));
    expect(await db.groupConnection.count({ where: { groupId: room.group.id, userId: ownerId } })).toBe(2);
    expect(await db.groupMember.count({ where: { groupId: room.group.id, userId: ownerId, leftAt: null } })).toBe(1);
  });

  it("expires empty rooms, reactivates before the deadline, and rejects later heartbeats and invites", async () => {
    const ownerId = await makeUser("expiry-owner");
    const room = await makeGroup(ownerId);
    const initialExpiry = new Date(Date.now() + 30_000);
    await addConnection(room.group.id, ownerId, initialExpiry);

    await sweepGroup(room.group.id, new Date(initialExpiry.getTime() + 1));
    const pending = await db.studyGroup.findUniqueOrThrow({ where: { id: room.group.id } });
    expect(pending.status).toBe("EMPTY_PENDING");
    expect(pending.emptySince).toEqual(initialExpiry);
    expect(pending.deleteAfter).toEqual(new Date(initialExpiry.getTime() + EMPTY_DELETE_MS));

    const reconnectAt = new Date(pending.deleteAfter!.getTime() - 1);
    const reconnected = await heartbeat(ownerId, room.group.id, randomUUID(), "DOCUMENT", reconnectAt);
    expect(reconnected.validUntil).toEqual(new Date(reconnectAt.getTime() + PRESENCE_TTL_MS));
    expect(reconnected).toMatchObject({ status: "ACTIVE", lifecycleVersion: pending.lifecycleVersion + 1 });

    await sweepGroup(room.group.id, new Date(reconnected.validUntil.getTime() + 1));
    const pendingAgain = await db.studyGroup.findUniqueOrThrow({ where: { id: room.group.id } });
    expect(pendingAgain.status).toBe("EMPTY_PENDING");
    await sweepGroup(room.group.id, pendingAgain.deleteAfter!);
    expect(await db.studyGroup.findUnique({ where: { id: room.group.id } })).toBeNull();
    await expectError(heartbeat(ownerId, room.group.id, randomUUID(), "LOBBY", pendingAgain.deleteAfter!), 404, "not_found");
    await expectError(joinByCode(ownerId, room.inviteCode, null), 404, "invalid_code");
  });

  it("serializes heartbeat-versus-sweep races around each deletion deadline", async () => {
    for (let iteration = 0; iteration < 20; iteration += 1) {
      const ownerId = await makeUser(`race-owner-${iteration}`);
      const room = await makeGroup(ownerId);
      const deadline = new Date(Date.now() + 1_000);
      await db.studyGroup.update({
        where: { id: room.group.id },
        data: {
          status: "EMPTY_PENDING",
          emptySince: new Date(deadline.getTime() - EMPTY_DELETE_MS),
          deleteAfter: deadline,
        },
      });
      const heartbeatAt = new Date(deadline.getTime() - 1);
      const sweepAt = new Date(deadline.getTime() + 1);
      const [heartbeatResult] = await Promise.allSettled([
        heartbeat(ownerId, room.group.id, randomUUID(), "LOBBY", heartbeatAt),
        sweepGroup(room.group.id, sweepAt),
      ]);
      const group = await db.studyGroup.findUnique({ where: { id: room.group.id } });

      if (!group) expect(heartbeatResult.status).toBe("rejected");
      if (heartbeatResult.status === "fulfilled") expect(group).not.toBeNull();
      if (group?.status === "EMPTY_PENDING") {
        expect(await db.groupConnection.count({
          where: { groupId: room.group.id, validUntil: { gt: sweepAt } },
        })).toBe(0);
      }
    }
  });

  it("transfers after ten offline minutes only to online members and keeps returning owners as members", async () => {
    const ownerId = await makeUser("succession-owner");
    const room = await makeGroup(ownerId);
    const earlierOfflineId = await makeUser("earlier-offline");
    const laterOnlineId = await makeUser("later-online-active");
    const earlier = await joinByCode(earlierOfflineId, room.inviteCode, null);
    const later = await joinByCode(laterOnlineId, room.inviteCode, null);
    await db.groupMember.update({ where: { id: earlier.id }, data: { joinedAt: new Date("2020-01-01T00:00:00Z") } });
    await db.groupMember.update({ where: { id: later.id }, data: { joinedAt: new Date("2021-01-01T00:00:00Z") } });

    const tenMinuteMark = new Date(Date.now() + 5_000);
    await db.studyGroup.update({
      where: { id: room.group.id },
      data: { ownerSince: new Date(tenMinuteMark.getTime() - OWNER_OFFLINE_MS) },
    });
    await addConnection(room.group.id, laterOnlineId, new Date(tenMinuteMark.getTime() + 60_000));
    await sweepGroup(room.group.id, new Date(tenMinuteMark.getTime() - 1));
    expect((await db.studyGroup.findUniqueOrThrow({ where: { id: room.group.id } })).ownerId).toBe(ownerId);

    await sweepGroup(room.group.id, tenMinuteMark);
    expect(await db.studyGroup.findUniqueOrThrow({ where: { id: room.group.id } })).toMatchObject({
      ownerId: laterOnlineId,
      ownerSince: tenMinuteMark,
    });
    const returningOwner = await heartbeat(ownerId, room.group.id, randomUUID(), "LOBBY", new Date(tenMinuteMark.getTime() + 1_000));
    expect(returningOwner.ownerId).toBe(laterOnlineId);
    expect(await db.groupMember.findFirst({ where: { groupId: room.group.id, userId: ownerId, leftAt: null } })).not.toBeNull();

    const offlineOwnerId = await makeUser("no-successor-owner");
    const offlineRoom = await makeGroup(offlineOwnerId);
    const offlineMemberId = await makeUser("no-successor-offline");
    await joinByCode(offlineMemberId, offlineRoom.inviteCode, null);
    const noOnlineAt = new Date(Date.now() + 5_000);
    await db.studyGroup.update({
      where: { id: offlineRoom.group.id },
      data: { ownerSince: new Date(noOnlineAt.getTime() - OWNER_OFFLINE_MS - 1) },
    });
    await sweepGroup(offlineRoom.group.id, noOnlineAt);
    expect(await db.studyGroup.findUniqueOrThrow({ where: { id: offlineRoom.group.id } })).toMatchObject({
      status: "EMPTY_PENDING",
      ownerId: offlineOwnerId,
    });
  });

  it("does not undo a manual transfer to an offline member before ownerSince reaches ten minutes", async () => {
    const firstOwnerId = await makeUser("manual-transfer-owner");
    const room = await makeGroup(firstOwnerId);
    const targetId = await makeUser("manual-transfer-target");
    const onlineId = await makeUser("manual-transfer-online");
    await joinByCode(targetId, room.inviteCode, null);
    await joinByCode(onlineId, room.inviteCode, null);
    await addConnection(
      room.group.id,
      onlineId,
      new Date(Date.now() + OWNER_OFFLINE_MS + EMPTY_DELETE_MS),
    );

    await transferOwner(firstOwnerId, room.group.id, targetId);
    const transferred = await db.studyGroup.findUniqueOrThrow({ where: { id: room.group.id } });
    await sweepGroup(room.group.id, new Date(transferred.ownerSince.getTime() + OWNER_OFFLINE_MS - 1));
    expect((await db.studyGroup.findUniqueOrThrow({ where: { id: room.group.id } })).ownerId).toBe(targetId);
  });

  it("commits overdue owner succession before denying the former owner's mutation", async () => {
    const ownerId = await makeUser("stale-owner");
    const room = await makeGroup(ownerId);
    const memberId = await makeUser("stale-owner-successor");
    await joinByCode(memberId, room.inviteCode, null);

    const now = new Date();
    await db.studyGroup.update({
      where: { id: room.group.id },
      data: { ownerSince: new Date(now.getTime() - OWNER_OFFLINE_MS - 1) },
    });
    await addConnection(room.group.id, memberId, new Date(now.getTime() + PRESENCE_TTL_MS));

    await expectError(deleteGroup(ownerId, room.group.id), 403, "forbidden");
    expect(await db.studyGroup.findUniqueOrThrow({ where: { id: room.group.id } })).toMatchObject({
      ownerId: memberId,
    });
  });

  it("waits ten minutes after an owner's last connection is disconnected", async () => {
    const ownerId = await makeUser("disconnect-owner-succession");
    const room = await makeGroup(ownerId);
    const memberId = await makeUser("disconnect-online-successor");
    await joinByCode(memberId, room.inviteCode, null);

    const disconnectedAt = new Date(Date.now() + 60_000);
    await db.studyGroup.update({
      where: { id: room.group.id },
      data: { ownerSince: new Date(disconnectedAt.getTime() - OWNER_OFFLINE_MS - 60_000) },
    });
    const ownerConnectionId = await addConnection(
      room.group.id,
      ownerId,
      new Date(disconnectedAt.getTime() + PRESENCE_TTL_MS),
    );
    const memberConnectionId = await addConnection(
      room.group.id,
      memberId,
      new Date(disconnectedAt.getTime() + PRESENCE_TTL_MS),
    );

    await disconnect(ownerId, room.group.id, ownerConnectionId, disconnectedAt);
    await sweepGroup(room.group.id, new Date(disconnectedAt.getTime() + 1_000));
    expect((await db.studyGroup.findUniqueOrThrow({ where: { id: room.group.id } })).ownerId).toBe(ownerId);

    for (const minutes of [2, 5, 8]) {
      await heartbeat(
        memberId,
        room.group.id,
        memberConnectionId,
        "LOBBY",
        new Date(disconnectedAt.getTime() + minutes * 60_000),
      );
    }

    await sweepGroup(room.group.id, new Date(disconnectedAt.getTime() + OWNER_OFFLINE_MS));
    expect((await db.studyGroup.findUniqueOrThrow({ where: { id: room.group.id } })).ownerId).toBe(memberId);
  });

  it("caps connection history and preserves the latest disconnect timestamp", async () => {
    const ownerId = await makeUser("connection-history-owner");
    const room = await makeGroup(ownerId);
    const successorId = await makeUser("connection-history-successor");
    await joinByCode(successorId, room.inviteCode, null);

    const firstHeartbeatAt = new Date(Date.now() + 60_000);
    await db.studyGroup.update({
      where: { id: room.group.id },
      data: { ownerSince: new Date(firstHeartbeatAt.getTime() - OWNER_OFFLINE_MS - 60_000) },
    });
    const firstConnectionId = await addConnection(
      room.group.id,
      ownerId,
      new Date(firstHeartbeatAt.getTime() + PRESENCE_TTL_MS),
    );
    let lastDisconnectAt = new Date(firstHeartbeatAt.getTime());

    for (let index = 0; index < 15; index += 1) {
      const heartbeatAt = new Date(firstHeartbeatAt.getTime() + index * 1_000);
      const connectionId = index === 0 ? firstConnectionId : randomUUID();
      await heartbeat(ownerId, room.group.id, connectionId, "LOBBY", heartbeatAt);
      lastDisconnectAt = new Date(heartbeatAt.getTime() + 500);
      await disconnect(ownerId, room.group.id, connectionId, lastDisconnectAt);
    }

    expect(await db.groupConnection.count({ where: { groupId: room.group.id, userId: ownerId } })).toBeLessThanOrEqual(11);
    expect((await db.groupConnection.aggregate({
      where: { groupId: room.group.id, userId: ownerId },
      _max: { validUntil: true },
    }))._max.validUntil).toEqual(lastDisconnectAt);
    expect(await db.studyGroup.findUniqueOrThrow({ where: { id: room.group.id } })).toMatchObject({
      ownerId,
      status: "EMPTY_PENDING",
      emptySince: lastDisconnectAt,
      deleteAfter: new Date(lastDisconnectAt.getTime() + EMPTY_DELETE_MS),
    });

    await addConnection(
      room.group.id,
      successorId,
      new Date(lastDisconnectAt.getTime() + OWNER_OFFLINE_MS + PRESENCE_TTL_MS),
    );
    await sweepGroup(room.group.id, new Date(lastDisconnectAt.getTime() + 1_000));
    expect((await db.studyGroup.findUniqueOrThrow({ where: { id: room.group.id } })).ownerId).toBe(ownerId);

    await sweepGroup(room.group.id, new Date(lastDisconnectAt.getTime() + OWNER_OFFLINE_MS));
    expect((await db.studyGroup.findUniqueOrThrow({ where: { id: room.group.id } })).ownerId).toBe(successorId);
  });

  it("keeps a live connection while pruning expired connection history", async () => {
    const ownerId = await makeUser("live-connection-owner");
    const room = await makeGroup(ownerId);
    const firstHeartbeatAt = new Date(Date.now() + 60_000);
    const liveConnectionId = randomUUID();
    await heartbeat(ownerId, room.group.id, liveConnectionId, "LOBBY", firstHeartbeatAt);

    let lastDisconnectAt = firstHeartbeatAt;
    for (let index = 0; index < 12; index += 1) {
      const heartbeatAt = new Date(firstHeartbeatAt.getTime() + (index + 1) * 1_000);
      const connectionId = randomUUID();
      await heartbeat(ownerId, room.group.id, connectionId, "LOBBY", heartbeatAt);
      lastDisconnectAt = new Date(heartbeatAt.getTime() + 500);
      await disconnect(ownerId, room.group.id, connectionId, lastDisconnectAt);
    }

    const liveConnection = await db.groupConnection.findUnique({
      where: {
        groupId_userId_connectionId: {
          groupId: room.group.id,
          userId: ownerId,
          connectionId: liveConnectionId,
        },
      },
    });
    expect(liveConnection?.validUntil.getTime()).toBeGreaterThan(lastDisconnectAt.getTime());
    expect(await db.groupConnection.count({ where: { groupId: room.group.id, userId: ownerId } })).toBeLessThanOrEqual(11);

    const sweepAt = new Date(lastDisconnectAt.getTime() + 1_000);
    await sweepGroup(room.group.id, sweepAt);
    expect(await db.studyGroup.findUniqueOrThrow({ where: { id: room.group.id } })).toMatchObject({
      status: "ACTIVE",
      ownerId,
    });
  });

  it("keeps at most ten live connections per user and group", async () => {
    const ownerId = await makeUser("live-connection-cap-owner");
    const room = await makeGroup(ownerId);
    const now = new Date(Date.now() + 60_000);

    for (let index = 0; index < 12; index += 1) {
      await heartbeat(ownerId, room.group.id, randomUUID(), "LOBBY", now);
    }

    expect(await db.groupConnection.count({
      where: { groupId: room.group.id, userId: ownerId, validUntil: { gt: now } },
    })).toBe(10);
  });

  it("releases an expired membership before creating a new room without deleting personal data", async () => {
    const userId = await makeUser("expired-owner");
    const oldRoom = await makeGroup(userId);
    const otherOwnerId = await makeUser("other-room-owner");
    const otherRoom = await makeGroup(otherOwnerId);
    const lesson = await db.lesson.findUniqueOrThrow({ where: { id: "hsk1-u1-l1" }, select: { id: true } });
    const word = await db.word.findFirstOrThrow({ select: { id: true } });
    const attempt = await db.lessonAttempt.create({
      data: {
        userId,
        lessonId: lesson.id,
        total: 0,
        exercises: { keys: [], exercises: [] },
        answers: {},
      },
    });
    const reviewCard = await db.reviewCard.create({
      data: { userId, wordId: word.id, origin: "saved", ...newCard(new Date()) },
    });
    const credit = await db.groupCredit.create({
      data: {
        groupId: otherRoom.group.id,
        weekStart: utcWeekStart(new Date()),
        userId,
        kind: "LESSONS",
        sourceKey: randomUUID(),
        seconds: 60,
      },
    });
    const now = new Date();
    await db.studyGroup.update({
      where: { id: oldRoom.group.id },
      data: {
        status: "EMPTY_PENDING",
        emptySince: new Date(now.getTime() - EMPTY_DELETE_MS - 1),
        deleteAfter: new Date(now.getTime() - 1),
      },
    });

    const replacement = await makeGroup(userId);
    expect(await db.studyGroup.findUnique({ where: { id: oldRoom.group.id } })).toBeNull();
    expect(replacement.group.id).not.toBe(oldRoom.group.id);
    expect(await db.lessonAttempt.findUnique({ where: { id: attempt.id } })).not.toBeNull();
    expect(await db.reviewCard.findUnique({ where: { id: reviewCard.id } })).not.toBeNull();
    expect(await db.groupCredit.findUnique({ where: { id: credit.id } })).toMatchObject({
      groupId: otherRoom.group.id,
      userId,
    });
  });

  it("removes presence on leave and schedules rooms empty after a final leave or disconnect", async () => {
    const ownerId = await makeUser("leave-owner");
    const room = await makeGroup(ownerId);
    const leaverId = await makeUser("leaver");
    const removedId = await makeUser("removed-member");
    await joinByCode(leaverId, room.inviteCode, null);
    await joinByCode(removedId, room.inviteCode, null);
    const validUntil = new Date(Date.now() + 60_000);
    const leaverConnectionId = await addConnection(room.group.id, leaverId, validUntil);
    const removedConnectionId = await addConnection(room.group.id, removedId, validUntil);
    await addConnection(room.group.id, ownerId, validUntil);
    await leaveGroup(leaverId, room.group.id);
    const leaverConnection = await db.groupConnection.findUnique({
      where: { groupId_userId_connectionId: { groupId: room.group.id, userId: leaverId, connectionId: leaverConnectionId } },
    });
    expect(leaverConnection).not.toBeNull();
    expect(leaverConnection!.validUntil.getTime()).toBeLessThanOrEqual(Date.now());
    await joinByCode(leaverId, room.inviteCode, null);
    const reconnectedAt = new Date();
    await heartbeat(leaverId, room.group.id, leaverConnectionId, "LESSON", reconnectedAt);
    expect(await db.groupConnection.findUnique({
      where: { groupId_userId_connectionId: { groupId: room.group.id, userId: leaverId, connectionId: leaverConnectionId } },
    })).toMatchObject({
      validUntil: new Date(reconnectedAt.getTime() + PRESENCE_TTL_MS),
      activity: "LESSON",
    });
    await removeMember(ownerId, room.group.id, removedId, {});
    const removedConnection = await db.groupConnection.findUnique({
      where: { groupId_userId_connectionId: { groupId: room.group.id, userId: removedId, connectionId: removedConnectionId } },
    });
    expect(removedConnection).not.toBeNull();
    expect(removedConnection!.validUntil.getTime()).toBeLessThanOrEqual(Date.now());

    const lastOwnerId = await makeUser("last-leaver-owner");
    const lastRoom = await makeGroup(lastOwnerId);
    const offlineSuccessorId = await makeUser("last-leaver-offline");
    await joinByCode(offlineSuccessorId, lastRoom.inviteCode, null);
    await addConnection(lastRoom.group.id, lastOwnerId, new Date(Date.now() + 60_000));
    await leaveGroup(lastOwnerId, lastRoom.group.id);
    expect(await db.studyGroup.findUniqueOrThrow({ where: { id: lastRoom.group.id } })).toMatchObject({
      status: "EMPTY_PENDING",
      ownerId: offlineSuccessorId,
    });

    const disconnectOwnerId = await makeUser("disconnect-owner");
    const disconnectRoom = await makeGroup(disconnectOwnerId);
    const disconnectAt = new Date(Date.now() + 5_000);
    const connectionId = await addConnection(
      disconnectRoom.group.id,
      disconnectOwnerId,
      new Date(disconnectAt.getTime() + 60_000),
    );
    await disconnect(disconnectOwnerId, disconnectRoom.group.id, connectionId, disconnectAt);
    expect(await db.studyGroup.findUniqueOrThrow({ where: { id: disconnectRoom.group.id } })).toMatchObject({
      status: "EMPTY_PENDING",
      emptySince: disconnectAt,
    });
  });

  it("preserves the full empty-room grace after a final leave or removal", async () => {
    const leaveOwnerId = await makeUser("final-leave-owner");
    const leaveRoom = await makeGroup(leaveOwnerId);
    const offlineMemberId = await makeUser("final-leave-offline-member");
    await joinByCode(offlineMemberId, leaveRoom.inviteCode, null);
    const leaveConnectionId = await addConnection(
      leaveRoom.group.id,
      leaveOwnerId,
      new Date(Date.now() + 60_000),
    );

    await leaveGroup(leaveOwnerId, leaveRoom.group.id);
    const expiredLeaveConnection = await db.groupConnection.findUniqueOrThrow({
      where: {
        groupId_userId_connectionId: {
          groupId: leaveRoom.group.id,
          userId: leaveOwnerId,
          connectionId: leaveConnectionId,
        },
      },
    });
    const leaveAt = expiredLeaveConnection.updatedAt;
    const leaveDeleteAfter = new Date(leaveAt.getTime() + EMPTY_DELETE_MS);
    expect(expiredLeaveConnection.validUntil).toEqual(leaveAt);
    expect(await db.studyGroup.findUniqueOrThrow({ where: { id: leaveRoom.group.id } })).toMatchObject({
      status: "EMPTY_PENDING",
      emptySince: leaveAt,
      deleteAfter: leaveDeleteAfter,
    });
    await sweepGroup(leaveRoom.group.id, new Date(leaveDeleteAfter.getTime() - 1));
    expect(await db.studyGroup.findUnique({ where: { id: leaveRoom.group.id } })).not.toBeNull();
    await sweepGroup(leaveRoom.group.id, leaveDeleteAfter);
    expect(await db.studyGroup.findUnique({ where: { id: leaveRoom.group.id } })).toBeNull();

    const removeOwnerId = await makeUser("final-remove-owner");
    const removeRoom = await makeGroup(removeOwnerId);
    const onlineMemberId = await makeUser("final-remove-online-member");
    await joinByCode(onlineMemberId, removeRoom.inviteCode, null);
    const removeConnectionId = await addConnection(
      removeRoom.group.id,
      onlineMemberId,
      new Date(Date.now() + 60_000),
    );

    await removeMember(removeOwnerId, removeRoom.group.id, onlineMemberId, {});
    const expiredRemovedConnection = await db.groupConnection.findUniqueOrThrow({
      where: {
        groupId_userId_connectionId: {
          groupId: removeRoom.group.id,
          userId: onlineMemberId,
          connectionId: removeConnectionId,
        },
      },
    });
    const removeAt = expiredRemovedConnection.updatedAt;
    const removeDeleteAfter = new Date(removeAt.getTime() + EMPTY_DELETE_MS);
    expect(expiredRemovedConnection.validUntil).toEqual(removeAt);
    expect(await db.studyGroup.findUniqueOrThrow({ where: { id: removeRoom.group.id } })).toMatchObject({
      status: "EMPTY_PENDING",
      emptySince: removeAt,
      deleteAfter: removeDeleteAfter,
    });
    await sweepGroup(removeRoom.group.id, new Date(removeDeleteAfter.getTime() - 1));
    expect(await db.studyGroup.findUnique({ where: { id: removeRoom.group.id } })).not.toBeNull();
    await sweepGroup(removeRoom.group.id, removeDeleteAfter);
    expect(await db.studyGroup.findUnique({ where: { id: removeRoom.group.id } })).toBeNull();
  });

  it("authenticates cron requests and returns lifecycle sweep counts", async () => {
    const ownerId = await makeUser("cron-owner");
    const room = await makeGroup(ownerId);
    const now = new Date();
    await db.studyGroup.update({
      where: { id: room.group.id },
      data: {
        status: "EMPTY_PENDING",
        emptySince: new Date(now.getTime() - EMPTY_DELETE_MS - 1),
        deleteAfter: new Date(now.getTime() - 1),
      },
    });

    const previousCronSecret = process.env.CRON_SECRET;
    sweepDueGroupsMock.mockClear();
    sweepDueGroupsMock.mockImplementation(async (_limit = 50, sweepNow = new Date()) => {
      const result = await sweepGroup(room.group.id, sweepNow);
      return {
        deleted: result.state === "deleted" ? 1 : 0,
        pending: result.state === "pending" ? 1 : 0,
        transferred: result.transferred ? 1 : 0,
        processed: 1,
      };
    });
    try {
      process.env.CRON_SECRET = "lifecycle-cron-test-secret";
      expect((await cronGet(new Request("http://localhost/api/cron/groups-sweep"))).status).toBe(401);

      expect((await cronGet(new Request("http://localhost/api/cron/groups-sweep", {
        headers: { Authorization: "Bearer wrong-secret" },
      }))).status).toBe(401);

      delete process.env.CRON_SECRET;
      expect((await cronGet(new Request("http://localhost/api/cron/groups-sweep", {
        headers: { Authorization: "Bearer lifecycle-cron-test-secret" },
      }))).status).toBe(401);

      process.env.CRON_SECRET = "lifecycle-cron-test-secret";
      const response = await cronGet(new Request("http://localhost/api/cron/groups-sweep", {
        headers: { Authorization: "Bearer lifecycle-cron-test-secret" },
      }));
      expect(response.status).toBe(200);
      expect(sweepDueGroupsMock).toHaveBeenCalledWith(500);
      const counts = await response.json() as { deleted: number; pending: number; transferred: number };
      expect(Object.keys(counts).sort()).toEqual(["deleted", "pending", "transferred"]);
      expect(counts.deleted).toBeGreaterThanOrEqual(1);
      expect(await db.studyGroup.findUnique({ where: { id: room.group.id } })).toBeNull();
    } finally {
      sweepDueGroupsMock.mockImplementation(async () => ({
        deleted: 0,
        pending: 0,
        transferred: 0,
        processed: 0,
      }));
      if (previousCronSecret === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = previousCronSecret;
    }
  });

  it("reports distinct online active members in the lobby and excludes expired rooms", async () => {
    const ownerId = await makeUser("lobby-owner");
    const room = await makeGroup(ownerId, "PUBLIC");
    const memberId = await makeUser("lobby-member");
    await joinByCode(memberId, room.inviteCode, null);
    const validUntil = new Date(Date.now() + 60_000);
    await addConnection(room.group.id, ownerId, validUntil);
    await addConnection(room.group.id, ownerId, validUntil);
    await addConnection(room.group.id, memberId, validUntil);

    const expiredOwnerId = await makeUser("lobby-expired-owner");
    const expiredRoom = await makeGroup(expiredOwnerId, "PUBLIC");
    const now = new Date();
    await db.studyGroup.update({
      where: { id: expiredRoom.group.id },
      data: {
        status: "EMPTY_PENDING",
        emptySince: new Date(now.getTime() - EMPTY_DELETE_MS - 1),
        deleteAfter: new Date(now.getTime() - 1),
      },
    });

    const lobby = await (await import("@/server/groups/access")).listLobby();
    expect(lobby.items.find((item) => item.id === room.group.id)).toMatchObject({ onlineCount: 2 });
    expect(lobby.items.some((item) => item.id === expiredRoom.group.id)).toBe(false);
  });
});
