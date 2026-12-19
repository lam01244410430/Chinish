import { Prisma, type GroupGoalUnit } from "@prisma/client";
import { db } from "@/server/db";
import { badRequest, notFound } from "@/server/errors";
import { getEffectiveGroupGoal } from "@/server/group-goals";
import { sweepDueGroups, sweepGroup } from "./lifecycle";
import { utcWeekStart } from "./week";

const LOBBY_PAGE_SIZE = 20;

function encodeCursor(createdAt: Date, id: string): string {
  return `${createdAt.toISOString()}|${id}`;
}

function decodeCursor(cursor: string): { createdAt: Date; id: string } {
  const parts = cursor.split("|");
  if (parts.length !== 2 || !parts[0] || !parts[1]) throw badRequest("Invalid cursor");
  const createdAt = new Date(parts[0]);
  if (Number.isNaN(createdAt.getTime())) throw badRequest("Invalid cursor");
  return { createdAt, id: parts[1] };
}

type GroupCardData = {
  id: string;
  name: string;
  capacity: number;
  locked: boolean;
};

type EffectiveGoal = { unit: GroupGoalUnit; target: number } | null;

function toGroupCard(group: GroupCardData, memberCount: number, goal: EffectiveGoal) {
  return {
    id: group.id,
    name: group.name,
    memberCount,
    capacity: group.capacity,
    goal,
    locked: group.locked,
  };
}

async function groupCard(group: GroupCardData, weekStart: Date) {
  const [memberCount, goal] = await Promise.all([
    db.groupMember.count({ where: { groupId: group.id, leftAt: null } }),
    getEffectiveGroupGoal(group.id, weekStart),
  ]);
  return toGroupCard(group, memberCount, goal);
}

async function groupCards(groups: GroupCardData[], weekStart: Date, now = new Date()) {
  if (!groups.length) return [];

  const groupIds = groups.map((group) => group.id);
  const [memberCounts, goals, onlineCounts, creditRows] = await Promise.all([
    db.groupMember.groupBy({
      by: ["groupId"],
      where: { groupId: { in: groupIds }, leftAt: null },
      _count: { _all: true },
    }),
    db.$queryRaw<Array<{ group_id: string; unit: GroupGoalUnit; target: number }>>`
      SELECT DISTINCT ON ("group_id")
        "group_id",
        "unit"::text AS "unit",
        "target"
      FROM "group_goal"
      WHERE "group_id" IN (${Prisma.join(groupIds)})
        AND "week_start" <= ${weekStart}::date
      ORDER BY "group_id", "week_start" DESC
    `,
    db.$queryRaw<Array<{ group_id: string; count: number }>>`
      SELECT connection.group_id, COUNT(DISTINCT connection.user_id)::int AS count
      FROM "group_connection" AS connection
      JOIN "group_member" AS member
        ON member.group_id = connection.group_id
        AND member.user_id = connection.user_id
        AND member.left_at IS NULL
      WHERE connection.group_id IN (${Prisma.join(groupIds)})
        AND connection.valid_until > ${now}
      GROUP BY connection.group_id
    `,
    db.groupCredit.groupBy({
      by: ["groupId", "kind"],
      where: { groupId: { in: groupIds }, weekStart },
      _count: { _all: true },
      _sum: { seconds: true },
    }),
  ]);
  const memberCountByGroup = new Map(memberCounts.map((row) => [row.groupId, row._count._all]));
  const goalByGroup = new Map(
    goals.map((goal) => [goal.group_id, { unit: goal.unit, target: goal.target }]),
  );
  const onlineCountByGroup = new Map(onlineCounts.map((row) => [row.group_id, row.count]));
  const creditByGroupKind = new Map(creditRows.map((row) => [`${row.groupId}:${row.kind}`, row]));

  return groups.map((group) => {
    const goal = goalByGroup.get(group.id) ?? null;
    const credit = goal ? creditByGroupKind.get(`${group.id}:${goal.unit}`) : null;
    const progress = goal?.unit === "MINUTES"
      ? Math.floor((credit?._sum.seconds ?? 0) / 60)
      : credit?._count._all ?? 0;
    const card = toGroupCard(group, memberCountByGroup.get(group.id) ?? 0, goal);
    return { ...card, onlineCount: onlineCountByGroup.get(group.id) ?? 0, progress };
  });
}

