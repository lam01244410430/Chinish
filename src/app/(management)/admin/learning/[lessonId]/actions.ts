"use server";

import { revalidatePath } from "next/cache";
import { ApiError } from "@/server/errors";
import { requirePermission } from "@/server/admin-auth";
import { lessonEdit, updateAdminLesson } from "@/server/admin-learning";

export async function saveLesson(input: unknown) {
  let actor;
  try {
    actor = await requirePermission("learning");
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return "denied";
    throw error;
  }
  const parsed = lessonEdit.safeParse(input);
  if (!parsed.success) return "invalid";
  const result = await updateAdminLesson(actor.id, parsed.data);
  if (result === "saved") {
    revalidatePath("/admin/learning");
    revalidatePath("/admin/learning/[lessonId]", "page");
    revalidatePath("/learn");
  }
  return result;
}
