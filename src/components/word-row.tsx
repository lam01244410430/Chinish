import Link from "next/link";
import { wordHref } from "@/lib/word-url";
import { dictionaryGloss } from "@/lib/dictionary";
import type { WordSummary } from "@/server/types";
import { HskBadge } from "./hsk-badge";

export function WordRow({ word, locale, prefetch, showTraditional, disambiguate }: { word: WordSummary; locale: string; prefetch?: boolean; showTraditional?: boolean; disambiguate?: boolean }) {
  const gloss = dictionaryGloss(locale, word.meaningEn, word.meaningVi);
  return (
    <Link href={disambiguate ? wordHref(word.simplified, word.pinyinNumbered, word.traditional) : wordHref(word.simplified)} prefetch={prefetch} className="grid min-h-ds-target grid-cols-[minmax(3rem,auto)_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 transition-colors hover:bg-ds-paper active:bg-ds-line focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-dark sm:gap-4">
      <span className="hanzi min-w-0 max-w-[22vw] wrap-anywhere text-xl font-semibold text-ink sm:max-w-52 sm:text-2xl">
        {word.simplified}
        {showTraditional && word.traditional !== word.simplified && (
          <span className="ml-1 text-lg text-ds-muted">【{word.traditional}】</span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block wrap-anywhere text-sm font-semibold text-brand-dark">{word.pinyin}</span>
        {gloss && <span className="dictionary-row-gloss block wrap-anywhere text-sm text-ds-muted">{gloss}</span>}
      </span>
      <HskBadge level={word.hskLevel} className="shrink-0" />
    </Link>
  );
}
