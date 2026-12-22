import { Prisma, type GroupGoalUnit, type GroupVisibility } from "@prisma/client";
import { z } from "zod";
import { db } from "@/server/db";
import { ApiError, badRequest, forbidden, notFound } from "@/server/errors";
import { assertJoinAttemptAllowed, inviteCodeDigest, issueInvite, normalizeInviteCode, recordFailedJoinAttempt, registerFailedJoinAttempt } from "./invites";
import { stepGroup, sweepGroup, sweepUserGroup } from "./lifecycle";
import { purgeGroup } from "./purge";
import { utcWeekStart } from "./week";

const goalSchema = z.object({
  unit: z.enum(["MINUTES", "LESSONS", "WORDS"]),
  target: z.number().int().min(1).max(100_000),
}).strict();

export const createGroupInputSchema = z.object({
  name: z.string().trim().min(2).max(60),
  visibility: z.enum(["PRIVATE", "PUBLIC"]),
  goalUnit: z.enum(["MINUTES", "LESSONS", "WORDS"]),
  goalTarget: z.number().int().min(1).max(100_000),
  capacity: z.number().int().min(2).max(100).optional(),
}).strict();

export const updateGroupInputSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  visibility: z.enum(["PRIVATE", "PUBLIC"]).optional(),
  locked: z.boolean().optional(),
  capacity: z.number().int().min(2).max(100).optional(),
  nextGoal: goalSchema.optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

export const leaveGroupInputSchema = z.object({
  expectedMemberCount: z.number().int().min(1).max(100).optional(),
}).strict();

export type CreateGroupInput = z.infer<typeof createGroupInputSchema>;
export type UpdateGroupInput = z.infer<typeof updateGroupInputSchema>;

type Tx = Prisma.TransactionClient;
type MemberRow = Prisma.GroupMemberGetPayload<Record<string, never>>;

function uniqueViolation(error: unknown): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

function alreadyInRoom(currentGroupId: string): ApiError {
  return new ApiError(409, "already_in_room", "You are already in a group", { currentGroupId });
}

function invalidCode(): ApiError {
  return new ApiError(404, "invalid_code", "Invalid code");
}

function roomFull(): ApiError {
  return new ApiError(409, "room_full", "This group is full");
}

function groupConflict(code: string, message: string): ApiError {
  return new ApiError(409, code, message);
}

async function lockGroup(tx: Tx, groupId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "study_group" WHERE id = ${groupId} FOR UPDATE
  `;
  return rows.length > 0;
}

async function requireGroup(tx: Tx, groupId: string) {
  const group = await tx.studyGroup.findUnique({ where: { id: groupId } });
  if (!group) throw notFound("Group");
  return group;
}

async function requireOwner(tx: Tx, groupId: string, actorId: string) {
  const lifecycle = await stepGroup(tx, groupId, new Date());
  if (lifecycle.state === "deleted") return { error: notFound("Group") } as const;

  const group = await requireGroup(tx, groupId);
  const membership = await tx.groupMember.findFirst({
    where: { groupId, userId: actorId, leftAt: null },
    select: { id: true },
  });
  if (!membership) return { error: notFound("Group") } as const;
  if (group.ownerId !== actorId) return { error: forbidden("Only the group owner can do that") } as const;
  return { group } as const;
}

async function withOwner<T>(
  actorId: string,
  groupId: string,
  operation: (tx: Tx, group: Awaited<ReturnType<typeof requireGroup>>) => Promise<T>,
): Promise<T> {
  const result = await db.$transaction(async (tx) => {
    if (!(await lockGroup(tx, groupId))) throw notFound("Group");
    const access = await requireOwner(tx, groupId, actorId);
    if ("error" in access) return { error: access.error } as const;
    return { value: await operation(tx, access.group) } as const;
  });
  if ("error" in result) throw result.error;
  return result.value;
}

async function currentMembership(userId: string) {
  return db.groupMember.findFirst({
    where: { userId, leftAt: null },
    select: { groupId: true },
  });
}

async function recoverMembershipConflict<T>(
  userId: string,
  expectedGroupId: string | null,
  error: unknown,
  sameGroupResult?: (membership: MemberRow) => T,
): Promise<T> {
  if (!uniqueViolation(error)) throw error;
  const current = await db.groupMember.findFirst({ where: { userId, leftAt: null } });
  if (!current) throw error;
  if (expectedGroupId === current.groupId && sameGroupResult) return sameGroupResult(current);
  throw alreadyInRoom(current.groupId);
}

function memberResult(member: MemberRow) {
  return {
    id: member.id,
    groupId: member.groupId,
    userId: member.userId,
    alias: member.alias,
    allowNudge: member.allowNudge,
    joinedAt: member.joinedAt,
  };
}

function groupResult(group: {
  id: string;
  name: string;
  visibility: GroupVisibility;
  capacity: number;
  locked: boolean;
  ownerId: string;
  status: string;
  createdAt: Date;
}) {
  return {
    id: group.id,
    name: group.name,
    visibility: group.visibility,
    capacity: group.capacity,
    locked: group.locked,
    ownerId: group.ownerId,
    status: group.status,
    createdAt: group.createdAt,
  };
}

async function writeEvent(
  tx: Tx,
  groupId: string,
  actorId: string | null,
  type: string,
  data: Record<string, string | number | boolean>,
) {
  await tx.groupEvent.create({ data: { groupId, actorId, type, data } });
}

export async function createGroup(userId: string, rawInput: CreateGroupInput): Promise<{ group: ReturnType<typeof groupResult>; inviteCode: string }> {
  await sweepUserGroup(userId);
  const input = createGroupInputSchema.parse(rawInput);
  const existing = await currentMembership(userId);
  if (existing) throw alreadyInRoom(existing.groupId);

  try {
    return await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "user" WHERE id = ${userId} FOR UPDATE`;
      const current = await tx.groupMember.findFirst({ where: { userId, leftAt: null }, select: { groupId: true } });
      if (current) throw alreadyInRoom(current.groupId);

      const group = await tx.studyGroup.create({
        data: {
          name: input.name,
          visibility: input.visibility,
          capacity: input.capacity ?? 8,
          ownerId: userId,
        },
      });
      await lockGroup(tx, group.id);
      await tx.groupMember.create({ data: { groupId: group.id, userId } });
      const weekStart = utcWeekStart(new Date());
      await tx.groupGoal.create({
        data: { groupId: group.id, weekStart, unit: input.goalUnit, target: input.goalTarget },
      });
      const inviteCode = await issueInvite(tx, group.id, userId);
      await writeEvent(tx, group.id, userId, "group_created", { ownerId: userId });
      return { group: groupResult(group), inviteCode };
    });
  } catch (error) {
    return recoverMembershipConflict(userId, null, error);
  }
}

