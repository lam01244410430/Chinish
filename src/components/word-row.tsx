import Link from "next/link";
import { dictionaryGloss } from "@/lib/dictionary";
import type { WordSummary } from "@/server/types";
import { HskBadge } from "./hsk-badge";

export function WordRow({ word, locale, prefetch, showTraditional }: { word: WordSummary; locale: string; prefetch?: boolean; showTraditional?: boolean }) {
  const gloss = dictionaryGloss(locale, word.meaningEn, word.meaningVi);
  return (
    <Link href={`/dictionary/${word.id}`} prefetch={prefetch} className="flex items-center gap-4 px-4 py-3 transition hover:bg-paper">
      <span className="hanzi min-w-16 text-2xl font-medium text-ink">
        {word.simplified}
        {showTraditional && word.traditional !== word.simplified && (
          <span className="ml-1 text-lg text-muted">【{word.traditional}】</span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-brand">{word.pinyin}</span>
        {gloss && <span className="block truncate text-sm text-muted">{gloss}</span>}
      </span>
      <HskBadge level={word.hskLevel} />
    </Link>
  );
}
