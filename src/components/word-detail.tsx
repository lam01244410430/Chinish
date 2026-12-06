"use client";

import Link from "next/link";
import { Copy, Check } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { glyphHighlight, type PlaybackState } from "@/lib/speech";
import type { WordDetail as Detail, WordSenseDetail, WordSummary } from "@/server/types";
import { dictionaryGloss, dictionaryMeaningLanguage, filterLegacyMeanings, highlightWordInExample, wordCharacters } from "@/lib/dictionary";
import { HskBadge } from "./hsk-badge";
import { SaveButton } from "./save-button";
import { SpeakButton } from "./speak-button";
import { TonePinyin } from "./tone-pinyin";
import { HanziStroke } from "./hanzi-stroke";
import { WordRow } from "./word-row";

const POS_COLORS = ["bg-jade-soft text-jade-dark", "bg-brand-soft text-brand-dark", "bg-blue-50 text-blue-800", "bg-amber-50 text-amber-800"];

const POS_LABELS: Record<string, { vi: string; en: string; zh: string }> = {
  verb: { vi: "Động từ", en: "Verb", zh: "动词" },
  noun: { vi: "Danh từ", en: "Noun", zh: "名词" },
  adjective: { vi: "Tính từ", en: "Adjective", zh: "形容词" },
  adverb: { vi: "Trạng từ", en: "Adverb", zh: "副词" },
  pronoun: { vi: "Đại từ", en: "Pronoun", zh: "代词" },
  preposition: { vi: "Giới từ", en: "Preposition", zh: "介词" },
  conjunction: { vi: "Liên từ", en: "Conjunction", zh: "连词" },
  interjection: { vi: "Thán từ", en: "Interjection", zh: "感叹词" },
  "measure word": { vi: "Lượng từ", en: "Measure word", zh: "量词" },
  classifier: { vi: "Lượng từ", en: "Classifier", zh: "量词" },
  numeral: { vi: "Số từ", en: "Numeral", zh: "数词" },
};

function posLabel(pos: string, locale: string): string {
  const known = POS_LABELS[pos.toLowerCase()];
  if (!known) return pos;
  return locale === "vi" ? known.vi : locale === "zh" ? known.zh : known.en;
}

type ExampleDTO = Detail["examples"][number];

function ExampleBlock({ example, word, locale }: { example: ExampleDTO; word: Detail; locale: string }) {
  const parts = highlightWordInExample(example.textZh, word.simplified, word.traditional);
  const translation = dictionaryGloss(locale, example.translationEn, example.translationVi);
  const translationLanguage = dictionaryMeaningLanguage(locale);
  const [playbackState, setPlaybackState] = useState<PlaybackState>({ status: "idle" });
  let offset = 0;
  const highlightedParts = parts.map((part, i) => {
    const partOffset = offset;
    offset += part.text.length;
    const state = playbackState.status === "playing" && playbackState.range
      ? { status: "playing" as const, range: { start: playbackState.range.start - partOffset, end: playbackState.range.end - partOffset } }
      : playbackState;
    const glyphs = glyphHighlight(part.text, state).map((glyph, j) =>
      <span key={j} className="speech-glyph" data-active={glyph.active ? "true" : undefined}>{glyph.text}</span>,
    );
    return part.highlighted
      ? <mark key={i} className="rounded bg-brand-soft font-bold text-brand-dark">{glyphs}</mark>
      : <span key={i}>{glyphs}</span>;
  });
  return (
    <div className="rounded-xl border border-line bg-jade-soft p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="hanzi wrap-anywhere max-w-[75ch] text-xl" lang="zh-Hans">
          {highlightedParts}
        </p>
        <SpeakButton text={example.textZh} onPlaybackState={setPlaybackState} />
      </div>
      {example.pinyin && <p className="mt-2"><TonePinyin text={example.pinyin} /></p>}
      {translation && <p className={`wrap-anywhere mt-3 max-w-[75ch] ${translationLanguage === "vi" ? "font-semibold" : "text-muted"}`} lang={translationLanguage ?? undefined}>{translation}</p>}
      <p className="wrap-anywhere mt-3 max-w-[75ch] text-xs text-muted">{example.source}{example.sourceRef ? ` · ${example.sourceRef}` : ""}</p>
    </div>
  );
}