async function joinLockedGroup(tx: Tx, groupId: string, userId: string, now: Date): Promise<MemberRow> {
  await tx.$queryRaw`SELECT id FROM "user" WHERE id = ${userId} FOR UPDATE`;
  const group = await requireGroup(tx, groupId);
  if (group.status === "EMPTY_PENDING") {
    await tx.studyGroup.update({
      where: { id: groupId },
      data: { status: "ACTIVE", emptySince: null, deleteAfter: null, lifecycleVersion: { increment: 1 } },
    });
  }

  const sameGroup = await tx.groupMember.findFirst({ where: { groupId, userId, leftAt: null } });
  if (sameGroup) return sameGroup;

  const current = await tx.groupMember.findFirst({ where: { userId, leftAt: null }, select: { groupId: true } });
  if (current) throw alreadyInRoom(current.groupId);

  const blocked = await tx.groupBlock.findUnique({ where: { groupId_userId: { groupId, userId } } });
  if (blocked) throw new ApiError(403, "blocked", "You are blocked from this group");

  if (group.locked) throw new ApiError(403, "locked", "This group is not accepting members");
  const activeCount = await tx.groupMember.count({ where: { groupId, leftAt: null } });
  if (activeCount >= group.capacity) throw roomFull();

  const member = await tx.groupMember.create({ data: { groupId, userId, joinedAt: now } });
  await writeEvent(tx, groupId, userId, "member_joined", { userId });
  return member;
}

export async function joinByCode(userId: string, rawCode: string, ipDigest: string | null): Promise<ReturnType<typeof memberResult>> {
  await sweepUserGroup(userId);
  await assertJoinAttemptAllowed(userId, ipDigest);
  const normalized = normalizeInviteCode(rawCode);
  if (!normalized) {
    await registerFailedJoinAttempt(userId, ipDigest);
    throw invalidCode();
  }
  const codeDigest = inviteCodeDigest(normalized);
  const invite = await db.groupInvite.findFirst({
    where: { codeDigest, revokedAt: null },
    select: { groupId: true },
  });
  if (!invite) {
    await registerFailedJoinAttempt(userId, ipDigest);
    throw invalidCode();
  }
  await sweepGroup(invite.groupId);

  try {
    const result = await db.$transaction(async (tx) => {
      if (!(await lockGroup(tx, invite.groupId))) {
        const recorded = await recordFailedJoinAttempt(tx, userId, ipDigest);
        return { invalid: true as const, recorded };
      }
      const now = new Date();
      const group = await requireGroup(tx, invite.groupId);
      const currentInvite = await tx.groupInvite.findFirst({
        where: { groupId: invite.groupId, codeDigest, revokedAt: null },
        select: { id: true },
      });
      if (!currentInvite || (group.status === "EMPTY_PENDING" && (!group.deleteAfter || group.deleteAfter <= now))) {
        const recorded = await recordFailedJoinAttempt(tx, userId, ipDigest, now);
        return { invalid: true as const, recorded };
      }
      const member = await joinLockedGroup(tx, invite.groupId, userId, now);
      return { invalid: false as const, member };
    });
    if (result.invalid) {
      if (!result.recorded) throw new ApiError(429, "too_many_requests", "Too many failed group join attempts");
      throw invalidCode();
    }
    return memberResult(result.member);
  } catch (error) {
    return recoverMembershipConflict(userId, invite.groupId, error, memberResult);
  }
}

