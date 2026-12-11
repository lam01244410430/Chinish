"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/api";
import { db } from "@/server/db";

/** Persist the Learn world-motion preference on the account. The localStorage
 * value (`chinish-motion`) stays the immediate source of truth; the server
 * value wins on the next login when set. */
export async function setMotionEnabled(value: boolean) {
  const userId = await requireUser();
  const motionEnabled = z.boolean().parse(value);
  await db.user.update({ where: { id: userId }, data: { motionEnabled } });
  revalidatePath("/learn");
}
