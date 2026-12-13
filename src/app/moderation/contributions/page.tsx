import { notFound, redirect } from "next/navigation";
import { requirePermission } from "@/server/admin-auth";
import { ApiError } from "@/server/errors";

export default async function LegacyModerationPage({ searchParams }: { searchParams: Promise<{ status?: string; cursor?: string }> }) {
  try {
    await requirePermission("community");
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) notFound();
    throw error;
  }
  const { status, cursor } = await searchParams;
  const query = new URLSearchParams();
  if (status === "approved") query.set("status", status);
  if (typeof cursor === "string") query.set("cursor", cursor);
  redirect(query.size ? `/admin/community?${query}` : "/admin/community");
}
