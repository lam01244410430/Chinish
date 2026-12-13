import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { AttemptTable } from "@/components/admin/exams/attempt-table";
import { ScoreChart } from "@/components/admin/exams/score-chart";
import { Button } from "@/components/admin/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/admin/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/admin/ui/table";
import { requireAdminPage } from "@/lib/admin-page";
import { attemptFilters, generatedAttemptStats, listGeneratedAttempts } from "@/server/admin-exams";

const route = "/admin/exams";

export default async function ExamsAdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage("exams", route);
  const [t, format, params] = await Promise.all([getTranslations("admin"), getFormatter(), searchParams]);
  const parsed = attemptFilters.safeParse(params);
  const filters = parsed.success ? parsed.data : attemptFilters.parse({});
  const [{ rows, hasNext }, stats] = await Promise.all([listGeneratedAttempts(filters), generatedAttemptStats(filters)]);
  function pageLink(page: number) {
    return `${route}?${new URLSearchParams({ standard: filters.standard, level: filters.level, page: String(page) })}`;
  }
  const rate = (submitted: number, attempts: number) => attempts ? format.number(submitted / attempts, { style: "percent", maximumFractionDigits: 1 }) : t("exams.notAvailable");
  return (
    <div className="min-w-0 space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">{t("modules.exams")}</h1>
          <p className="text-sm text-muted-foreground">{t("exams.description")}</p>
        </div>
        <Button asChild variant="outline"><Link href="/admin/exams/official">{t("exams.official")}</Link></Button>
      </header>
      <form action={route} className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
        <label className="grid gap-1 text-sm font-medium">
          {t("exams.version")}
          <NativeSelect name="standard" defaultValue={filters.standard}>
            <NativeSelectOption value="">{t("exams.all")}</NativeSelectOption>
            {["2.0", "3.0"].map((standard) => <NativeSelectOption key={standard} value={standard}>{standard}</NativeSelectOption>)}
          </NativeSelect>
        </label>
        <label className="grid gap-1 text-sm font-medium">
          {t("exams.level")}
          <NativeSelect name="level" defaultValue={filters.level}>
            <NativeSelectOption value="">{t("exams.all")}</NativeSelectOption>
            {[1, 2, 3, 4, 5, 6].map((level) => <NativeSelectOption key={level} value={level}>{format.number(level)}</NativeSelectOption>)}
          </NativeSelect>
        </label>
        <Button type="submit">{t("exams.filter")}</Button>
        {!parsed.success && <p role="alert" className="text-sm text-destructive">{t("exams.invalidFilters")}</p>}
      </form>
      <div className="grid gap-3 sm:grid-cols-3">
        {([
          ["attempts", format.number(stats.attempts)],
          ["submitted", format.number(stats.submitted)],
          ["completion", rate(stats.submitted, stats.attempts)],
        ] as const).map(([label, value]) => (
          <Card key={label}>
            <CardHeader><CardDescription>{t(`exams.${label}`)}</CardDescription><CardTitle className="text-2xl tabular-nums">{value}</CardTitle></CardHeader>
          </Card>
        ))}
      </div>
      <div className="grid min-w-0 gap-3 xl:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader><CardTitle>{t("exams.distribution")}</CardTitle><CardDescription>{t("exams.distributionDescription", { count: stats.scored })}</CardDescription></CardHeader>
          <CardContent>{stats.scored ? <ScoreChart data={stats.distribution} /> : <p className="text-sm text-muted-foreground">{t("exams.noScores")}</p>}</CardContent>
        </Card>
        <Card className="min-w-0">
          <CardHeader><CardTitle>{t("exams.breakdown")}</CardTitle></CardHeader>
          <CardContent>
            {stats.groups.length ? (
              <Table aria-label={t("exams.breakdown")}>
                <TableHeader><TableRow>
                  {(["versionLevel", "attempts", "submitted", "completion"] as const).map((label) => <TableHead key={label}>{t(`exams.${label}`)}</TableHead>)}
                </TableRow></TableHeader>
                <TableBody>{stats.groups.map((g) => (
                  <TableRow key={`${g.standard}:${g.level}`}>
                    <TableCell>{t("exams.paperLevel", g)}</TableCell>
                    <TableCell>{format.number(g.attempts)}</TableCell>
                    <TableCell>{format.number(g.submitted)}</TableCell>
                    <TableCell>{rate(g.submitted, g.attempts)}</TableCell>
                  </TableRow>
                ))}</TableBody>
              </Table>
            ) : <p className="text-sm text-muted-foreground">{t("exams.noAttempts")}</p>}
          </CardContent>
        </Card>
      </div>
      <section className="min-w-0 space-y-3">
        <h2 className="text-xl font-semibold">{t("exams.attempts")}</h2>
        <AttemptTable rows={rows} />
        {(filters.page > 1 || hasNext) && (
          <nav aria-label={t("exams.pagination")} className="flex flex-wrap justify-end gap-2">
            {filters.page > 1 && <Button asChild variant="outline"><Link href={pageLink(filters.page - 1)}>{t("audit.previous")}</Link></Button>}
            {hasNext && <Button asChild variant="outline"><Link href={pageLink(filters.page + 1)}>{t("audit.next")}</Link></Button>}
          </nav>
        )}
      </section>
    </div>
  );
}