export async function joinPublic(userId: string, groupId: string): Promise<ReturnType<typeof memberResult>> {
  await sweepUserGroup(userId);
  await sweepGroup(groupId);
  try {
    const member = await db.$transaction(async (tx) => {
      if (!(await lockGroup(tx, groupId))) throw notFound("Group");
      const group = await requireGroup(tx, groupId);
      const now = new Date();
      if (group.status === "EMPTY_PENDING" && (!group.deleteAfter || group.deleteAfter <= now)) throw notFound("Group");

      const sameGroup = await tx.groupMember.findFirst({ where: { groupId, userId, leftAt: null } });
      if (!sameGroup && group.visibility !== "PUBLIC") throw notFound("Group");
      if (group.status === "EMPTY_PENDING") {
        await tx.studyGroup.update({
          where: { id: groupId },
          data: { status: "ACTIVE", emptySince: null, deleteAfter: null, lifecycleVersion: { increment: 1 } },
        });
      }
      if (sameGroup) return sameGroup;
      return joinLockedGroup(tx, groupId, userId, now);
    });
    return memberResult(member);
  } catch (error) {
    return recoverMembershipConflict(userId, groupId, error, memberResult);
  }
}

export async function leaveGroup(
  userId: string,
  groupId: string,
  options: { expectedMemberCount?: number } = {},
): Promise<{ left: true; deleted: boolean }> {
  const result = await db.$transaction(async (tx) => {
    if (!(await lockGroup(tx, groupId))) throw notFound("Group");
    const group = await requireGroup(tx, groupId);
    const member = await tx.groupMember.findFirst({ where: { groupId, userId, leftAt: null } });
    if (!member) throw notFound("Group membership");
    if (options.expectedMemberCount !== undefined) {
      const activeMemberCount = await tx.groupMember.count({ where: { groupId, leftAt: null } });
      if (activeMemberCount !== options.expectedMemberCount) {
        throw groupConflict("group_changed", "Group membership changed");
      }
    }
    const now = new Date();
    await tx.groupMember.update({ where: { id: member.id }, data: { leftAt: now, leftReason: "LEFT" } });
    await tx.groupConnection.updateMany({
      where: { groupId, userId, validUntil: { gt: now } },
      data: { validUntil: now, updatedAt: now },
    });

    if (group.ownerId !== userId) {
      await writeEvent(tx, groupId, userId, "member_left", { userId });
      return { left: true as const, deleted: false };
    }

    const successors = await tx.$queryRaw<Array<{ user_id: string }>>`
      SELECT member.user_id
      FROM "group_member" AS member
      JOIN "user" AS account ON account.id = member.user_id
      WHERE member.group_id = ${groupId}
        AND member.left_at IS NULL
        AND member.user_id <> ${userId}
      ORDER BY (account.status = 'ACTIVE') DESC, EXISTS (
        SELECT 1 FROM "group_connection" AS connection
        WHERE connection.group_id = member.group_id
          AND connection.user_id = member.user_id
          AND connection.valid_until > ${now}
      ) DESC, member.joined_at ASC, member.id ASC
      LIMIT 1
    `;
    const successor = successors[0];
    if (!successor) {
      await purgeGroup(tx, groupId);
      return { left: true as const, deleted: true };
    }

    await tx.studyGroup.update({
      where: { id: groupId },
      data: { ownerId: successor.user_id, ownerSince: now },
    });
    await writeEvent(tx, groupId, userId, "owner_transferred", {
      fromUserId: userId,
      toUserId: successor.user_id,
      reason: "owner_left",
    });
    await writeEvent(tx, groupId, userId, "member_left", { userId });
    return { left: true as const, deleted: false };
  });
  const lifecycle = await sweepGroup(groupId);
  return { ...result, deleted: result.deleted || lifecycle.state === "deleted" };
}

