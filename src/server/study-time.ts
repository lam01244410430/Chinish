import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";
import { lockCreditGroup } from "./group-goals";
import { utcWeekStart } from "./groups/week";

export const STUDY_HEARTBEAT_SECONDS = 30;

export const studyHeartbeatSchema = z.strictObject({
  clientId: z.string().trim().regex(/^[a-zA-Z0-9_-]{8,80}$/),
  seq: z.number().int().min(1).max(1_000_000),
  surface: z.enum(["lesson", "review", "exam"]),
});

function heartbeatSourceKey(clientId: string, seq: number, surface: string) {
  return `heartbeat:${clientId}:${seq}:${surface}`;
}

function heartbeatSeq(sourceKey: string) {
  return Number(sourceKey.split(":")[2] ?? 0);
}

/** Records visible interactive study time in the member's current group credit ledger. */
export async function recordStudyHeartbeat(userId: string, input: z.input<typeof studyHeartbeatSchema>, now = new Date()) {
  const data = studyHeartbeatSchema.parse(input);
  try {
    return await db.$transaction(async (tx) => {
      // Lock in the same order as the rest of the groups domain (group before user)
      // to avoid deadlocking with presence heartbeats, which lock the group and then
      // reference the user row through group_connection inserts.
      const groupId = await lockCreditGroup(tx, userId, now);
      if (!groupId) return { counted: false as const, reason: "no_group" as const };
      await tx.$queryRaw`SELECT id FROM "user" WHERE id = ${userId} FOR UPDATE`;

      const keyPrefix = `heartbeat:${data.clientId}:`;
      const weekStart = utcWeekStart(now);
      const latest = await tx.groupCredit.findFirst({
        where: { groupId, userId, kind: "MINUTES", weekStart, sourceKey: { startsWith: keyPrefix } },
        orderBy: { createdAt: "desc" },
        select: { sourceKey: true, createdAt: true },
      });
      if (latest && data.seq <= heartbeatSeq(latest.sourceKey)) return { counted: false as const, reason: "duplicate" as const };
      const latestAnyClient = await tx.groupCredit.findFirst({
        where: { groupId, userId, kind: "MINUTES", weekStart, sourceKey: { startsWith: "heartbeat:" } },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      });
      if (latestAnyClient && now.getTime() - latestAnyClient.createdAt.getTime() < 20_000) return { counted: false as const, reason: "too_fast" as const };

      await tx.groupCredit.create({
        data: {
          groupId,
          userId,
          weekStart,
          kind: "MINUTES",
          sourceKey: heartbeatSourceKey(data.clientId, data.seq, data.surface),
          seconds: STUDY_HEARTBEAT_SECONDS,
          createdAt: now,
        },
      });
      return { counted: true as const, seconds: STUDY_HEARTBEAT_SECONDS };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { counted: false as const, reason: "duplicate" as const };
    }
    throw error;
  }
}
