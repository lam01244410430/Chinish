import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin-page";
import { dictionaryFilters } from "@/lib/admin-dictionary-input";
import { posTranslationKey } from "@/lib/pos";
import { listAdminWords } from "@/server/admin-dictionary-read";
import { DictionaryPagination } from "@/components/admin/dictionary/pagination";
import { WordTable } from "@/components/admin/dictionary/word-table";
import { Button } from "@/components/admin/ui/button";
import { Card, CardContent } from "@/components/admin/ui/card";
import { Input } from "@/components/admin/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/admin/ui/native-select";

const path = "/admin/dictionary";

export default async function AdminDictionaryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage("dictionary", path);
  const [t, pos, params] = await Promise.all([getTranslations("admin"), getTranslations("dictionary.pos"), searchParams]);
  const parsed = dictionaryFilters.safeParse(params);
  const { page, ...filters } = parsed.success ? parsed.data : dictionaryFilters.parse({});
  const { rows, choices, hasNext } = await listAdminWords({ ...filters, page });
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">{t("modules.dictionary")}</h1>
          <p className="text-sm text-muted-foreground">{t("dictionary.description")}</p>
        </div>
        <Button asChild><Link href={`${path}/new`}>{t("dictionary.newWord")}</Link></Button>
      </div>
      <Card>
        <CardContent>
          <form action={path} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr]">
              <label className="grid gap-1 text-sm font-medium">{t("dictionary.query")}
                <Input name="q" type="search" defaultValue={filters.q} maxLength={160} />
              </label>
              <label className="grid gap-1 text-sm font-medium">{t("dictionary.hsk")}
                <NativeSelect name="hsk" defaultValue={filters.hsk}>
                  <NativeSelectOption value="">{t("dictionary.all")}</NativeSelectOption>
                  <NativeSelectOption value="none">{t("dictionary.noHsk")}</NativeSelectOption>
                  {[1, 2, 3, 4, 5, 6, 7].map((level) => (
                    <NativeSelectOption key={level} value={level}>{t("dictionary.band", { level: level === 7 ? "7–9" : String(level) })}</NativeSelectOption>
                  ))}
                </NativeSelect>
              </label>
              <label className="grid gap-1 text-sm font-medium">{t("dictionary.pos")}
                <NativeSelect name="pos" defaultValue={filters.pos}>
                  <NativeSelectOption value="">{t("dictionary.all")}</NativeSelectOption>
                  {choices.map((value) => {
                    const key = posTranslationKey(value);
                    return <NativeSelectOption key={value} value={value}>{key && pos.has(key) ? pos(key) : value}</NativeSelectOption>;
                  })}
                </NativeSelect>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit">{t("dictionary.filter")}</Button>
              <Button asChild variant="ghost"><Link href={path}>{t("dictionary.clear")}</Link></Button>
              {!parsed.success && <p role="alert" className="text-sm text-destructive">{t("dictionary.invalidFilters")}</p>}
            </div>
          </form>
        </CardContent>
      </Card>
      <WordTable rows={rows} />
      <DictionaryPagination page={page} hasNext={hasNext} path={path} filters={filters} label={t("dictionary.pagination")} />
    </div>
  );
}
