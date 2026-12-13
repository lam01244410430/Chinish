import { redirect } from "next/navigation";
import { requirePermission } from "@/server/admin-auth";
import { ApiError } from "@/server/errors";
import type { AdminPermission } from "./admin-permissions";

export async function requireAdminPage(permission: AdminPermission, path: string) {
  try {
    return await requirePermission(permission);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.status === 401) redirect(`/login?next=${encodeURIComponent(path)}`);
    if (error.status === 403) redirect("/admin/access-denied");
    throw error;
  }
}
