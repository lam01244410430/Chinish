"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import type { SentenceView } from "@/lib/dictionary";
import type { SentenceTranslation as GoogleSentenceTranslation } from "@/server/translate";
import { HskBadge } from "./hsk-badge";
import { SpeakButton } from "./speak-button";
import { TonePinyin } from "./tone-pinyin";

/**
 * Sentence view for a query with no exact dictionary entry: source and
 * target cards side by side (stacked on small screens), the word-by-word
 * gloss built only from stored dictionary data, an optional separately
 * labeled Google Translate output (only when the API key is configured),
 * and the list of known words in the phrase.
 */
export function SentenceTranslation({ view, google, targetLang, browseHref }: {
  view: SentenceView;
  google: GoogleSentenceTranslation | null;
  targetLang: "vi" | "en";
  browseHref: string;
}) {
  const t = useTranslations("sentence");
  // Script property, not the BMP-only shared hasHan: a supplementary-plane
  // Han query is routed as Han by the search entry points and gets audio too.
  const han = /\p{Script=Han}/u.test(view.source);
  return (
    <div className="space-y-5">
      <div className="grid gap-5 md:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-3 font-bold">{t("source")}</h2>
          <p className="hanzi text-2xl break-words" lang="zh-Hans">{view.source}</p>
          {view.hasKnownReadings && <p className="mt-3 text-sm text-muted"><TonePinyin text={view.pinyinLine} /></p>}
          {view.pinyinIncomplete && <p className="mt-2 text-xs font-semibold text-amber-800" role="status">{t("pinyinIncomplete")}</p>}
          {han && <div className="mt-4"><SpeakButton text={view.source} /></div>}
        </section>
        <section className="card p-5">
          <h2 className="mb-3 font-bold">{t("target")}</h2>
          {view.gloss ? (
            <>
              <p className="text-sm font-semibold text-muted">{t("wordByWord")}{view.partial ? ` · ${t("partial")}` : ""}</p>
              <p className="mt-2 leading-relaxed" lang={targetLang}>
                {view.glossSegments.map((segment, i) => (
                  <span key={i}>
                    {i > 0 && " · "}
                    {segment.translated ? segment.text : (
                      <span
                        data-testid="untranslated"
                        title={t("untranslated")}
                        aria-label={`${segment.text} (${t("untranslated")})`}
                        className="rounded bg-amber-50 px-1 underline decoration-dotted underline-offset-4"
                      >{segment.text}</span>
                    )}
                  </span>
                ))}
              </p>
            </>
          ) : (
            <p className="text-sm text-muted" role="status">{t("unavailable")}</p>
          )}
          {google && (
            <div className="mt-4 border-t border-line pt-4">
              <p className="text-sm font-semibold text-muted">{t("googleTitle")}</p>
              <p className="mt-2 leading-relaxed" lang={targetLang}>{google.text}</p>
              <p className="mt-2 text-xs text-muted">{t("googleNote")}</p>
            </div>
          )}
        </section>
      </div>
      {view.hasKnownWords && (
        <section className="card p-5">
          <h2 className="mb-3 font-bold">{t("wordsInPhrase")}</h2>
          <ul className="divide-y divide-line">
            {view.tokens.filter((token) => token.word).map((token, i) => (
              <li key={`${token.word!.id}-${i}`} className="py-3 first:pt-0 last:pb-0">
                <Link href={`/dictionary/${token.word!.id}`} prefetch={false} className="flex items-center gap-4 hover:bg-paper">
                  <span className="hanzi min-w-16 text-2xl font-medium text-ink">{token.text}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-brand"><TonePinyin text={token.word!.pinyin} /></span>
                    <span className="block truncate text-sm text-muted">
                      {(() => {
                        const primary = targetLang === "vi" ? token.word!.meaningVi : token.word!.meaningEn;
                        const fallback = targetLang === "vi" ? token.word!.meaningEn : token.word!.meaningVi;
                        return primary ?? (
                          <>
                            {fallback ?? ""}
                            {fallback != null && <span className="ml-1 rounded bg-paper px-1 text-xs font-semibold">{targetLang === "vi" ? "EN" : "VI"}</span>}
                          </>
                        );
                      })()}
                    </span>
                  </span>
                  <HskBadge level={token.word!.hskLevel} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p><Link href={browseHref} className="text-sm font-semibold text-brand underline underline-offset-4">{t("browseRelated")}</Link></p>
    </div>
  );
}
