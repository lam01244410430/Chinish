import { redirect } from "next/navigation";
import { currentUserId } from "@/server/auth";

/** For pages that need a signed-in user: sends visitors to the login page and back. */
export async function requireUserPage(path: string): Promise<string> {
  const id = await currentUserId();
  if (!id) redirect(`/login?next=${encodeURIComponent(path)}`);
  return id;
}
