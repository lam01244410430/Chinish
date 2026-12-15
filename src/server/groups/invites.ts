import { createHmac, randomInt, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { tooManyRequests } from "@/server/errors";

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const INVITE_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;
const ATTEMPT_WINDOW_MS = 10 * 60 * 1000;
const USER_ATTEMPT_LIMIT = 10;
const IP_ATTEMPT_LIMIT = 30;

function authSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is required for group invites");
  return secret;
}

export function generateInviteCode(): string {
  return Array.from({ length: 6 }, () => INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)]).join("");
}

export function normalizeInviteCode(value: string): string | null {
  const normalized = value.trim().toUpperCase();
  return INVITE_CODE_PATTERN.test(normalized) ? normalized : null;
}

export function inviteCodeDigest(code: string): string {
  return createHmac("sha256", authSecret()).update(code).digest("hex");
}

export function digestClientIp(forwardedFor: string | null): string | null {
  const ip = forwardedFor?.split(",", 1)[0]?.trim();
  return ip ? createHmac("sha256", authSecret()).update(`ip:${ip}`).digest("hex") : null;
}

export async function issueInvite(
  tx: Prisma.TransactionClient,
  groupId: string,
  actorId: string,
): Promise<string> {
  const now = new Date();
  await tx.groupInvite.updateMany({
    where: { groupId, revokedAt: null },
    data: { revokedAt: now },
  });

  for (let attempt = 0; attempt < 32; attempt += 1) {
    const code = generateInviteCode();
    const codeDigest = inviteCodeDigest(code);
    const previous = await tx.groupInvite.findFirst({ where: { codeDigest } });
    if (previous) continue;

    const inserted = await tx.$queryRaw<Array<{ id: string }>>`
      INSERT INTO "group_invite" ("id", "group_id", "code_digest", "created_by")
      VALUES (${randomUUID()}, ${groupId}, ${codeDigest}, ${actorId})
      ON CONFLICT ("code_digest") WHERE "revoked_at" IS NULL DO NOTHING
      RETURNING "id"
    `;
    if (inserted.length > 0) return code;
  }

  throw new Error("Unable to generate a unique group invite code");
}

export async function recordFailedJoinAttempt(
  tx: Prisma.TransactionClient,
  userId: string,
  ipDigest: string | null,
  now = new Date(),
): Promise<boolean> {
  await lockJoinAttemptKeys(tx, userId, ipDigest);
  const { userAttempts, ipAttempts } = await countRecentJoinAttempts(tx, userId, ipDigest, now);

  if (userAttempts >= USER_ATTEMPT_LIMIT || ipAttempts >= IP_ATTEMPT_LIMIT) return false;
  await tx.groupJoinAttempt.create({ data: { userId, ipDigest, createdAt: now } });
  return true;
}

async function lockJoinAttemptKeys(tx: Prisma.TransactionClient, userId: string, ipDigest: string | null): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "user" WHERE id = ${userId} FOR UPDATE`;
  if (ipDigest) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${ipDigest}, 0))`;
  }
}

async function countRecentJoinAttempts(
  tx: Prisma.TransactionClient,
  userId: string,
  ipDigest: string | null,
  now: Date,
): Promise<{ userAttempts: number; ipAttempts: number }> {
  const since = new Date(now.getTime() - ATTEMPT_WINDOW_MS);
  await tx.groupJoinAttempt.deleteMany({
    where: { createdAt: { lt: since }, OR: [{ userId }, ...(ipDigest ? [{ ipDigest }] : [])] },
  });
  const userAttempts = await tx.groupJoinAttempt.count({
    where: { userId, createdAt: { gte: since } },
  });
  const ipAttempts = ipDigest
    ? await tx.groupJoinAttempt.count({ where: { ipDigest, createdAt: { gte: since } } })
    : 0;

  return { userAttempts, ipAttempts };
}

export async function assertJoinAttemptAllowed(userId: string, ipDigest: string | null, now = new Date()): Promise<void> {
  const allowed = await db.$transaction(async (tx) => {
    await lockJoinAttemptKeys(tx, userId, ipDigest);
    const { userAttempts, ipAttempts } = await countRecentJoinAttempts(tx, userId, ipDigest, now);
    return userAttempts < USER_ATTEMPT_LIMIT && ipAttempts < IP_ATTEMPT_LIMIT;
  });
  if (!allowed) throw tooManyRequests("Too many failed group join attempts");
}

export async function registerFailedJoinAttempt(userId: string, ipDigest: string | null): Promise<void> {
  const recorded = await db.$transaction((tx) => recordFailedJoinAttempt(tx, userId, ipDigest));
  if (!recorded) throw tooManyRequests("Too many failed group join attempts");
}
