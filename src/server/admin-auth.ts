import { auth } from "./auth";
import { requirePermissionForUser } from "./admin-access";
import { unauthorized } from "./errors";
import type { AdminPermission } from "@/lib/admin-permissions";

export async function requirePermission(permission: AdminPermission) {
  const id = (await auth())?.user?.id;
  if (!id) throw unauthorized();
  return requirePermissionForUser(id, permission);
}

export const requireAdmin = () => requirePermission("overview");
