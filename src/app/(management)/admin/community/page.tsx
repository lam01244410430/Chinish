import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { queueKinds, queueStatuses } from "@/lib/admin-community";
import { requireAdminPage } from "@/lib/admin-page";
import { listModerationQueue } from "@/server/contributions";
import { ApiError } from "@/server/errors";
import { ModerationQueue } from "@/components/admin/community/moderation-queue";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { NativeSelect } from "@/components/admin/ui/native-select";

const filters = z.object({
  status: z.string().optional().catch(undefined),
  kind: z.enum(queueKinds).optional().catch(undefined),
  q: z.string().trim().max(160).catch(""),
  author: z.string().trim().max(160).catch(""),
  cursor: z.string().max(120).optional().catch(undefined),
});

export default async function ModerationPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage("community", "/admin/community");
  const t = await getTranslations();
  const { status, cursor, ...query } = filters.parse(await searchParams);
  const view = queueStatuses.find((option) => option.toLowerCase() === status) ?? "PENDING";

  function href(state: typeof view, after?: string) {
    const params = new URLSearchParams();
    if (state !== "PENDING") params.set("status", state.toLowerCase());
    for (const field of ["q", "author", "kind"] as const) {
      const value = query[field];
      if (value) params.set(field, value);
    }
    if (after) params.set("cursor", after);
    return params.size ? `/admin/community?${params}` : "/admin/community";
  }

  let queue: Awaited<ReturnType<typeof listModerationQueue>>;
  try {
    queue = await listModerationQueue(view, cursor, query);
  } catch (error) {
    if (error instanceof ApiError && error.status === 400) redirect(href(view));
    throw error;
  }

  return (
    <div className="mx-auto min-w-0 w-full max-w-4xl space-y-5">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("moderation.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("admin.community.description")}</p>
      </header>
      <nav className="flex flex-wrap gap-2" aria-label={t("admin.community.queues")}>
        {queueStatuses.map((state) => (
          <Button key={state} asChild variant={view === state ? "default" : "outline"}>
            <Link href={href(state)} aria-current={view === state ? "page" : undefined}>{t(`admin.community.states.${state}`)}</Link>
          </Button>
        ))}
      </nav>
      <form action="/admin/community" className="space-y-3 rounded-lg border bg-card p-4" key={href(view)}>
        <input type="hidden" name="status" value={view.toLowerCase()} />
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="grid gap-1 text-sm font-medium">{t("admin.community.search")}
            <Input name="q" defaultValue={query.q} maxLength={160} />
          </label>
          <label className="grid gap-1 text-sm font-medium">{t("admin.community.author")}
            <Input name="author" defaultValue={query.author} maxLength={160} />
          </label>
          <label className="grid gap-1 text-sm font-medium">{t("admin.community.kind")}
            <NativeSelect name="kind" defaultValue={query.kind ?? ""}>
              <option value="">{t("admin.community.allKinds")}</option>
              {queueKinds.map((kind) => <option key={kind} value={kind}>{t(`moderation.kinds.${kind}`)}</option>)}
            </NativeSelect>
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">{t("admin.audit.filter")}</Button>
          <Button asChild variant="ghost"><Link href={view === "PENDING" ? "/admin/community" : `/admin/community?status=${view.toLowerCase()}`}>{t("admin.audit.clear")}</Link></Button>
        </div>
      </form>
      <ModerationQueue key={href(view, cursor)} items={queue.items} status={view} />
      {(cursor || queue.nextCursor) && <nav aria-label={t("admin.community.pagination")} className="flex flex-wrap justify-end gap-2">
        {cursor && <Button asChild variant="outline"><Link href={href(view)}>{t("admin.community.first")}</Link></Button>}
        {queue.nextCursor && <Button asChild variant="outline"><Link href={href(view, queue.nextCursor)}>{t("admin.audit.next")}</Link></Button>}
      </nav>}
    </div>
  );
}
