import { randomInt } from "node:crypto";
import type { Prisma, StudyGroupRole } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";
import { displayUserName } from "./display-name";
import { ApiError, badRequest, conflict, forbidden, notFound } from "./errors";
import { countDistinctActiveUsersInGroups, minutesOf, queryGroupStudyAggregates, queryMemberStudyAggregates, studyPresence, utcWeekStart } from "./group-progress";

export const STUDY_GROUP_MAX_MEMBERS = 8;
export const STUDY_GROUP_MAX_MEMBERSHIPS = 3;
export const STUDY_GROUP_MAX_CREATES_PER_DAY = 5;
const INVITE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export const createStudyGroupSchema = z.strictObject({
  name: z.string().trim().min(3).max(60).transform((value) => value.replace(/\s+/g, " ")),
  weeklyGoalMinutes: z.number().int().min(60).max(10_000),
  isPublic: z.boolean().default(true),
});

export const inviteCodeSchema = z.string().trim().min(6).max(12);

type Tx = Prisma.TransactionClient;

function randomInviteCode() {
  return Array.from({ length: 6 }, () => INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)]).join("");
}

export function normalizeInviteCode(raw: string) {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

async function uniqueInviteCode(tx: Tx) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const code = randomInviteCode();
    if (!(await tx.studyGroup.findUnique({ where: { inviteCode: code }, select: { id: true } }))) return code;
  }
  throw conflict("Could not allocate an invite code");
}

async function membershipCount(tx: Tx, userId: string) {
  return tx.studyGroupMember.count({ where: { userId } });
}

async function assertCanJoinGroup(tx: Tx, userId: string, groupId: string) {
  const existing = await tx.studyGroupMember.findUnique({ where: { groupId_userId: { groupId, userId } } });
  if (existing) return existing;
  if ((await membershipCount(tx, userId)) >= STUDY_GROUP_MAX_MEMBERSHIPS) throw new ApiError(409, "group_limit", "Study group limit reached");
  const count = await tx.studyGroupMember.count({ where: { groupId } });
  if (count >= STUDY_GROUP_MAX_MEMBERS) throw new ApiError(409, "group_full", "Study group is full");
  return null;
}

export async function createStudyGroup(userId: string, input: z.input<typeof createStudyGroupSchema>, now = new Date()) {
  const data = createStudyGroupSchema.parse(input);
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`LOCK TABLE study_group_member, study_group IN SHARE ROW EXCLUSIVE MODE`;
    if ((await membershipCount(tx, userId)) >= STUDY_GROUP_MAX_MEMBERSHIPS) throw new ApiError(409, "group_limit", "Study group limit reached");
    const createdToday = await tx.studyGroup.count({
      where: { createdAt: { gte: dayStart }, members: { some: { userId, role: "OWNER" } } },
    });
    if (createdToday >= STUDY_GROUP_MAX_CREATES_PER_DAY) throw new ApiError(429, "group_create_limit", "Study group creation limit reached");
    const group = await tx.studyGroup.create({
      data: {
        name: data.name,
        inviteCode: await uniqueInviteCode(tx),
        weeklyGoalMinutes: data.weeklyGoalMinutes,
        isPublic: data.isPublic,
        members: { create: { userId, role: "OWNER" } },
      },
      select: { id: true, inviteCode: true },
    });
    return { groupId: group.id, inviteCode: group.inviteCode };
  });
}

async function joinGroup(userId: string, where: Prisma.StudyGroupWhereUniqueInput, requirePublic: boolean) {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`LOCK TABLE study_group_member IN SHARE ROW EXCLUSIVE MODE`;
    const group = await tx.studyGroup.findUnique({ where, select: { id: true, isPublic: true } });
    if (!group || (requirePublic && !group.isPublic)) throw notFound("Study group");
    const existing = await assertCanJoinGroup(tx, userId, group.id);
    if (!existing) await tx.studyGroupMember.create({ data: { groupId: group.id, userId, role: "MEMBER" } });
    return { groupId: group.id };
  });
}

export async function joinStudyGroupByCode(userId: string, rawCode: string) {
  const code = normalizeInviteCode(inviteCodeSchema.parse(rawCode));
  if (!/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(code)) throw badRequest("invalid_invite_code");
  return joinGroup(userId, { inviteCode: code }, false);
}

export async function joinPublicStudyGroup(userId: string, groupId: string) {
  if (!groupId.trim()) throw badRequest("invalid_group");
  return joinGroup(userId, { id: groupId }, true);
}

export type StudyGroupCardData = {
  id: string;
  name: string;
  isPublic: boolean;
  weeklyGoalMinutes: number;
  weeklyMinutes: number;
  memberCount: number;
  maxMembers: number;
  activeUsers: number;
  role: StudyGroupRole | null;
};

function groupCard(group: { id: string; name: string; isPublic: boolean; weeklyGoalMinutes: number; _count: { members: number } }, aggregate: { weeklySeconds: number; activeUsers: number } | undefined, role: StudyGroupRole | null): StudyGroupCardData {
  return {
    id: group.id,
    name: group.name,
    isPublic: group.isPublic,
    weeklyGoalMinutes: group.weeklyGoalMinutes,
    weeklyMinutes: minutesOf(aggregate?.weeklySeconds ?? 0),
    memberCount: group._count.members,
    maxMembers: STUDY_GROUP_MAX_MEMBERS,
    activeUsers: aggregate?.activeUsers ?? 0,
    role,
  };
}

