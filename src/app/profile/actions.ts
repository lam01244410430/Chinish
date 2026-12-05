"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/api";
import { db } from "@/server/db";
import { LEADERBOARD_CACHE_TAG } from "@/server/leaderboard";

export async function setLeaderboardVisibility(value: boolean) {
  const userId = await requireUser();
  const showOnLeaderboard = z.boolean().parse(value);
  await db.user.update({ where: { id: userId }, data: { showOnLeaderboard } });
  revalidateTag(LEADERBOARD_CACHE_TAG);
  revalidatePath("/leaderboard");
  revalidatePath("/profile");
}
