"use client";

import Link from "next/link";
import { wordHref } from "@/lib/word-url";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { glyphHighlight, type PlaybackState } from "@/lib/speech";
import { dictionaryGloss, type SentenceView } from "@/lib/dictionary";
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
  targetLang: "vi" | "en" | null;
  browseHref: string;
}) {
  const t = useTranslations("sentence");
  // Script property, not the BMP-only shared hasHan: a supplementary-plane
  // Han query is routed as Han by the search entry points and gets audio too.
  const han = /\p{Script=Han}/u.test(view.source);
  const [playbackState, setPlaybackState] = useState<PlaybackState>({ status: "idle" });
  return (
    <div className="min-w-0 space-y-5">
      <div className="grid min-w-0 gap-5 md:grid-cols-2">
        <section className="card min-w-0 p-5">
          <h2 className="mb-3 font-bold">{t("source")}</h2>
          <p className="hanzi wrap-anywhere text-2xl" lang="zh-Hans">
            {glyphHighlight(view.source, playbackState).map((glyph, i) => <span key={i} className="speech-glyph" data-active={glyph.active ? "true" : undefined}>{glyph.text}</span>)}
          </p>
          {view.hasKnownReadings && <p className="mt-3 text-sm text-muted"><TonePinyin text={view.pinyinLine} /></p>}
          {view.pinyinIncomplete && <p className="mt-2 text-xs font-semibold text-amber-800" role="status">{t("pinyinIncomplete")}</p>}
          {han && <div className="mt-4"><SpeakButton text={view.source} onPlaybackState={setPlaybackState} /></div>}
        </section>
        {((targetLang && view.gloss) || (targetLang && google)) && (
        <section className="card min-w-0 p-5">
          <h2 className="mb-3 font-bold">{t("target")}</h2>
          {targetLang && view.gloss ? (
            <>
              <p className="text-sm font-semibold text-muted">{t("wordByWord")}{view.partial ? ` · ${t("partial")}` : ""}</p>
              <p className="wrap-anywhere mt-2 leading-relaxed" lang={targetLang}>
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
          ) : null}
          {targetLang && google && (
            <div className="mt-4 border-t border-line pt-4">
              <p className="text-sm font-semibold text-muted">{t("googleTitle")}</p>
              <p className="wrap-anywhere mt-2 leading-relaxed" lang={targetLang}>{google.text}</p>
              <p className="mt-2 text-xs text-muted">{t("googleNote")}</p>
            </div>
          )}
        </section>
        )}
      </div>
      {view.hasKnownWords && (
        <section className="card min-w-0 p-5">
          <h2 className="mb-3 font-bold">{t("wordsInPhrase")}</h2>
          <ul className="divide-y divide-line">
            {view.tokens.filter((token) => token.word).map((token, i) => {
              const gloss = dictionaryGloss(targetLang ?? "", token.word!.meaningEn, token.word!.meaningVi);
              return <li key={`${token.word!.id}-${i}`} className="py-3 first:pt-0 last:pb-0">
                <Link href={wordHref(token.word!.simplified, token.word!.pinyinNumbered, token.word!.traditional)} prefetch={false} className="grid grid-cols-[minmax(4rem,max-content)_minmax(0,1fr)_auto] items-center gap-4 hover:bg-paper">
                  <span className="hanzi min-w-0 text-2xl font-medium text-ink [overflow-wrap:anywhere]">{token.text}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-brand"><TonePinyin text={token.word!.pinyin} /></span>
                    {gloss && <span className="dictionary-row-gloss block text-sm text-muted">{gloss}</span>}
                  </span>
                  <HskBadge level={token.word!.hskLevel} className="shrink-0" />
                </Link>
              </li>;
            })}
          </ul>
        </section>
      )}
      <p><Link href={browseHref} className="text-sm font-semibold text-brand underline underline-offset-4">{t("browseRelated")}</Link></p>
    </div>
  );
}
