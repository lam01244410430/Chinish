import { Prisma, type GroupActivity } from "@prisma/client";
import { db } from "@/server/db";
import { notFound } from "@/server/errors";
import { EMPTY_DELETE_MS, OWNER_OFFLINE_MS, PRESENCE_TTL_MS } from "./presence-config";
import { purgeGroup } from "./purge";

type Tx = Prisma.TransactionClient;
export type LifecycleState = "deleted" | "active" | "pending";

type SweepResult = {
  state: LifecycleState;
  transferred: boolean;
};

async function lockGroup(tx: Tx, groupId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "study_group" WHERE id = ${groupId} FOR UPDATE
  `;
  return rows.length > 0;
}

async function capUserConnections(tx: Tx, groupId: string, userId: string, now: Date): Promise<void> {
  const liveConnections = await tx.groupConnection.findMany({
    where: { groupId, userId, validUntil: { gt: now } },
    orderBy: [{ updatedAt: "desc" }, { connectionId: "asc" }],
    take: 10,
    select: { connectionId: true },
  });
  const latestExpiredConnection = await tx.groupConnection.findFirst({
    where: { groupId, userId, validUntil: { lte: now } },
    orderBy: [{ validUntil: "desc" }, { updatedAt: "desc" }, { connectionId: "asc" }],
    select: { connectionId: true },
  });
  const retainedConnectionIds = [
    ...liveConnections.map((connection) => connection.connectionId),
    ...(latestExpiredConnection ? [latestExpiredConnection.connectionId] : []),
  ];
  if (retainedConnectionIds.length === 0) return;

  await tx.groupConnection.deleteMany({
    where: {
      groupId,
      userId,
      connectionId: { notIn: retainedConnectionIds },
    },
  });
}

export async function stepGroup(tx: Tx, groupId: string, now = new Date()): Promise<SweepResult> {
  const group = await tx.studyGroup.findUnique({ where: { id: groupId } });
  if (!group) return { state: "deleted", transferred: false };

  if (group.status === "EMPTY_PENDING" && (!group.deleteAfter || group.deleteAfter <= now)) {
    await purgeGroup(tx, groupId);
    return { state: "deleted", transferred: false };
  }

  const online = await tx.$queryRaw<Array<{ user_id: string }>>`
    SELECT DISTINCT connection.user_id
    FROM "group_connection" AS connection
    JOIN "group_member" AS member
      ON member.group_id = connection.group_id
      AND member.user_id = connection.user_id
      AND member.left_at IS NULL
    WHERE connection.group_id = ${groupId}
      AND connection.valid_until > ${now}
  `;

  if (online.length === 0) {
    if (group.status === "ACTIVE") {
      const connections = await tx.groupConnection.aggregate({
        where: { groupId },
        _max: { validUntil: true },
      });
      const latestValidUntil = connections._max.validUntil?.getTime() ?? group.createdAt.getTime();
      const emptySince = new Date(Math.min(
        Math.max(latestValidUntil, group.createdAt.getTime()),
        now.getTime(),
      ));
      const deleteAfter = new Date(emptySince.getTime() + EMPTY_DELETE_MS);
      await tx.studyGroup.update({
        where: { id: groupId },
        data: { status: "EMPTY_PENDING", emptySince, deleteAfter },
      });
      if (deleteAfter <= now) {
        await purgeGroup(tx, groupId);
        return { state: "deleted", transferred: false };
      }
      return { state: "pending", transferred: false };
    }
    return { state: "pending", transferred: false };
  }

  let activeGroup = group;
  if (group.status === "EMPTY_PENDING") {
    activeGroup = await tx.studyGroup.update({
      where: { id: groupId },
      data: { status: "ACTIVE", emptySince: null, deleteAfter: null, lifecycleVersion: { increment: 1 } },
    });
  }

  const ownerIsOnline = online.some((connection) => connection.user_id === activeGroup.ownerId);
  if (!ownerIsOnline) {
    const ownerConnections = await tx.groupConnection.aggregate({
      where: { groupId, userId: activeGroup.ownerId },
      _max: { validUntil: true },
    });
    const ownerOfflineSince = Math.max(
      ownerConnections._max.validUntil?.getTime() ?? Number.NEGATIVE_INFINITY,
      activeGroup.ownerSince.getTime(),
    );
    if (now.getTime() - ownerOfflineSince >= OWNER_OFFLINE_MS) {
      const successors = await tx.$queryRaw<Array<{ user_id: string }>>`
        SELECT member.user_id
        FROM "group_member" AS member
        JOIN "user" AS account ON account.id = member.user_id
        WHERE member.group_id = ${groupId}
          AND member.left_at IS NULL
          AND member.user_id <> ${activeGroup.ownerId}
          AND EXISTS (
            SELECT 1
            FROM "group_connection" AS connection
            WHERE connection.group_id = member.group_id
              AND connection.user_id = member.user_id
              AND connection.valid_until > ${now}
          )
        ORDER BY (account.status = 'ACTIVE') DESC, member.joined_at ASC, member.id ASC
        LIMIT 1
      `;
      const successor = successors[0];
      if (successor) {
        await tx.studyGroup.update({
          where: { id: groupId },
          data: { ownerId: successor.user_id, ownerSince: now },
        });
        await tx.groupEvent.create({
          data: {
            groupId,
            actorId: null,
            type: "owner_transferred",
            data: { fromUserId: activeGroup.ownerId, toUserId: successor.user_id, reason: "owner_offline" },
          },
        });
        return { state: "active", transferred: true };
      }
    }
  }

  return { state: "active", transferred: false };
}

export async function heartbeat(
  userId: string,
  groupId: string,
  connectionId: string,
  activity: GroupActivity,
  now = new Date(),
): Promise<{ validUntil: Date; status: string; ownerId: string; lifecycleVersion: number }> {
  return db.$transaction(async (tx) => {
    if (!(await lockGroup(tx, groupId))) throw notFound("Group");
    const stepped = await stepGroup(tx, groupId, now);
    if (stepped.state === "deleted") throw notFound("Group");

    const member = await tx.groupMember.findFirst({
      where: { groupId, userId, leftAt: null },
      select: { id: true },
    });
    if (!member) throw notFound("Group membership");

    const validUntil = new Date(now.getTime() + PRESENCE_TTL_MS);
    await tx.groupConnection.upsert({
      where: { groupId_userId_connectionId: { groupId, userId, connectionId } },
      create: { groupId, userId, connectionId, validUntil, activity, updatedAt: now },
      update: { validUntil, activity, updatedAt: now },
    });

    await tx.groupConnection.deleteMany({
      where: { groupId, validUntil: { lt: new Date(now.getTime() - 24 * 60 * 60 * 1_000) } },
    });

    await capUserConnections(tx, groupId, userId, now);

    const group = await tx.studyGroup.findUniqueOrThrow({ where: { id: groupId } });
    let status = group.status;
    let lifecycleVersion = group.lifecycleVersion;
    if (status === "EMPTY_PENDING") {
      const reactivated = await tx.studyGroup.update({
        where: { id: groupId },
        data: { status: "ACTIVE", emptySince: null, deleteAfter: null, lifecycleVersion: { increment: 1 } },
      });
      status = reactivated.status;
      lifecycleVersion = reactivated.lifecycleVersion;
    }
    return { validUntil, status, ownerId: group.ownerId, lifecycleVersion };
  });
}

export async function disconnect(
  userId: string,
  groupId: string,
  connectionId: string,
  now = new Date(),
): Promise<{ ok: true }> {
  await db.$transaction(async (tx) => {
    if (!(await lockGroup(tx, groupId))) return;
    await tx.groupConnection.updateMany({
      where: { groupId, userId, connectionId, validUntil: { gt: now } },
      data: { validUntil: now, updatedAt: now },
    });
    await capUserConnections(tx, groupId, userId, now);
    await stepGroup(tx, groupId, now);
  });
  return { ok: true };
}

export async function sweepGroup(groupId: string, now = new Date()): Promise<SweepResult> {
  return db.$transaction(async (tx) => {
    if (!(await lockGroup(tx, groupId))) return { state: "deleted", transferred: false };
    return stepGroup(tx, groupId, now);
  });
}

export async function sweepDueGroups(limit = 50, now = new Date()): Promise<{
  deleted: number;
  pending: number;
  transferred: number;
  processed: number;
}> {
  if (limit <= 0) return { deleted: 0, pending: 0, transferred: 0, processed: 0 };
  const ownerOfflineCutoff = new Date(now.getTime() - OWNER_OFFLINE_MS);
  const candidates = await db.$queryRaw<Array<{ id: string }>>`
    SELECT group_row.id
    FROM "study_group" AS group_row
    WHERE
      (group_row.status = 'EMPTY_PENDING' AND group_row.delete_after <= ${now})
      OR (
        group_row.status = 'ACTIVE'
        AND NOT EXISTS (
          SELECT 1
          FROM "group_connection" AS connection
          JOIN "group_member" AS member
            ON member.group_id = connection.group_id
            AND member.user_id = connection.user_id
            AND member.left_at IS NULL
          WHERE connection.group_id = group_row.id
            AND connection.valid_until > ${now}
        )
      )
      OR (
        group_row.status = 'ACTIVE'
        AND group_row.owner_since <= ${ownerOfflineCutoff}
        AND GREATEST(
          group_row.owner_since,
          COALESCE((
            SELECT MAX(connection.valid_until)
            FROM "group_connection" AS connection
            WHERE connection.group_id = group_row.id
              AND connection.user_id = group_row.owner_id
          ), group_row.owner_since)
        ) <= ${ownerOfflineCutoff}
        AND NOT EXISTS (
          SELECT 1
          FROM "group_connection" AS connection
          WHERE connection.group_id = group_row.id
            AND connection.user_id = group_row.owner_id
            AND connection.valid_until > ${now}
        )
      )
    ORDER BY group_row.created_at ASC, group_row.id ASC
    LIMIT ${limit}
  `;

  const counts = { deleted: 0, pending: 0, transferred: 0, processed: candidates.length };
  for (const { id } of candidates) {
    const result = await sweepGroup(id, now);
    if (result.state === "deleted") counts.deleted += 1;
    if (result.state === "pending") counts.pending += 1;
    if (result.transferred) counts.transferred += 1;
  }
  return counts;
}

export async function sweepUserGroup(userId: string, now = new Date()): Promise<void> {
  const membership = await db.groupMember.findFirst({
    where: { userId, leftAt: null },
    select: { groupId: true },
  });
  if (membership) await sweepGroup(membership.groupId, now);
}
