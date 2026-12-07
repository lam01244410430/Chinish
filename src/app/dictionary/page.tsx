import { SearchX } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { CSSProperties } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { SearchBox } from "@/components/search-box";
import { SentenceTranslation } from "@/components/sentence-translation";
import { WordRow } from "@/components/word-row";
import GooeyNav from "@/components/reactbits/gooey-nav";
import { buildSentenceView, dictionaryMeaningLanguage, normalizeDictionaryQuery, searchGroup } from "@/lib/dictionary";
import { findExactWord, getAllowedBrowseTypes, safePageNumber, searchWords, segmentSentence } from "@/server/search";
import { translateSentence } from "@/server/translate";
import type { BrowseWordType } from "@/lib/word-types";

export default async function DictionaryPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; mode?: string; type?: string }> }) {
  const { q = "", page, mode, type: requestedType } = await searchParams;
  const t = await getTranslations("search");
  const locale = await getLocale();
  const query = normalizeDictionaryQuery(q);
  const tPos = await getTranslations("dictionary");
  const tWord = await getTranslations("word");
  let availableTypes = query && !requestedType ? null : await getAllowedBrowseTypes();
  const type = requestedType && availableTypes?.includes(requestedType as BrowseWordType)
    ? requestedType as BrowseWordType
    : undefined;
  const categoryHref = (selected?: BrowseWordType) => {
    if (!selected) return query ? `/dictionary?q=${encodeURIComponent(query)}&mode=results` : "/dictionary";
    const qParam = query ? `&q=${encodeURIComponent(query)}` : "";
    return `/dictionary?mode=results&type=${selected}${qParam}`;
  };
  const categoryNavigation = (selected?: BrowseWordType) => {
    const items = [
      { label: tWord("vocabulary"), href: categoryHref() },
      ...((availableTypes ?? []).map((wordType) => ({
        label: tPos(`pos.${wordType}`),
        href: categoryHref(wordType),
      }))),
    ];
    const activeIndex = selected ? (availableTypes?.indexOf(selected) ?? -1) + 1 : 0;
    return (
      <div
        className="w-full min-w-0 max-w-full overflow-x-auto sm:flex sm:justify-center"
        data-testid="word-type-navigation-scroll"
        tabIndex={0}
        aria-label={t("categoryNavigation")}
      >
        <GooeyNav
          ariaLabel={t("categoryNavigation")}
          items={items}
          activeIndex={activeIndex}
          theme="light"
          size="sm"
          hoverEffect={false}
          noWrap
          className="max-w-full"
          style={{
            "--gn-ink": "var(--color-ink)",
            "--gn-muted": "var(--color-muted)",
          } as CSSProperties}
        />
      </div>
    );
  };
  const pageHref = (p: number) => {
    const params = new URLSearchParams({ mode: "results" });
    if (type) params.set("type", type);
    if (query) params.set("q", query);
    params.set("page", String(p));
    return `/dictionary?${params.toString()}`;
  };

  if (!query) {
    if (type) {
      const result = await searchWords("", safePageNumber(Number(page ?? "1")), type);
      const pages = Math.ceil(result.total / result.pageSize);
      return (
        <div data-dictionary-wide className="flex w-full flex-col gap-5">
          <SearchBox defaultValue={query} autoFocus browseType={type} />
          {categoryNavigation(type)}
          {result.total === 0 && (
            <div className="card flex flex-col items-center gap-2 px-6 py-14 text-center" data-testid="search-empty">
              <SearchX size={40} className="text-line" aria-hidden />
              <h1 className="text-lg font-bold">{t("emptyType", { type: tPos(`pos.${type}`) })}</h1>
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
                {result.items.map((word) => <li key={word.id}><WordRow word={word} locale={locale} prefetch={false} /></li>)}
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
    return (
      <div data-dictionary-wide className="flex w-full flex-col gap-5">
        <SearchBox defaultValue={query} autoFocus />
        {categoryNavigation()}
        <p className="py-16 text-center text-muted">{t("start")}</p>
      </div>
    );
  }

  const isBrowse = requestedType !== undefined || mode === "results" || (page !== undefined && mode === undefined);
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

  if (!availableTypes) availableTypes = await getAllowedBrowseTypes();
  const result = await searchWords(query, safePageNumber(Number(page ?? "1")), type);
  const pages = Math.ceil(result.total / result.pageSize);

  return (
    <div data-dictionary-wide className="flex w-full flex-col gap-5">
      <SearchBox defaultValue={query} browseType={type} />
      {categoryNavigation(type)}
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
              const group = query ? searchGroup(w, query) : null;
              return <li key={w.id}>
                {group && (i === 0 || searchGroup(result.items[i - 1]!, query) !== group) && <h2 className="bg-paper px-4 py-2 text-sm font-bold">{t(`group_${group}`)}</h2>}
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
