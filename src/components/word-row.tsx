import Link from "next/link";
import { wordHref } from "@/lib/word-url";
import { dictionaryGloss } from "@/lib/dictionary";
import type { WordSummary } from "@/server/types";
import { HskBadge } from "./hsk-badge";

export function WordRow({ word, locale, prefetch, showTraditional, disambiguate }: { word: WordSummary; locale: string; prefetch?: boolean; showTraditional?: boolean; disambiguate?: boolean }) {
  const gloss = dictionaryGloss(locale, word.meaningEn, word.meaningVi);
  return (
    <Link href={wordHref(word.simplified, disambiguate ? word.pinyinNumbered : undefined, disambiguate ? word.traditional : undefined)} prefetch={prefetch} className="grid grid-cols-[minmax(4rem,max-content)_minmax(0,1fr)_auto] items-center gap-4 px-4 py-3 transition hover:bg-paper">
      <span className="hanzi min-w-0 text-2xl font-medium text-ink [overflow-wrap:anywhere]">
        {word.simplified}
        {showTraditional && word.traditional !== word.simplified && (
          <span className="ml-1 text-lg text-muted">【{word.traditional}】</span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-brand">{word.pinyin}</span>
        {gloss && <span className="dictionary-row-gloss block text-sm text-muted">{gloss}</span>}
      </span>
      <HskBadge level={word.hskLevel} className="shrink-0" />
    </Link>
  );
}