export async function listStudyGroups(userId: string, now = new Date()) {
  const memberships = await db.studyGroupMember.findMany({
    where: { userId },
    orderBy: { joinedAt: "desc" },
    include: { group: { include: { _count: { select: { members: true } } } } },
  });
  const mineIds = memberships.map((membership) => membership.groupId);
  const publicGroups = await db.studyGroup.findMany({
    where: { isPublic: true, id: { notIn: mineIds } },
    orderBy: { createdAt: "desc" },
    take: 18,
    include: { _count: { select: { members: true } } },
  });
  const ids = [...mineIds, ...publicGroups.map((group) => group.id)];
  const [aggregates, activeLearners] = await Promise.all([
    queryGroupStudyAggregates(ids, now),
    countDistinctActiveUsersInGroups(ids, now),
  ]);
  const myGroups = memberships.map((membership) => groupCard(membership.group, aggregates.get(membership.groupId), membership.role));
  const discover = publicGroups.map((group) => groupCard(group, aggregates.get(group.id), null));
  const cards = [...myGroups, ...discover];
  return {
    cards,
    activeGroups: cards.filter((card) => card.activeUsers > 0).length,
    activeLearners,
    weekStart: utcWeekStart(now),
  };
}

export async function getStudyGroupDetail(userId: string, groupId: string, now = new Date()) {
  const group = await db.studyGroup.findUnique({
    where: { id: groupId },
    include: {
      members: {
        orderBy: { joinedAt: "asc" },
        include: { user: { select: { id: true, name: true, email: true, image: true } } },
      },
      _count: { select: { members: true } },
    },
  });
  if (!group) throw notFound("Study group");
  const ownMembership = group.members.find((member) => member.userId === userId) ?? null;
  if (!ownMembership && !group.isPublic) throw forbidden("Join this private group with its invite code");
  const aggregates = await queryMemberStudyAggregates(groupId, now);
  const members = group.members.map((member) => {
    const aggregate = aggregates.get(member.userId);
    return {
      userId: member.userId,
      name: displayUserName(member.user.name, member.user.email),
      image: member.user.image,
      role: member.role,
      joinedAt: member.joinedAt,
      weeklyMinutes: minutesOf(aggregate?.weeklySeconds ?? 0),
      sessions: aggregate?.sessions ?? 0,
      presence: ownMembership ? studyPresence(aggregate?.lastActiveAt ?? null, now) : null,
    };
  }).sort((a, b) => b.weeklyMinutes - a.weeklyMinutes || a.joinedAt.getTime() - b.joinedAt.getTime());
  const weeklySeconds = members.reduce((total, member) => total + (aggregates.get(member.userId)?.weeklySeconds ?? 0), 0);
  return {
    id: group.id,
    name: group.name,
    inviteCode: group.inviteCode,
    isPublic: group.isPublic,
    weeklyGoalMinutes: group.weeklyGoalMinutes,
    weeklyMinutes: minutesOf(weeklySeconds),
    weeklySeconds,
    memberCount: group._count.members,
    maxMembers: STUDY_GROUP_MAX_MEMBERS,
    members,
    ownRole: ownMembership?.role ?? null,
    isMember: Boolean(ownMembership),
    weekStart: utcWeekStart(now),
  };
}

export async function leaveStudyGroup(userId: string, groupId: string) {
  return db.$transaction(async (tx) => {
    const membership = await tx.studyGroupMember.findUnique({
      where: { groupId_userId: { groupId, userId } },
      include: { group: { include: { _count: { select: { members: true } } } } },
    });
    if (!membership) throw notFound("Study group membership");
    if (membership.role === "OWNER" && membership.group._count.members > 1) throw new ApiError(409, "owner_must_transfer", "Transfer ownership before leaving");
    await tx.studyGroupMember.delete({ where: { groupId_userId: { groupId, userId } } });
    if (membership.group._count.members === 1) await tx.studyGroup.delete({ where: { id: groupId } });
    return { left: true };
  });
}

export async function deleteStudyGroup(userId: string, groupId: string) {
  const owner = await db.studyGroupMember.findUnique({ where: { groupId_userId: { groupId, userId } }, select: { role: true } });
  if (!owner) throw notFound("Study group");
  if (owner.role !== "OWNER") throw forbidden("Only the group owner can delete the group");
  await db.studyGroup.delete({ where: { id: groupId } });
  return { deleted: true };
}

export async function transferStudyGroupOwnership(userId: string, groupId: string, newOwnerUserId: string) {
  if (userId === newOwnerUserId) throw badRequest("already_owner");
  return db.$transaction(async (tx) => {
    const [owner, target] = await Promise.all([
      tx.studyGroupMember.findUnique({ where: { groupId_userId: { groupId, userId } } }),
      tx.studyGroupMember.findUnique({ where: { groupId_userId: { groupId, userId: newOwnerUserId } } }),
    ]);
    if (!owner || !target) throw notFound("Study group member");
    if (owner.role !== "OWNER") throw forbidden("Only the group owner can transfer ownership");
    await tx.studyGroupMember.update({ where: { groupId_userId: { groupId, userId } }, data: { role: "MEMBER" } });
    await tx.studyGroupMember.update({ where: { groupId_userId: { groupId, userId: newOwnerUserId } }, data: { role: "OWNER" } });
    return { transferred: true };
  });
}