export function WordDetail({ word, characters, related, alternates, sameSpelling, saved, signedIn, contributions }: {
  word: Detail; characters: WordSummary[]; related: WordSummary[]; alternates: WordSummary[]; sameSpelling: WordSummary[]; saved: boolean; signedIn: boolean;
  contributions?: ReactNode;
}) {
  const t = useTranslations("word");
  const locale = useLocale();
  const [traditional, setTraditional] = useState(false);
  const [headerPlayback, setHeaderPlayback] = useState<PlaybackState>({ status: "idle" });
  const [relationPlayback, setRelationPlayback] = useState<Record<string, PlaybackState>>({});
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const text = traditional ? word.traditional : word.simplified;
  const chars = wordCharacters(word, characters, traditional);
  const meaningLanguage = dictionaryMeaningLanguage(locale);
  const legacy = filterLegacyMeanings(word.senses, word.meaningVi, word.meaningEn);
  const legacyMeanings = meaningLanguage === "vi" ? legacy.vi : meaningLanguage === "en" ? legacy.en : [];
  const wordLevelExamples = word.examples.filter((e) => e.senseId == null);
  const examplesForSense = (senseId: string) => word.examples.filter((e) => e.senseId === senseId);
  const showExamplesCard = word.examples.length === 0 || wordLevelExamples.length > 0;
  // These are existing dictionary usage notes, displayed verbatim rather than inferred grammar.
  const selectedMeanings = meaningLanguage === "vi" ? word.meaningVi : meaningLanguage === "en" ? word.meaningEn : [];
  const grammarPattern = meaningLanguage === "en"
    ? /\bCL:|\bclassifier\b|\bused (?:as|with|to)\b|\busage\b/i
    : meaningLanguage === "vi"
      ? /lượng từ|(?:^|[\s(])dùng (?:như|với|để)\s|cách dùng/iu
      : null;
  const grammar = grammarPattern ? selectedMeanings.filter((s) => grammarPattern.test(s)) : [];

  // Curated senses grouped by POS, ordered by first sense ordinal; senses
  // without a POS go last with the legacy meanings.
  const senseGroups: { pos: string | null; senses: WordSenseDetail[] }[] = [];
  const visibleSenses = word.senses.filter((sense) =>
    dictionaryGloss(locale, sense.meaningEn, sense.meaningVi) !== null || examplesForSense(sense.id).length > 0,
  );
  for (const sense of visibleSenses) {
    const group = senseGroups.find((g) => g.pos === sense.pos);
    if (group) group.senses.push(sense);
    else senseGroups.push({ pos: sense.pos, senses: [sense] });
  }
  senseGroups.sort((a, b) => {
    if (a.pos == null) return 1;
    if (b.pos == null) return -1;
    return a.senses[0]!.ordinal - b.senses[0]!.ordinal;
  });
  const hasMeanings = word.senses.some((sense) => dictionaryGloss(locale, sense.meaningEn, sense.meaningVi) !== null) || legacyMeanings.length > 0;

  const sections: { id: string; label: string }[] = [
    { id: "meanings", label: t("meanings") },
    ...(alternates.length ? [{ id: "alternates", label: t("alternates") }] : []),
    ...(sameSpelling.length ? [{ id: "same-spelling", label: t("sameSpelling") }] : []),
    ...(showExamplesCard ? [{ id: "examples", label: t("examples") }] : []),
    ...(word.synonyms.length ? [{ id: "synonyms", label: t("synonyms") }] : []),
    ...(word.antonyms.length ? [{ id: "antonyms", label: t("antonyms") }] : []),
    { id: "characters", label: t("characters") },
    ...(grammar.length ? [{ id: "usage", label: t("usageNotes") }] : []),
    ...(related.length ? [{ id: "related", label: t("related") }] : []),
    ...(contributions ? [{ id: "contributions", label: t("contributions") }] : []),
  ];

  return (
    <div className="word-detail-grid">
      <nav className="word-detail-nav card flex flex-nowrap gap-2 overflow-x-auto p-2" aria-label={t("jumpTo")}>
        {sections.map((s) => <a
          key={s.id}
          href={`#${s.id}`}
          className="flex min-h-11 shrink-0 items-center rounded-full border border-line bg-white px-3 text-sm font-semibold text-brand hover:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" })}
          onClick={(e) => {
            e.preventDefault();
            const id = s.id;
            const target = document.getElementById(id);
            if (!target) return;
            target.scrollIntoView({ block: "start" });
            target.focus({ preventScroll: true });
            if (location.hash !== `#${id}`) history.pushState(null, "", `#${id}`);
          }}
        >{s.label}</a>)}
      </nav>
      <div className="word-detail-main flex min-w-0 flex-col gap-5">
      <section className="card flex flex-wrap items-center gap-5 p-4 sm:p-6">
        <h1 className="hanzi flex flex-wrap gap-1 text-4xl font-medium leading-none sm:text-5xl lg:text-6xl" lang={traditional ? "zh-Hant" : "zh-Hans"}>
          {glyphHighlight(text, headerPlayback).map((glyph, i) => (
            <span key={i} className="practice-square flex h-14 w-14 items-center justify-center border border-line sm:h-16 sm:w-16 lg:h-20 lg:w-20">
              <span className="speech-glyph" data-active={glyph.active ? "true" : undefined}>{glyph.text}</span>
            </span>
          ))}
        </h1>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <div className="wrap-anywhere text-2xl font-semibold" data-testid="pinyin">
              <TonePinyin text={word.pinyin} />
            </div>
            {word.hanViet !== null && (
              <span
                className="inline-block rounded-full bg-brand-soft px-2 py-1 text-sm font-bold text-brand-dark"
                data-testid="hanviet"
                lang="vi"
                role="group"
                aria-label={t("hanVietLabel")}
              >[{word.hanViet.toLocaleUpperCase("vi")}]</span>
            )}
          </div>
          <SpeakButton text={text} onPlaybackState={setHeaderPlayback} />
          <div className="flex flex-wrap gap-2">
            <HskBadge level={word.hskLevel} />
            {word.pos.map((pos, i) => <span key={pos} className={`rounded-full px-2 py-1 text-xs font-semibold ${POS_COLORS[i % POS_COLORS.length]}`}>{posLabel(pos, locale)}</span>)}
          </div>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2">
          <SaveButton wordId={word.id} initialSaved={saved} signedIn={signedIn} />
          <button type="button" className="btn btn-ghost min-h-11" onClick={async () => {
            try { await navigator.clipboard.writeText(text); setCopied(true); setCopyError(false); }
            catch { setCopyError(true); }
          }}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? t("copied") : t("copy")}</button>
          {word.traditional !== word.simplified && <button type="button" className="btn btn-ghost min-h-11" aria-pressed={traditional} onClick={() => setTraditional(!traditional)}>{traditional ? t("simplified") : t("traditional")}</button>}
          {copyError && <span role="status" className="text-sm text-brand-dark">{t("copyError")}</span>}
        </div>
      </section>

      {alternates.length > 0 && (
        <section id="alternates" tabIndex={-1} className="space-y-2" aria-label={t("alternates")}>
          <h2 className="font-bold">{t("alternates")}</h2>
          <ul className="card divide-y divide-line">{alternates.map((w) => <li key={w.id}><WordRow word={w} locale={locale} prefetch={false} /></li>)}</ul>
        </section>
      )}

      {sameSpelling.length > 0 && (
        <section id="same-spelling" tabIndex={-1} className="space-y-2" aria-label={t("sameSpelling")}>
          <h2 className="font-bold">{t("sameSpelling")}</h2>
          <ul className="card divide-y divide-line">{sameSpelling.map((w) => <li key={w.id}><WordRow word={w} locale={locale} prefetch={false} showTraditional /></li>)}</ul>
        </section>
      )}

      <section id="meanings" tabIndex={-1} className="card space-y-5 p-4 sm:p-6" aria-label={t("meanings")}>
        <h2 className="font-bold">{t("meanings")}</h2>
        {!hasMeanings && <p className="text-sm text-muted">{t("noMeanings")}</p>}
        {senseGroups.map((group) => (
          <div key={group.pos ?? "unassigned"}>
            <h3 className="mb-3 font-bold text-brand-dark">{group.pos == null ? t("unassigned") : posLabel(group.pos, locale)}</h3>
            <ol className="space-y-4">
              {group.senses.map((sense, i) => (
                <li key={sense.id} className="flex items-baseline gap-3">
                  <span className="font-bold text-brand-dark">{i + 1}.</span>
                  <div className="min-w-0 flex-1 space-y-1">
                    {dictionaryGloss(locale, sense.meaningEn, sense.meaningVi) && (
                      <p lang={meaningLanguage ?? undefined} className="wrap-anywhere max-w-[75ch] font-semibold">
                        <span className="mr-2 text-xs font-semibold text-muted">{t(meaningLanguage === "vi" ? "meaningVi" : "meaningEn")}</span>
                        {dictionaryGloss(locale, sense.meaningEn, sense.meaningVi)}
                      </p>
                    )}
                    <p className="wrap-anywhere max-w-[75ch] text-xs text-muted">{sense.source}{sense.sourceRef ? ` · ${sense.sourceRef}` : ""}</p>
                    {examplesForSense(sense.id).map((example) => <ExampleBlock key={example.id} example={example} word={word} locale={locale} />)}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        ))}
        {legacyMeanings.length > 0 && (
          <div>
            <h3 className="mb-3 font-bold text-brand-dark">{word.senses.length > 0 ? t("legacyMeanings") : t("unassigned")}</h3>
            <p className="mb-2 text-sm font-semibold text-muted">{t(meaningLanguage === "vi" ? "meaningVi" : "meaningEn")}</p>
            <ol className="space-y-3" lang={meaningLanguage ?? undefined}>{legacyMeanings.map((sense, i) => <li key={i} className="flex items-baseline gap-3">
              <span className="font-bold text-brand-dark">{i + 1}.</span>
              <span className={`wrap-anywhere max-w-[75ch] ${i === 0 ? "font-semibold" : "text-muted"}`}>{sense}</span>
            </li>)}</ol>
          </div>
        )}
      </section>

      {showExamplesCard && (
        <section id="examples" tabIndex={-1} className="card space-y-4 p-4 sm:p-6" aria-label={t("examples")}>
          <h2 className="font-bold">{t("examples")}</h2>
          {word.examples.length === 0
            ? <p className="py-6 text-center text-muted">{t("noExamples")}</p>
            : <ul className="space-y-4">{wordLevelExamples.map((example) => <li key={example.id}><ExampleBlock example={example} word={word} locale={locale} /></li>)}</ul>}
        </section>
      )}

      {word.synonyms.length > 0 && (
        <section id="synonyms" tabIndex={-1} className="card space-y-3 p-4 sm:p-6" aria-label={t("synonyms")}>
          <h2 className="font-bold">{t("synonyms")}</h2>
          <ul className="divide-y divide-line">
            {word.synonyms.map((rel) => {
              const gloss = dictionaryGloss(locale, rel.word.meaningEn, rel.word.meaningVi);
              const playbackKey = `synonym:${rel.word.id}`;
              return (
              <li key={rel.word.id} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
                <Link href={`/dictionary/${rel.word.id}`} prefetch={false} className="hanzi min-w-16 text-2xl font-medium text-brand-dark underline underline-offset-4">
                  {glyphHighlight(rel.word.simplified, relationPlayback[playbackKey] ?? { status: "idle" }).map((glyph, i) => <span key={i} className="speech-glyph" data-active={glyph.active ? "true" : undefined}>{glyph.text}</span>)}
                </Link>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-brand"><TonePinyin text={rel.word.pinyin} /></span>
                  {gloss && <span className="block truncate text-sm text-muted">{gloss}</span>}
                  <span className="wrap-anywhere block text-xs text-muted">{rel.source}{rel.sourceRef ? ` · ${rel.sourceRef}` : ""}</span>
                </span>
                <HskBadge level={rel.word.hskLevel} />
                <SpeakButton text={rel.word.simplified} onPlaybackState={(state) => setRelationPlayback((states) => ({ ...states, [playbackKey]: state }))} />
              </li>
              );
            })}
          </ul>
        </section>
      )}

      {word.antonyms.length > 0 && (
        <section id="antonyms" tabIndex={-1} className="card space-y-3 p-4 sm:p-6" aria-label={t("antonyms")}>
          <h2 className="font-bold">{t("antonyms")}</h2>
          <ul className="divide-y divide-line">
            {word.antonyms.map((rel) => {
              const gloss = dictionaryGloss(locale, rel.word.meaningEn, rel.word.meaningVi);
              const playbackKey = `antonym:${rel.word.id}`;
              return (
              <li key={rel.word.id} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
                <Link href={`/dictionary/${rel.word.id}`} prefetch={false} className="hanzi min-w-16 text-2xl font-medium text-brand-dark underline underline-offset-4">
                  {glyphHighlight(rel.word.simplified, relationPlayback[playbackKey] ?? { status: "idle" }).map((glyph, i) => <span key={i} className="speech-glyph" data-active={glyph.active ? "true" : undefined}>{glyph.text}</span>)}
                </Link>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-brand"><TonePinyin text={rel.word.pinyin} /></span>
                  {gloss && <span className="block truncate text-sm text-muted">{gloss}</span>}
                  <span className="wrap-anywhere block text-xs text-muted">{rel.source}{rel.sourceRef ? ` · ${rel.sourceRef}` : ""}</span>
                </span>
                <HskBadge level={rel.word.hskLevel} />
                <SpeakButton text={rel.word.simplified} onPlaybackState={(state) => setRelationPlayback((states) => ({ ...states, [playbackKey]: state }))} />
              </li>
              );
            })}
          </ul>
        </section>
      )}

      {grammar.length > 0 && (
        <section id="usage" tabIndex={-1} className="card p-4 sm:p-6" aria-label={t("usageNotes")}>
          <h2 className="mb-3 font-bold">{t("usageNotes")}</h2>
          <ul className="max-w-[75ch] list-inside list-disc space-y-3">{grammar.map((note, i) => <li key={i} className="wrap-anywhere">{note}</li>)}</ul>
        </section>
      )}

      {related.length > 0 && (
        <section id="related" tabIndex={-1} className="space-y-2" aria-label={t("related")}>
          <h2 className="font-bold">{t("related")}</h2>
          <ul className="card divide-y divide-line">{related.map((w) => <li key={w.id}><WordRow word={w} locale={locale} prefetch={false} /></li>)}</ul>
        </section>
      )}

      {contributions}
      <p className="wrap-anywhere max-w-[75ch] text-xs text-muted">
        {t("source")}
        {word.hanViet !== null && <span className="mt-1 block">{t("hanVietSource")}</span>}
      </p>
      </div>
      <section id="characters" tabIndex={-1} className="word-detail-side card space-y-4 p-4 sm:p-6" aria-label={t("characters")}>
        <h2 className="font-bold">{t("characters")}</h2>
        <div className="grid grid-cols-1 gap-5">
          {chars.map(({ char, entry, pinyin }, i) => (
            <div key={`${char}-${i}`} className="card flex flex-col items-center gap-3 p-5">
              {entry ? <Link href={`/dictionary/${entry.id}`} className="hanzi flex min-h-11 min-w-11 items-center justify-center text-3xl text-brand-dark underline underline-offset-4">{char}</Link> : <span className="hanzi text-3xl">{char}</span>}
              {pinyin && <TonePinyin text={pinyin} />}
              <HanziStroke char={char} showMetadata />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
