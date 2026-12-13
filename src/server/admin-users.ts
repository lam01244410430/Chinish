import { Prisma } from "@prisma/client";
import { z } from "zod";
import { resolveAdminRole } from "./admin-access";
import { escapeLike, logAdminAction } from "./admin-audit";
import { db } from "./db";
import { ApiError, conflict, forbidden, notFound } from "./errors";
import { getProgress } from "./progress";

export const roles = ["USER", "MODERATOR", "ADMIN"] as const;
export const accountStatuses = ["ACTIVE", "SUSPENDED"] as const;
export const userSorts = ["newest", "oldest", "name", "email", "role"] as const;
export const PAGE_SIZE = 25;

export const userFilters = z.object({
  q: z.string().trim().max(160).catch(""),
  role: z.enum(roles).optional().catch(undefined),
  status: z.enum(accountStatuses).optional().catch(undefined),
  sort: z.enum(userSorts).catch("newest"),
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
});

export const accountChange = z.discriminatedUnion("type", [
  z.object({ type: z.literal("role"), role: z.enum(roles) }),
  z.object({ type: z.literal("status"), status: z.enum(accountStatuses) }),
  z.object({ type: z.literal("signout") }),
]);

const accountFields = { id: true, name: true, email: true, role: true, status: true, createdAt: true } as const;

export function effectiveRole(user: Parameters<typeof resolveAdminRole>[0]) {
  return resolveAdminRole(user, process.env.CHINISH_ADMIN_USER_IDS, process.env.CHINISH_MODERATOR_USER_IDS);
}

export async function listAdminUsers(filters: z.infer<typeof userFilters>) {
  const queryText = escapeLike(filters.q);
  const sort: Record<typeof filters.sort, Prisma.UserOrderByWithRelationInput> = {
    newest: { createdAt: "desc" },
    oldest: { createdAt: "asc" },
    name: { name: "asc" },
    email: { email: "asc" },
    role: { role: "desc" },
  };
  const rows = await db.user.findMany({
    where: {
      role: filters.role,
      status: filters.status,
      ...(filters.q ? { OR: [
        { id: filters.q },
        { name: { contains: queryText, mode: "insensitive" as const } },
        { email: { contains: queryText, mode: "insensitive" as const } },
      ] } : {}),
    },
    orderBy: [sort[filters.sort], { id: "asc" }],
    skip: (filters.page - 1) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
    select: accountFields,
  });
  return {
    rows: rows.slice(0, PAGE_SIZE).map((row) => ({ ...row, createdAt: row.createdAt.toISOString(), effectiveRole: effectiveRole(row) })),
    hasNext: rows.length > PAGE_SIZE && filters.page < 100_000,
  };
}

export async function getAdminUser(id: string, page: number) {
  const user = await db.user.findUnique({
    where: { id },
    select: {
      ...accountFields, image: true, locale: true, showOnLeaderboard: true,
      _count: { select: {
        reviewLogs: true, reviewCards: true, examAttempts: true, attempts: true, contributions: true,
      } },
    },
  });
  if (!user) return null;
  const [progress, submittedExams, completedLessons, contributions] = await Promise.all([
    getProgress(id),
    db.examAttempt.count({ where: { userId: id, submittedAt: { not: null } } }),
    db.lessonAttempt.count({ where: { userId: id, completedAt: { not: null } } }),
    db.wordContribution.findMany({
      where: { authorId: id },
      select: { id: true, body: true, status: true, kind: true, createdAt: true, word: { select: { id: true, simplified: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE + 1,
    }),
  ]);
  return { ...user, effectiveRole: effectiveRole(user), progress, submittedExams, completedLessons,
    contributions: contributions.slice(0, PAGE_SIZE), hasNext: contributions.length > PAGE_SIZE && page < 100_000 };
}

export async function changeAdminUser(actorId: string, id: string, change: z.infer<typeof accountChange>) {
  try {
    return await db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({ where: { id: actorId }, select: accountFields });
      if (!actor || effectiveRole(actor) !== "ADMIN") throw forbidden("Administrator access required");
      const target = actorId === id ? actor : await tx.user.findUnique({ where: { id }, select: accountFields });
      if (!target) throw notFound("User");
      const next = {
        ...target,
        role: change.type === "role" ? change.role : target.role,
        status: change.type === "status" ? change.status : target.status,
      };
      if (target.role === next.role && target.status === next.status && change.type !== "signout") return;
      if (effectiveRole(target) === "ADMIN" && effectiveRole(next) !== "ADMIN") {
        const ids = process.env.CHINISH_ADMIN_USER_IDS?.split(",").map((entry) => entry.trim()).filter(Boolean) ?? [];
        const otherAdmins = await tx.user.count({
          where: { id: { not: id }, status: "ACTIVE", OR: [{ role: "ADMIN" }, { id: { in: ids } }] },
        });
        if (!otherAdmins) throw new ApiError(409, "last_admin", "Cannot remove the last active admin");
      }
      if (id === actorId && effectiveRole(next) !== "ADMIN") {
        throw new ApiError(409, "self_lockout", "Cannot remove your own admin access");
      }
      const invalidate = target.status === "SUSPENDED" || next.status === "SUSPENDED" || change.type === "signout";
      await tx.user.update({
        where: { id },
        data: { role: next.role, status: next.status, ...(invalidate ? { sessionVersion: { increment: 1 } } : {}) },
      });
      if (invalidate) await tx.session.deleteMany({ where: { userId: id } });
      await logAdminAction({
        actorId, action: `users.${change.type}`, targetType: "user", targetId: id,
        metadata: change.type === "role" ? { from: target.role, to: next.role }
          : change.type === "status" ? { from: target.status, to: next.status } : undefined,
      }, tx);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      throw conflict("The account changed concurrently");
    }
    throw error;
  }
}
