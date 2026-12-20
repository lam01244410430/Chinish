import { BookOpen, SearchX } from "lucide-react";
import { wordHref } from "@/lib/word-url";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { SearchBox } from "@/components/search-box";
import { SentenceTranslation } from "@/components/sentence-translation";
import { WordRow } from "@/components/word-row";
import { DictionaryWordTypeTabs } from "@/components/dictionary-word-type-tabs";
import { DictionaryDiscovery } from "@/components/dictionary-home/dictionary-discovery";
import { DictionaryResultsSkeleton } from "@/components/dictionary-home/dictionary-results-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { buildSentenceView, dictionaryMeaningLanguage, normalizeDictionaryQuery, searchGroup } from "@/lib/dictionary";
import { browseHskTerms, findExactWord, getAllowedBrowseTypes, readHskBrowseLevel, safePageNumber, searchWords, segmentSentence } from "@/server/search";
import { translateSentence } from "@/server/translate";
import type { BrowseWordType } from "@/lib/word-types";

export default async function DictionaryPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; mode?: string; type?: string; level?: string }> }) {
  const { q = "", page, mode, type: requestedType, level: requestedLevel } = await searchParams;
  const discovery = await getTranslations("dictionaryHome.discovery");
  const locale = await getLocale();
  const query = normalizeDictionaryQuery(q);
  const level = !query && mode === "results" ? readHskBrowseLevel(requestedLevel) : undefined;
  let availableTypes = query && !requestedType ? null : await getAllowedBrowseTypes();
  const type = !level && requestedType && availableTypes?.includes(requestedType as BrowseWordType)
    ? requestedType as BrowseWordType
    : undefined;

  if (!query && !type && !level) {
    return (
      <div data-dictionary-wide className="mx-auto flex w-full max-w-5xl flex-col gap-5">
        <Card className="bg-ds-paper">
          <CardHeader className="gap-2">
            <Badge variant="brand" className="justify-self-start"><BookOpen className="size-3.5" aria-hidden />{discovery("eyebrow")}</Badge>
            <h1 className="text-ds-display font-bold tracking-tight">{discovery("title")}</h1>
            <CardDescription>{discovery("intro")}</CardDescription>
          </CardHeader>
          <CardContent>
            <SearchBox defaultValue={query} autoFocus />
          </CardContent>
        </Card>
        <DictionaryWordTypeTabs availableTypes={availableTypes ?? []} />
        <DictionaryDiscovery />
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
      <div data-dictionary-wide className="mx-auto flex w-full max-w-5xl flex-col gap-5">
        <SearchBox defaultValue={query} />
        <SentenceTranslation view={view} google={google} targetLang={target} browseHref={`/dictionary?q=${encodeURIComponent(query)}&mode=results`} />
      </div>
    );
  }

  if (!availableTypes) availableTypes = await getAllowedBrowseTypes();
  const currentPage = safePageNumber(Number(page ?? "1"));
  return (
    <div data-dictionary-wide className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <SearchBox defaultValue={query} browseType={type} autoFocus={!query && Boolean(type)} variant={level ? "detail" : undefined} />
      <DictionaryWordTypeTabs availableTypes={availableTypes} selected={type} query={query} />
      <Suspense key={JSON.stringify([query, level, type, currentPage])} fallback={<DictionaryResultsSkeleton label={discovery("loading")} />}>
        <DictionaryResults query={query} level={level} type={type} currentPage={currentPage} locale={locale} />
      </Suspense>
    </div>
  );
}

async function DictionaryResults({ query, level, type, currentPage, locale }: {
  query: string;
  level: ReturnType<typeof readHskBrowseLevel>;
  type: BrowseWordType | undefined;
  currentPage: number;
  locale: string;
}) {
  const t = await getTranslations("search");
  const discovery = await getTranslations("dictionaryHome.discovery");
  const pageHref = (p: number) => {
    const params = new URLSearchParams({ mode: "results" });
    if (level) params.set("level", String(level));
    if (type) params.set("type", type);
    if (query) params.set("q", query);
    params.set("page", String(p));
    return `/dictionary?${params.toString()}`;
  };
  const result = level ? await browseHskTerms(level, currentPage) : await searchWords(query, currentPage, type);
  const items = result.items.map((item) => "termId" in item ? item : { termId: item.id, word: item });
  const searchUx = await getTranslations("dictionarySearch");
  const bandLabel = level === 7 ? "7-9" : String(level);
  const pages = Math.ceil(result.total / result.pageSize);

  return (
    <>
      {level && <h1 className="text-ds-title font-bold" data-testid="hsk-band">{searchUx("hskBand", { level: bandLabel })}</h1>}
      {result.total === 0 && (
        <EmptyState data-testid="search-empty" className="wrap-anywhere" icon={<SearchX />}
          title={query ? t("empty", { q: query }) : discovery("emptyBrowse")} description={t("emptyHint")} />
      )}
      {result.total > 0 && result.page > pages && (
        <EmptyState icon={<SearchX />} title={t("pageOutOfRange", { page: pages })}
          action={<Button asChild variant="outline"><Link href={pageHref(pages)}>{t("backToLastPage")}</Link></Button>} />
      )}
      {result.total > 0 && result.page <= pages && (
        <>
          <p className="text-sm font-medium text-ds-muted">{t("results", { count: result.total })}</p>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-ds-line" data-testid="search-results">
              {items.map(({ word: w, termId }, i) => {
                const group = query ? searchGroup(w, query) : null;
                // Same spelling twice on the page (好 hǎo/hào): each row must
                // name its own entry; a lone row links bare to the primary.
                const disambiguate = items.some((item, j) => j !== i && item.word.simplified === w.simplified);
                return <li key={termId}>
                  {group && (i === 0 || searchGroup(items[i - 1]!.word, query) !== group) && <h2 className="bg-ds-paper px-4 py-2 text-sm font-bold">{t(`group_${group}`)}</h2>}
                  <WordRow word={w} locale={locale} prefetch={false} disambiguate={disambiguate} />
                </li>;
              })}
            </ul>
          </Card>
          {pages > 1 && (
            <nav className="flex items-center justify-between text-sm" aria-label={t("pagination")}>
              {result.page > 1 ? <Button asChild variant="outline"><Link href={pageHref(result.page - 1)}>{t("prev")}</Link></Button> : <span />}
              <span className="text-ds-muted">{result.page} / {pages}</span>
              {result.page < pages ? <Button asChild variant="outline"><Link href={pageHref(result.page + 1)}>{t("next")}</Link></Button> : <span />}
            </nav>
          )}
        </>
      )}
    </>
  );
}
