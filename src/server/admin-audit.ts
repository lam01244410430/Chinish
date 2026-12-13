import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";

export type AdminAuditEvent = {
  actorId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Prisma.InputJsonValue;
  createdAt?: Date;
};

export function logAdminAction(event: AdminAuditEvent, client: Pick<Prisma.TransactionClient, "adminAuditLog"> = db) {
  return client.adminAuditLog.create({ data: event, select: { id: true } });
}

export const auditFilters = z.object({
  actor: z.string().trim().max(160).optional().default(""),
  action: z.string().trim().max(80).optional().default(""),
  from: z.union([z.iso.date(), z.literal("")]).optional().default(""),
  to: z.union([z.iso.date(), z.literal("")]).optional().default(""),
  page: z.coerce.number().int().min(1).max(10_000).optional().default(1),
}).refine(({ from, to }) => !from || !to || from <= to);

export type AuditFilters = z.output<typeof auditFilters>;
const PAGE_SIZE = 25;

function moderationDecision(action: string, metadata: Prisma.JsonValue) {
  if (action !== "community.moderate" || !metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const decision = metadata.decision;
  return decision === "APPROVED" || decision === "REJECTED" || decision === "HIDDEN" || decision === "PENDING" ? decision : null;
}

export function escapeLike(text: string) {
  return text.replace(/[\\%_]/g, "\\$&");
}

export async function listAdminAudit({ actor, action, from, to, page }: AuditFilters) {
  const actorText = escapeLike(actor);
  const end = to ? new Date(to) : undefined;
  if (end) end.setUTCDate(end.getUTCDate() + 1);
  const where: Prisma.AdminAuditLogWhereInput = {
    ...(actor ? { OR: [
      { actorId: actor },
      { actor: { email: { contains: actorText, mode: "insensitive" } } },
      { actor: { name: { contains: actorText, mode: "insensitive" } } },
    ] } : {}),
    ...(action ? { action: { contains: action, mode: "insensitive" } } : {}),
    ...((from || end) ? { createdAt: { gte: from ? new Date(from) : undefined, lt: end } } : {}),
  };
  const rows = await db.adminAuditLog.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
    select: {
      id: true, action: true, targetType: true, targetId: true, createdAt: true, metadata: true,
      actor: { select: { name: true, email: true } },
    },
  });
  return {
    rows: rows.slice(0, PAGE_SIZE).map(({ createdAt, metadata, ...row }) => ({
      ...row,
      createdAt: createdAt.toISOString(),
      moderationDecision: moderationDecision(row.action, metadata),
    })),
    hasNext: rows.length > PAGE_SIZE && page < 10_000,
  };
}