function isExpired(group: { status: string; deleteAfter: Date | null }, now: Date): boolean {
  return group.status === "EMPTY_PENDING" && (!group.deleteAfter || group.deleteAfter <= now);
}

export async function getMyGroup(userId: string) {
  const now = new Date();
  const weekStart = utcWeekStart(now);
  const activeMembership = await db.groupMember.findFirst({
    where: { userId, leftAt: null },
    select: { groupId: true },
  });
  if (!activeMembership) return null;
  const lifecycle = await sweepGroup(activeMembership.groupId, now);
  if (lifecycle.state === "deleted") return null;
  const membership = await db.groupMember.findFirst({
    where: { userId, leftAt: null },
    include: { group: true },
  });
  if (!membership || isExpired(membership.group, now)) return null;
  const card = await groupCard(membership.group, weekStart);
  return {
    ...card,
    visibility: membership.group.visibility,
    status: membership.group.status,
    ownerId: membership.group.ownerId,
    role: membership.group.ownerId === userId ? "OWNER" : "MEMBER",
    joinedAt: membership.joinedAt,
    alias: membership.alias,
    allowNudge: membership.allowNudge,
  };
}

export async function getGroup(viewerId: string | null, groupId: string) {
  const now = new Date();
  const weekStart = utcWeekStart(now);
  const lifecycle = await sweepGroup(groupId, now);
  if (lifecycle.state === "deleted") throw notFound("Group");
  const group = await db.studyGroup.findUnique({ where: { id: groupId } });
  if (!group || isExpired(group, now)) throw notFound("Group");

  const membership = viewerId
    ? await db.groupMember.findFirst({ where: { groupId, userId: viewerId, leftAt: null } })
    : null;
  if (!membership) {
    if (group.visibility !== "PUBLIC") throw notFound("Group");
    return groupCard(group, weekStart);
  }

  const [card, members, onlineUsers] = await Promise.all([
    groupCard(group, weekStart),
    db.groupMember.findMany({
      where: { groupId, leftAt: null },
      orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
      select: {
        userId: true,
        alias: true,
        joinedAt: true,
        user: { select: { name: true } },
      },
    }),
    db.$queryRaw<Array<{ user_id: string }>>`
      SELECT DISTINCT connection.user_id
      FROM "group_connection" AS connection
      JOIN "group_member" AS member
        ON member.group_id = connection.group_id
        AND member.user_id = connection.user_id
        AND member.left_at IS NULL
      WHERE connection.group_id = ${groupId}
        AND connection.valid_until > ${now}
    `,
  ]);
  const onlineUserIds = new Set(onlineUsers.map(({ user_id }) => user_id));
  return {
    ...card,
    visibility: group.visibility,
    status: group.status,
    onlineCount: onlineUsers.length,
    members: members.map((member) => ({
      userId: member.userId,
      alias: member.alias,
      name: member.user.name,
      role: group.ownerId === member.userId ? "OWNER" as const : "MEMBER" as const,
      joinedAt: member.joinedAt,
      online: onlineUserIds.has(member.userId),
    })),
  };
}

export async function listLobby(cursor?: string) {
  const now = new Date();
  await sweepDueGroups(20, now);
  const weekStart = utcWeekStart(now);
  const decoded = cursor ? decodeCursor(cursor) : null;
  const groups = await db.studyGroup.findMany({
    where: {
      visibility: "PUBLIC",
      OR: [
        { status: "ACTIVE" },
        { status: "EMPTY_PENDING", deleteAfter: { gt: now } },
      ],
      ...(decoded
        ? {
          AND: [{
            OR: [
              { createdAt: { lt: decoded.createdAt } },
              { createdAt: decoded.createdAt, id: { lt: decoded.id } },
            ],
          }],
        }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: LOBBY_PAGE_SIZE + 1,
    select: { id: true, name: true, capacity: true, locked: true, createdAt: true },
  });
  const page = groups.slice(0, LOBBY_PAGE_SIZE);
  const items = await groupCards(page, weekStart, now);
  const last = page[page.length - 1];
  return {
    items,
    nextCursor: groups.length > LOBBY_PAGE_SIZE && last ? encodeCursor(last.createdAt, last.id) : null,
  };
}
