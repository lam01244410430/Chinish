import { SearchX } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { SearchBox } from "@/components/search-box";
import { WordRow } from "@/components/word-row";
import { searchGroup } from "@/lib/dictionary";
import { searchWords, segmentSentence } from "@/server/search";

export default async function DictionaryPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const { q = "", page = "1" } = await searchParams;
  const t = await getTranslations("search");
  const locale = await getLocale();
  const query = q.trim();
  const [result, tokens] = await Promise.all([query ? searchWords(query, Number(page)) : null, query ? segmentSentence(query) : []]);
  const pages = result ? Math.ceil(result.total / result.pageSize) : 0;
  const pageHref = (p: number) => `/dictionary?q=${encodeURIComponent(query)}&page=${p}`;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <SearchBox defaultValue={query} autoFocus={!query} />
      {tokens.some((token) => token.word) && <section className="card p-5">
        <h2 className="mb-3 font-bold">{t("wordByWord")}</h2>
        <p className="hanzi flex flex-wrap gap-2 text-2xl">{tokens.map((token, i) => token.word ? <Link key={i} className="rounded bg-jade-soft px-2 py-1 text-jade-dark underline underline-offset-4" href={`/dictionary/${token.word.id}`}>{token.text}</Link> : <span key={i}>{token.text}</span>)}</p>
      </section>}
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
            {result.items.map((w, i) => {
              const group = searchGroup(w, query);
              return <li key={w.id}>
                {(i === 0 || searchGroup(result.items[i - 1]!, query) !== group) && <h2 className="bg-paper px-4 py-2 text-sm font-bold">{t(`group_${group}`)}</h2>}
                <WordRow word={w} locale={locale} />
              </li>;
            })}
          </ul>
          {pages > 1 && (
            <nav className="flex items-center justify-between text-sm" aria-label={t("pagination")}>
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
