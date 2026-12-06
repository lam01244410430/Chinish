import { SearchX } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { SearchBox } from "@/components/search-box";
import { SentenceTranslation } from "@/components/sentence-translation";
import { WordRow } from "@/components/word-row";
import { buildSentenceView, dictionaryMeaningLanguage, normalizeDictionaryQuery, searchGroup } from "@/lib/dictionary";
import { findExactWord, safePageNumber, searchWords, segmentSentence } from "@/server/search";
import { translateSentence } from "@/server/translate";

export default async function DictionaryPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; mode?: string }> }) {
  const { q = "", page, mode } = await searchParams;
  const t = await getTranslations("search");
  const locale = await getLocale();
  const query = normalizeDictionaryQuery(q);
  const pageHref = (p: number) => `/dictionary?q=${encodeURIComponent(query)}&mode=results&page=${p}`;

  // Blank input: introductory state.
  if (!query) {
    return (
      <div data-dictionary-wide className="flex w-full flex-col gap-5">
        <SearchBox defaultValue={query} autoFocus />
        <p className="py-16 text-center text-muted">{t("start")}</p>
      </div>
    );
  }

  // Default resolver: an exact match goes straight to the detail page;
  // any nonblank miss renders the sentence view. Broad grouped results and
  // pagination live at mode=results (or an explicit page with no mode).
  const isBrowse = mode === "results" || (page !== undefined && mode === undefined);
  if (!isBrowse) {
    const exact = await findExactWord(query);
    if (exact) redirect(`/dictionary/${exact.id}`);
    const tokens = await segmentSentence(query);
    const target = dictionaryMeaningLanguage(locale);
    const view = buildSentenceView(query, tokens, target);
    const google = target ? await translateSentence(query, target) : null;
    return (
      <div data-dictionary-wide className="flex w-full flex-col gap-5">
        <SearchBox defaultValue={query} />
        <SentenceTranslation view={view} google={google} targetLang={target} browseHref={`/dictionary?q=${encodeURIComponent(query)}&mode=results`} />
      </div>
    );
  }

  const result = await searchWords(query, safePageNumber(Number(page ?? "1")));
  const pages = Math.ceil(result.total / result.pageSize);

  return (
    <div data-dictionary-wide className="flex w-full flex-col gap-5">
      <SearchBox defaultValue={query} />
      {result.total === 0 && (
        <div className="card flex flex-col items-center gap-2 px-6 py-14 text-center" data-testid="search-empty">
          <SearchX size={40} className="text-line" aria-hidden />
          <h1 className="text-lg font-bold">{t("empty", { q: query })}</h1>
          <p className="text-sm text-muted">{t("emptyHint")}</p>
        </div>
      )}
      {result.total > 0 && result.page > pages && (
        <div className="card flex flex-col items-center gap-2 px-6 py-14 text-center">
          <SearchX size={40} className="text-line" aria-hidden />
          <p className="text-sm text-muted">{t("pageOutOfRange", { page: pages })}</p>
          <Link className="btn btn-ghost" href={pageHref(pages)}>{t("backToLastPage")}</Link>
        </div>
      )}
      {result.total > 0 && result.page <= pages && (
        <>
          <p className="text-sm text-muted">{t("results", { count: result.total })}</p>
          <ul className="card divide-y divide-line overflow-hidden" data-testid="search-results">
            {result.items.map((w, i) => {
              const group = searchGroup(w, query);
              return <li key={w.id}>
                {(i === 0 || searchGroup(result.items[i - 1]!, query) !== group) && <h2 className="bg-paper px-4 py-2 text-sm font-bold">{t(`group_${group}`)}</h2>}
                <WordRow word={w} locale={locale} prefetch={false} />
              </li>;
            })}
          </ul>
          {pages > 1 && (
            <nav className="flex items-center justify-between text-sm" aria-label={t("pagination")}>
              {result.page > 1 ? <Link className="btn btn-ghost min-h-11 min-w-11" href={pageHref(result.page - 1)}>{t("prev")}</Link> : <span />}
              <span className="text-muted">{result.page} / {pages}</span>
              {result.page < pages ? <Link className="btn btn-ghost min-h-11 min-w-11" href={pageHref(result.page + 1)}>{t("next")}</Link> : <span />}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
