"use server";

import { revalidatePath } from "next/cache";
import { currentUserId } from "@/server/auth";
import { db } from "@/server/db";

export async function saveLearnMotion(motionOff: boolean) {
  const userId = await currentUserId();
  if (!userId || typeof motionOff !== "boolean") return false;

  await db.user.update({
    where: { id: userId },
    data: { motionOff, motionPreferenceSet: true },
  });
  revalidatePath("/learn");
  return true;
}
