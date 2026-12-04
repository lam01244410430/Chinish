import { SearchX } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { SearchBox } from "@/components/search-box";
import { WordRow } from "@/components/word-row";
import { searchWords } from "@/server/search";

export default async function DictionaryPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const { q = "", page = "1" } = await searchParams;
  const t = await getTranslations("search");
  const locale = await getLocale();
  const query = q.trim();
  const result = query ? await searchWords(query, Number(page)) : null;
  const pages = result ? Math.ceil(result.total / result.pageSize) : 0;
  const pageHref = (p: number) => `/dictionary?q=${encodeURIComponent(query)}&page=${p}`;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <SearchBox defaultValue={query} autoFocus={!query} />
      {!result && <p className="py-16 text-center text-muted">{t("start")}</p>}
      {result && result.total === 0 && (
        <div className="card flex flex-col items-center gap-2 px-6 py-14 text-center" data-testid="search-empty">
          <SearchX size={40} className="text-line" aria-hidden />
          <h1 className="text-lg font-bold">{t("empty", { q: query })}</h1>
          <p className="text-sm text-muted">{t("emptyHint")}</p>
        </div>
      )}
      {result && result.total > 0 && (
        <>
          <p className="text-sm text-muted">{t("results", { count: result.total })}</p>
          <ul className="card divide-y divide-line overflow-hidden" data-testid="search-results">
            {result.items.map((w) => <li key={w.id}><WordRow word={w} locale={locale} /></li>)}
          </ul>
          {pages > 1 && (
            <nav className="flex items-center justify-between text-sm" aria-label="Pagination">
              {result.page > 1 ? <Link className="btn btn-ghost" href={pageHref(result.page - 1)}>{t("prev")}</Link> : <span />}
              <span className="text-muted">{result.page} / {pages}</span>
              {result.page < pages ? <Link className="btn btn-ghost" href={pageHref(result.page + 1)}>{t("next")}</Link> : <span />}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
