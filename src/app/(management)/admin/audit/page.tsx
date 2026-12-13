import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin-page";
import { auditFilters, listAdminAudit } from "@/server/admin-audit";
import { AuditTable } from "@/components/admin/audit-table";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";

export default async function AuditLogPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage("audit", "/admin/audit");
  const [t, params] = await Promise.all([getTranslations("admin"), searchParams]);
  const parsed = auditFilters.safeParse(params);
  const filters = parsed.success ? parsed.data : auditFilters.parse({});
  const { rows, hasNext } = await listAdminAudit(filters);
  const pageLink = (page: number) => {
    const query = new URLSearchParams({ page: String(page) });
    for (const field of ["actor", "action", "from", "to"] as const) {
      if (filters[field]) query.set(field, filters[field]);
    }
    return `/admin/audit?${query}`;
  };
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">{t("modules.audit")}</h1>
        <p className="text-sm text-muted-foreground">{t("audit.description")}</p>
      </div>
      <form action="/admin/audit" className="space-y-3 rounded-lg border bg-card p-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {(["actor", "action", "from", "to"] as const).map((field) => (
            <label key={field} className="grid gap-1 text-sm font-medium">
              {t(`audit.${field}`)}
              <Input name={field} type={field === "from" || field === "to" ? "date" : "text"} defaultValue={filters[field]} maxLength={field === "actor" ? 160 : field === "action" ? 80 : undefined} />
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit">{t("audit.filter")}</Button>
          <Button asChild variant="ghost"><Link href="/admin/audit">{t("audit.clear")}</Link></Button>
          {!parsed.success && <p role="alert" className="text-sm text-primary">{t("audit.invalid")}</p>}
        </div>
      </form>
      <AuditTable rows={rows} />
      {(filters.page > 1 || hasNext) && (
        <nav aria-label={t("audit.pagination")} className="flex items-center justify-end gap-2">
          {filters.page > 1 && <Button asChild variant="outline"><Link href={pageLink(filters.page - 1)}>{t("audit.previous")}</Link></Button>}
          {hasNext && <Button asChild variant="outline"><Link href={pageLink(filters.page + 1)}>{t("audit.next")}</Link></Button>}
        </nav>
      )}
    </div>
  );
}
