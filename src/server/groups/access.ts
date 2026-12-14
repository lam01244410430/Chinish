import { db } from "@/server/db";
import { badRequest, notFound } from "@/server/errors";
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

async function groupCard(group: {
  id: string;
  name: string;
  capacity: number;
  locked: boolean;
}, weekStart: Date) {
  const [memberCount, goal] = await Promise.all([
    db.groupMember.count({ where: { groupId: group.id, leftAt: null } }),
    db.groupGoal.findUnique({
      where: { groupId_weekStart: { groupId: group.id, weekStart } },
      select: { unit: true, target: true },
    }),
  ]);
  return {
    id: group.id,
    name: group.name,
    memberCount,
    capacity: group.capacity,
    goal,
    locked: group.locked,
  };
}

function isExpired(group: { status: string; deleteAfter: Date | null }, now: Date): boolean {
  return group.status === "EMPTY_PENDING" && (!group.deleteAfter || group.deleteAfter <= now);
}

export async function getMyGroup(userId: string) {
  const now = new Date();
  const weekStart = utcWeekStart(now);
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
  const group = await db.studyGroup.findUnique({ where: { id: groupId } });
  if (!group || isExpired(group, now)) throw notFound("Group");

  const membership = viewerId
    ? await db.groupMember.findFirst({ where: { groupId, userId: viewerId, leftAt: null } })
    : null;
  if (!membership) {
    if (group.visibility !== "PUBLIC") throw notFound("Group");
    return groupCard(group, weekStart);
  }

  const [card, members] = await Promise.all([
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
  ]);
  return {
    ...card,
    visibility: group.visibility,
    status: group.status,
    members: members.map((member) => ({
      userId: member.userId,
      alias: member.alias,
      name: member.user.name,
      role: group.ownerId === member.userId ? "OWNER" : "MEMBER",
      joinedAt: member.joinedAt,
    })),
  };
}

export async function listLobby(cursor?: string) {
  const now = new Date();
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
  const items = await Promise.all(page.map((group) => groupCard(group, weekStart)));
  const last = page[page.length - 1];
  return {
    items,
    nextCursor: groups.length > LOBBY_PAGE_SIZE && last ? encodeCursor(last.createdAt, last.id) : null,
  };
}
