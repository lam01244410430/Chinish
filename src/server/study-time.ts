import { Prisma, StudySurface } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";

export const STUDY_HEARTBEAT_SECONDS = 30;

export const studyHeartbeatSchema = z.strictObject({
  clientId: z.string().trim().regex(/^[a-zA-Z0-9_-]{8,80}$/),
  seq: z.number().int().min(1).max(1_000_000),
  surface: z.enum(["lesson", "review", "exam"]).transform((value) => value.toUpperCase() as StudySurface),
});

export async function recordStudyHeartbeat(userId: string, input: z.input<typeof studyHeartbeatSchema>, now = new Date()) {
  const data = studyHeartbeatSchema.parse(input);
  const latest = await db.studyTimeSegment.findFirst({
    where: { userId, clientId: data.clientId },
    orderBy: { occurredAt: "desc" },
    select: { seq: true, occurredAt: true },
  });
  if (latest && data.seq <= latest.seq) return { counted: false, reason: "duplicate" as const };
  if (latest && now.getTime() - latest.occurredAt.getTime() < 20_000) return { counted: false, reason: "too_fast" as const };
  try {
    await db.studyTimeSegment.create({
      data: {
        userId,
        clientId: data.clientId,
        seq: data.seq,
        surface: data.surface,
        seconds: STUDY_HEARTBEAT_SECONDS,
        occurredAt: now,
      },
    });
    return { counted: true as const, seconds: STUDY_HEARTBEAT_SECONDS };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { counted: false as const, reason: "duplicate" as const };
    }
    throw error;
  }
}
