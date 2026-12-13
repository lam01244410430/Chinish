"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/server/admin-auth";
import { accountChange, changeAdminUser } from "@/server/admin-users";
import { ApiError } from "@/server/errors";

const input = z.object({ id: z.string().min(1).max(64), change: accountChange });

export async function changeAccount(id: string, change: z.infer<typeof accountChange>) {
  try {
    const actor = await requirePermission("users");
    const parsed = input.safeParse({ id, change });
    if (!parsed.success) return { ok: false as const, error: "bad_request" };
    await changeAdminUser(actor.id, parsed.data.id, parsed.data.change);
    revalidatePath("/admin/users");
    revalidatePath(`/admin/users/${parsed.data.id}`);
    revalidatePath("/admin/audit");
    return { ok: true as const };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false as const, error: error.code };
    console.error(error);
    return { ok: false as const, error: "internal" };
  }
}