export async function transferOwner(actorId: string, groupId: string, targetUserId: string): Promise<{ ownerId: string }> {
  return withOwner(actorId, groupId, async (tx, group) => {
    const target = await tx.groupMember.findFirst({
      where: { groupId, userId: targetUserId, leftAt: null },
      include: { user: { select: { status: true } } },
    });
    if (!target) throw notFound("Group member");
    if (target.user.status === "SUSPENDED") {
      throw groupConflict("target_unavailable", "Target member is unavailable");
    }
    if (group.ownerId !== targetUserId) {
      await tx.studyGroup.update({
        where: { id: groupId },
        data: { ownerId: targetUserId, ownerSince: new Date() },
      });
      await writeEvent(tx, groupId, actorId, "owner_transferred", { fromUserId: actorId, toUserId: targetUserId });
    }
    return { ownerId: targetUserId };
  });
}

export async function removeMember(
  actorId: string,
  groupId: string,
  targetUserId: string,
  options: { block?: boolean },
): Promise<{ removed: true; blocked: boolean }> {
  const result = await withOwner(actorId, groupId, async (tx) => {
    if (actorId === targetUserId) throw badRequest("The owner cannot remove themself");
    const member = await tx.groupMember.findFirst({ where: { groupId, userId: targetUserId, leftAt: null } });
    if (!member) throw notFound("Group member");

    const now = new Date();
    await tx.groupMember.update({ where: { id: member.id }, data: { leftAt: now, leftReason: "REMOVED" } });
    await tx.groupConnection.updateMany({
      where: { groupId, userId: targetUserId, validUntil: { gt: now } },
      data: { validUntil: now, updatedAt: now },
    });
    if (options.block) {
      await tx.groupBlock.upsert({
        where: { groupId_userId: { groupId, userId: targetUserId } },
        create: { groupId, userId: targetUserId, createdBy: actorId, createdAt: now },
        update: { createdBy: actorId, createdAt: now },
      });
    }
    await writeEvent(tx, groupId, actorId, options.block ? "member_removed_and_blocked" : "member_removed", {
      userId: targetUserId,
    });
    return { removed: true as const, blocked: options.block ?? false };
  });
  await sweepGroup(groupId);
  return result;
}

export async function unblock(actorId: string, groupId: string, userId: string): Promise<{ unblocked: true }> {
  return withOwner(actorId, groupId, async (tx) => {
    await tx.groupBlock.deleteMany({ where: { groupId, userId } });
    await writeEvent(tx, groupId, actorId, "member_unblocked", { userId });
    return { unblocked: true };
  });
}

export async function updateGroup(
  actorId: string,
  groupId: string,
  rawInput: UpdateGroupInput,
): Promise<{ group: ReturnType<typeof groupResult> }> {
  const input = updateGroupInputSchema.parse(rawInput);
  return withOwner(actorId, groupId, async (tx, group) => {
    if (input.capacity !== undefined) {
      const activeCount = await tx.groupMember.count({ where: { groupId, leftAt: null } });
      if (input.capacity < activeCount) throw groupConflict("capacity_below_members", "Capacity cannot be below the active member count");
    }

    const updated = await tx.studyGroup.update({
      where: { id: groupId },
      data: {
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(input.visibility === undefined ? {} : { visibility: input.visibility }),
        ...(input.locked === undefined ? {} : { locked: input.locked }),
        ...(input.capacity === undefined ? {} : { capacity: input.capacity }),
      },
    });
    if (input.nextGoal) {
      const nextWeek = utcWeekStart(new Date());
      nextWeek.setUTCDate(nextWeek.getUTCDate() + 7);
      await tx.groupGoal.upsert({
        where: { groupId_weekStart: { groupId, weekStart: nextWeek } },
        create: { groupId, weekStart: nextWeek, unit: input.nextGoal.unit as GroupGoalUnit, target: input.nextGoal.target },
        update: { unit: input.nextGoal.unit as GroupGoalUnit, target: input.nextGoal.target },
      });
    }
    await writeEvent(tx, groupId, actorId, "group_updated", {
      changed: Object.keys(input).sort().join(","),
    });
    return { group: groupResult(updated) };
  });
}

export async function rotateInvite(actorId: string, groupId: string): Promise<{ inviteCode: string }> {
  return withOwner(actorId, groupId, async (tx) => {
    const inviteCode = await issueInvite(tx, groupId, actorId);
    await writeEvent(tx, groupId, actorId, "invite_rotated", {});
    return { inviteCode };
  });
}

export async function revokeInvites(actorId: string, groupId: string): Promise<{ revoked: true }> {
  return withOwner(actorId, groupId, async (tx) => {
    await tx.groupInvite.updateMany({ where: { groupId, revokedAt: null }, data: { revokedAt: new Date() } });
    await writeEvent(tx, groupId, actorId, "invites_revoked", {});
    return { revoked: true };
  });
}

export async function deleteGroup(actorId: string, groupId: string): Promise<{ deleted: true }> {
  return withOwner(actorId, groupId, async (tx) => {
    await purgeGroup(tx, groupId);
    return { deleted: true };
  });
}
