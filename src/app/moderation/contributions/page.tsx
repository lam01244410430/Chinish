import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { currentUserId } from "@/server/auth";
import { isModerator, listModerationQueue } from "@/server/contributions";
import { ApiError } from "@/server/errors";
import { ModerationQueue } from "@/components/moderation-queue";

export default async function ModerationPage({ searchParams }: { searchParams: Promise<{ status?: string; cursor?: string }> }) {
  const userId = await currentUserId();
  if (!isModerator(userId)) notFound();
  const t = await getTranslations("moderation");
  const { status, cursor } = await searchParams;
  const view: "PENDING" | "APPROVED" = status === "approved" ? "APPROVED" : "PENDING";
  // A malformed cursor cannot produce a 400 from a server-component page
  // (App Router pages cannot set a status); recover by dropping the cursor
  // and showing the first page instead of erroring the whole page.
  let items: Awaited<ReturnType<typeof listModerationQueue>>["items"];
  let nextCursor: string | null;
  try {
    ({ items, nextCursor } = await listModerationQueue(view, cursor));
  } catch (e) {
    if (e instanceof ApiError && e.status === 400) redirect("/moderation/contributions");
    throw e;
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <div className="flex gap-2" role="tablist" aria-label={t("title")}>
        <Link href="/moderation/contributions" aria-current={view === "PENDING" ? "page" : undefined}
          className={`rounded-full px-3 py-1.5 text-sm font-semibold ${view === "PENDING" ? "bg-brand text-white" : "border border-line bg-white text-brand"}`}>{t("pending")}</Link>
        <Link href="/moderation/contributions?status=approved" aria-current={view === "APPROVED" ? "page" : undefined}
          className={`rounded-full px-3 py-1.5 text-sm font-semibold ${view === "APPROVED" ? "bg-brand text-white" : "border border-line bg-white text-brand"}`}>{t("approved")}</Link>
      </div>
      {items.length === 0
        ? <p className="py-10 text-center text-muted">{t("empty")}</p>
        : <ModerationQueue items={items} decisions={{
          approve: t("approve"), reject: t("reject"), hide: t("hide"),
          conflict: t("conflict"), forbidden: t("forbidden"),
        }} />}
      {nextCursor && <Link
        href={`/moderation/contributions?status=${view === "APPROVED" ? "approved" : "pending"}&cursor=${encodeURIComponent(nextCursor)}`}
        className="btn btn-ghost self-center">{t("loadOlder")}</Link>}
    </div>
  );
}
