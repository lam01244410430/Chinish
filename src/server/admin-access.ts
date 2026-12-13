import { hasPermission, type AdminPermission, type AdminRole } from "@/lib/admin-permissions";
import { db } from "./db";
import { forbidden, unauthorized } from "./errors";

export function listedUser(id: string, ids?: string): boolean {
  return !!ids?.split(",").some((entry) => entry.trim() === id);
}

export function resolveAdminRole(
  user: { id: string; role: AdminRole; status: "ACTIVE" | "SUSPENDED" },
  adminIds?: string,
  moderatorIds?: string,
): AdminRole {
  if (user.status !== "ACTIVE") return "USER";
  if (user.role === "ADMIN" || listedUser(user.id, adminIds)) return "ADMIN";
  if (user.role === "MODERATOR" || listedUser(user.id, moderatorIds)) return "MODERATOR";
  return "USER";
}

export async function requirePermissionForUser(id: string, permission: AdminPermission) {
  const user = await db.user.findUnique({ where: { id }, select: { id: true, role: true, status: true, name: true, email: true } });
  if (!user) throw unauthorized();
  const role = resolveAdminRole(user, process.env.CHINISH_ADMIN_USER_IDS, process.env.CHINISH_MODERATOR_USER_IDS);
  if (!hasPermission(role, permission)) throw forbidden("Permission denied");
  return { id: user.id, name: user.name, email: user.email, role };
}
