import { SearchX } from "lucide-react";
import { wordHref } from "@/lib/word-url";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { SearchBox } from "@/components/search-box";
import { SentenceTranslation } from "@/components/sentence-translation";
import { WordRow } from "@/components/word-row";
import { DictionaryWordTypeTabs } from "@/components/dictionary-word-type-tabs";
import { buildSentenceView, dictionaryMeaningLanguage, normalizeDictionaryQuery, searchGroup } from "@/lib/dictionary";
import { browseHskTerms, findExactWord, getAllowedBrowseTypes, readHskBrowseLevel, safePageNumber, searchWords, segmentSentence } from "@/server/search";
import { translateSentence } from "@/server/translate";
import type { BrowseWordType } from "@/lib/word-types";

export default async function DictionaryPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; mode?: string; type?: string; level?: string }> }) {
  const { q = "", page, mode, type: requestedType, level: requestedLevel } = await searchParams;
  const t = await getTranslations("search");
  const locale = await getLocale();
  const query = normalizeDictionaryQuery(q);
  const level = !query && mode === "results" ? readHskBrowseLevel(requestedLevel) : undefined;
  let availableTypes = query && !requestedType ? null : await getAllowedBrowseTypes();
  const type = !level && requestedType && availableTypes?.includes(requestedType as BrowseWordType)
    ? requestedType as BrowseWordType
    : undefined;
  const pageHref = (p: number) => {
    const params = new URLSearchParams({ mode: "results" });
    if (level) params.set("level", String(level));
    if (type) params.set("type", type);
    if (query) params.set("q", query);
    params.set("page", String(p));
    return `/dictionary?${params.toString()}`;
  };

  if (!query && !type && !level) {
    return (
      <div data-dictionary-wide className="flex w-full flex-col gap-5">
        <SearchBox defaultValue={query} autoFocus />
        <DictionaryWordTypeTabs availableTypes={availableTypes ?? []} />
      </div>
    );
  }

  const isBrowse = requestedType !== undefined || mode === "results" || (page !== undefined && mode === undefined);
  if (query && !isBrowse) {
    const exact = await findExactWord(query);
    if (exact) redirect(wordHref(exact.simplified, exact.pinyinNumbered, exact.traditional));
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

  if (!availableTypes) availableTypes = await getAllowedBrowseTypes();
  const currentPage = safePageNumber(Number(page ?? "1"));
  const result = level ? await browseHskTerms(level, currentPage) : await searchWords(query, currentPage, type);
  const items = result.items.map((item) => "termId" in item ? item : { termId: item.id, word: item });
  const searchUx = await getTranslations("dictionarySearch");
  const bandLabel = level === 7 ? "7–9" : String(level);
  const pages = Math.ceil(result.total / result.pageSize);

  return (
    <div data-dictionary-wide className="flex w-full flex-col gap-5">
      <SearchBox defaultValue={query} browseType={type} autoFocus={!query && Boolean(type)} variant={level ? "detail" : undefined} />
      <DictionaryWordTypeTabs availableTypes={availableTypes} selected={type} query={query} />
      {level && <h1 className="text-lg font-bold" data-testid="hsk-band">{searchUx("hskBand", { level: bandLabel })}</h1>}
      {result.total === 0 && query && (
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
            {items.map(({ word: w, termId }, i) => {
              const group = query ? searchGroup(w, query) : null;
              // Same spelling twice on the page (好 hǎo/hào): each row must
              // name its own entry; a lone row links bare to the primary.
              const disambiguate = items.some((item, j) => j !== i && item.word.simplified === w.simplified);
              return <li key={termId}>
                {group && (i === 0 || searchGroup(items[i - 1]!.word, query) !== group) && <h2 className="bg-paper px-4 py-2 text-sm font-bold">{t(`group_${group}`)}</h2>}
                <WordRow word={w} locale={locale} prefetch={false} disambiguate={disambiguate} />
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
