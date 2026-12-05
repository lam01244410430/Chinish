import Link from "next/link";
import { pickMeaning } from "@/i18n/locales";
import type { WordSummary } from "@/server/types";
import { HskBadge } from "./hsk-badge";

export function WordRow({ word, locale, prefetch }: { word: WordSummary; locale: string; prefetch?: boolean }) {
  return (
    <Link href={`/dictionary/${word.id}`} prefetch={prefetch} className="flex items-center gap-4 px-4 py-3 transition hover:bg-paper">
      <span className="hanzi min-w-16 text-2xl font-medium text-ink">{word.simplified}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-brand">{word.pinyin}</span>
        <span className="block truncate text-sm text-muted">{pickMeaning(locale, word.meaningEn, word.meaningVi)}</span>
      </span>
      <HskBadge level={word.hskLevel} />
    </Link>
  );
}
