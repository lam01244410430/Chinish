import { getFormatter, getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin-page";
import { importHistoryFilters } from "@/lib/admin-dictionary-input";
import { listAdminImports } from "@/server/admin-dictionary-read";
import { DictionaryPagination } from "@/components/admin/dictionary/pagination";
import { ImportTable } from "@/components/admin/dictionary/import-table";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/admin/ui/card";

const path = "/admin/imports";

export default async function AdminImportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage("imports", path);
  const [t, format, params] = await Promise.all([getTranslations("admin"), getFormatter(), searchParams]);
  const parsed = importHistoryFilters.safeParse(params);
  const { page } = parsed.success ? parsed.data : importHistoryFilters.parse({});
  const { rows, hasNext, totals } = await listAdminImports({ page });
  const coverage = (value: number) => t("imports.coverage", { count: value, total: totals.words });
  const cards = [
    { key: "words", help: t("imports.viCoverage", { count: totals.wordsWithVi, total: totals.words }) },
    { key: "senses", help: coverage(totals.wordsWithSenses) },
    { key: "examples", help: coverage(totals.wordsWithExamples) },
    { key: "hskTerms", help: t("imports.hskHelp") },
    { key: "hanViet", help: t("imports.hanVietHelp") },
    { key: "hanziTree", help: t("imports.hanziTreeHelp") },
  ] as const;
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("modules.imports")}</h1>
        <p className="text-sm text-muted-foreground">{t("imports.description")}</p>
      </div>
      <section aria-labelledby="coverage" className="space-y-3">
        <h2 id="coverage" className="text-lg font-semibold">{t("imports.currentCoverage")}</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map(({ key, help }) => (
            <Card key={key}>
              <CardHeader>
                <CardTitle><h3>{t(`imports.cards.${key}`)}</h3></CardTitle>
                <CardDescription>{help}</CardDescription>
              </CardHeader>
              <CardContent><p data-testid={`import-total-${key}`} className="text-2xl font-semibold tabular-nums">{format.number(totals[key])}</p></CardContent>
            </Card>
          ))}
        </div>
      </section>
      <section aria-labelledby="history" className="space-y-3">
        <div className="space-y-1">
          <h2 id="history" className="text-lg font-semibold">{t("imports.history")}</h2>
          <p className="text-sm text-muted-foreground">{t("imports.historyHelp", { count: totals.runs })}</p>
          {!parsed.success && <p role="alert" className="text-sm text-destructive">{t("imports.invalidPage")}</p>}
        </div>
        <ImportTable rows={rows} />
        <DictionaryPagination page={page} hasNext={hasNext} path={path} label={t("imports.pagination")} />
      </section>
    </div>
  );
}
