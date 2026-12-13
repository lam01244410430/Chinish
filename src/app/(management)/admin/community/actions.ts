"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/server/admin-auth";
import { moderateContribution, type ModerationDecision } from "@/server/contributions";
import { ApiError } from "@/server/errors";

export async function moderateContributionAction(id: string, decision: ModerationDecision): Promise<{ ok: true; status: string } | { ok: false; error: string }> {
  try {
    const actor = await requirePermission("community");
    const result = await moderateContribution(actor.id, id, decision);
    revalidatePath(`/dictionary/${result.wordId}`);
    revalidatePath("/admin/community");
    revalidatePath("/admin/audit");
    return { ok: true, status: result.status };
  } catch (e) {
    if (e instanceof ApiError) return { ok: false, error: e.code };
    console.error(e);
    return { ok: false, error: "internal" };
  }
}
