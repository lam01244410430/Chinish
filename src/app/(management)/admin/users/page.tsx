import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin-page";
import { accountStatuses, listAdminUsers, roles, userFilters, userSorts } from "@/server/admin-users";
import { UsersTable } from "@/components/admin/users/users-table";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { NativeSelect } from "@/components/admin/ui/native-select";

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage("users", "/admin/users");
  const t = await getTranslations("admin");
  const filters = userFilters.parse(await searchParams);
  const { rows, hasNext } = await listAdminUsers(filters);
  function pageLink(page: number) {
    const query = new URLSearchParams({ page: String(page), sort: filters.sort });
    if (filters.q) query.set("q", filters.q);
    if (filters.role) query.set("role", filters.role);
    if (filters.status) query.set("status", filters.status);
    return `/admin/users?${query}`;
  }
  return (
    <div className="min-w-0 space-y-5">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("modules.users")}</h1>
        <p className="text-sm text-muted-foreground">{t("users.description")}</p>
      </header>
      <form action="/admin/users" className="space-y-3 rounded-lg border bg-card p-4" key={JSON.stringify(filters)}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="grid gap-1 text-sm font-medium">{t("users.search")}
            <Input name="q" defaultValue={filters.q} maxLength={160} />
          </label>
          <label className="grid gap-1 text-sm font-medium">{t("users.role")}
            <NativeSelect name="role" defaultValue={filters.role ?? ""}>
              <option value="">{t("users.any")}</option>
              {roles.map((role) => <option key={role} value={role}>{t(`users.roles.${role}`)}</option>)}
            </NativeSelect>
          </label>
          <label className="grid gap-1 text-sm font-medium">{t("users.status")}
            <NativeSelect name="status" defaultValue={filters.status ?? ""}>
              <option value="">{t("users.any")}</option>
              {accountStatuses.map((status) => <option key={status} value={status}>{t(`users.states.${status}`)}</option>)}
            </NativeSelect>
          </label>
          <label className="grid gap-1 text-sm font-medium">{t("users.sort")}
            <NativeSelect name="sort" defaultValue={filters.sort}>
              {userSorts.map((sort) => <option key={sort} value={sort}>{t(`users.sorts.${sort}`)}</option>)}
            </NativeSelect>
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">{t("audit.filter")}</Button>
          <Button asChild variant="ghost"><Link href="/admin/users">{t("audit.clear")}</Link></Button>
        </div>
      </form>
      <UsersTable rows={rows} />
      {(filters.page > 1 || hasNext) && <nav aria-label={t("users.pagination")} className="flex justify-end gap-2">
        {filters.page > 1 && <Button asChild variant="outline"><Link href={pageLink(filters.page - 1)}>{t("audit.previous")}</Link></Button>}
        {hasNext && <Button asChild variant="outline"><Link href={pageLink(filters.page + 1)}>{t("audit.next")}</Link></Button>}
      </nav>}
    </div>
  );
}
