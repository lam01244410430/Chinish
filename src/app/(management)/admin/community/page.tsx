import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin-page";
import { listModerationQueue } from "@/server/contributions";
import { ApiError } from "@/server/errors";
import { ModerationQueue } from "@/components/moderation-queue";
import { Button } from "@/components/admin/ui/button";

export default async function ModerationPage({ searchParams }: { searchParams: Promise<{ status?: string; cursor?: string }> }) {
  await requireAdminPage("community", "/admin/community");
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
    if (e instanceof ApiError && e.status === 400) redirect("/admin/community");
    throw e;
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <h1 className="text-3xl font-semibold tracking-tight text-foreground">{t("title")}</h1>
      <div className="flex gap-2" role="tablist" aria-label={t("title")}>
        <Button asChild variant={view === "PENDING" ? "default" : "outline"}><Link href="/admin/community" aria-current={view === "PENDING" ? "page" : undefined}>{t("pending")}</Link></Button>
        <Button asChild variant={view === "APPROVED" ? "default" : "outline"}><Link href="/admin/community?status=approved" aria-current={view === "APPROVED" ? "page" : undefined}>{t("approved")}</Link></Button>
      </div>
      {items.length > 0 ? <ModerationQueue items={items} decisions={{
          approve: t("approve"), reject: t("reject"), hide: t("hide"),
          conflict: t("conflict"), forbidden: t("forbidden"),
      }} /> : <p className="rounded-lg border bg-card p-5 text-sm text-muted-foreground">{t("emptyQueue")}</p>}
      {nextCursor && <Button asChild variant="outline" className="self-center"><Link
        href={`/admin/community?status=${view === "APPROVED" ? "approved" : "pending"}&cursor=${encodeURIComponent(nextCursor)}`}>{t("loadOlder")}</Link></Button>}
    </div>
  );
}
