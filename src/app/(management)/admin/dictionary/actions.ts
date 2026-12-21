"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { ApiError } from "@/server/errors";
import { mutateAdminDictionary, type DictionaryResult } from "@/server/admin-dictionary-write";
import { clearExactWordCache } from "@/server/search";
import { DICTIONARY_CACHE_TAG } from "@/server/words";

export async function saveDictionary(wordId: string | null, _previous: DictionaryResult, fields: FormData): Promise<DictionaryResult> {
  let result: DictionaryResult;
  try {
    result = await mutateAdminDictionary(wordId, fields);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return { status: "denied" };
    throw error;
  }
  if (result.status === "saved") revalidateTag(DICTIONARY_CACHE_TAG);
  if (result.status !== "saved" || !result.wordId) return result;

  const operation = fields.get("operation");
  if (operation === "saveWord" || operation === "deleteWord" || operation === "assignTerm"
    || operation === "saveSense" || operation === "deleteSense") clearExactWordCache();
  revalidatePath("/admin/dictionary");
  revalidatePath("/admin/imports");
  for (const id of new Set([result.wordId, result.previousWordId])) {
    if (id) {
      revalidatePath(`/admin/dictionary/${encodeURIComponent(id)}`);
      revalidatePath(`/dictionary/${encodeURIComponent(id)}`);
    }
  }
  if (!wordId) redirect(`/admin/dictionary/${encodeURIComponent(result.wordId)}`);
  if (operation === "deleteWord") redirect("/admin/dictionary");
  return { status: "saved" };
}
