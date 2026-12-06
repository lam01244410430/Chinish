"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/api";
import { isModerator, moderateContribution, type ModerationDecision } from "@/server/contributions";
import { ApiError } from "@/server/errors";

/** Moderation decision from the queue page. The allowlist is checked here
 *  and again inside moderateContribution, immediately before the decision. */
export async function moderateContributionAction(id: string, decision: ModerationDecision): Promise<{ ok: true; status: string } | { ok: false; error: string }> {
  try {
    const userId = await requireUser();
    if (!isModerator(userId)) return { ok: false, error: "forbidden" };
    const result = await moderateContribution(userId, id, decision);
    revalidatePath(`/dictionary/${result.wordId}`);
    revalidatePath("/moderation/contributions");
    return { ok: true, status: result.status };
  } catch (e) {
    if (e instanceof ApiError) return { ok: false, error: e.code };
    console.error(e);
    return { ok: false, error: "internal" };
  }
}
