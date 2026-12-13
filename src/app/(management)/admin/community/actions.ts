"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { queueStatuses, type QueueStatus } from "@/lib/admin-community";
import { requirePermission } from "@/server/admin-auth";
import { MODERATION_PAGE_SIZE, moderateContributions } from "@/server/contributions";
import { ApiError } from "@/server/errors";

const input = z.object({
  ids: z.array(z.string().min(1).max(64)).min(1).max(MODERATION_PAGE_SIZE),
  from: z.enum(queueStatuses),
  decision: z.enum(queueStatuses),
});

export async function moderateContributionsAction(ids: string[], from: QueueStatus, decision: QueueStatus) {
  try {
    const actor = await requirePermission("community");
    const parsed = input.safeParse({ ids, from, decision });
    if (!parsed.success) return { ok: false as const, error: "bad_request" };
    const results = await moderateContributions(actor.id, parsed.data.ids, parsed.data.from, parsed.data.decision);
    for (const simplified of new Set(results.map((row) => row.simplified))) revalidatePath(`/dictionary/${encodeURIComponent(simplified)}`);
    revalidatePath("/admin/community");
    revalidatePath("/admin/audit");
    return { ok: true as const };
  } catch (e) {
    if (e instanceof ApiError) return { ok: false as const, error: e.code };
    console.error(e);
    return { ok: false as const, error: "internal" };
  }
}
