"use client";

import Link from "next/link";
import { Copy, Check } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import type { WordDetail as Detail, WordSenseDetail, WordSummary } from "@/server/types";
import { filterLegacyMeanings, highlightWordInExample, wordCharacters } from "@/lib/dictionary";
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

function ExampleBlock({ example, word }: { example: ExampleDTO; word: Detail }) {
  const parts = highlightWordInExample(example.textZh, word.simplified, word.traditional);
  return (
    <div className="rounded-xl border border-line bg-jade-soft p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="hanzi text-xl break-words" lang="zh-Hans">
          {parts.map((part, i) => part.highlighted
            ? <mark key={i} className="rounded bg-brand-soft font-bold text-brand-dark">{part.text}</mark>
            : <span key={i}>{part.text}</span>)}
        </p>
        <SpeakButton text={example.textZh} />
      </div>
      {example.pinyin && <p className="mt-2"><TonePinyin text={example.pinyin} /></p>}
      {example.translationVi && <p className="mt-3 font-semibold break-words" lang="vi">{example.translationVi}</p>}
      {example.translationEn && <p className="mt-1 break-words text-muted" lang="en">{example.translationEn}</p>}
      <p className="mt-3 text-xs break-words text-muted">{example.source}{example.sourceRef ? ` · ${example.sourceRef}` : ""}</p>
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
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const text = traditional ? word.traditional : word.simplified;
  const chars = wordCharacters(word, characters, traditional);
  // These are existing dictionary usage notes, displayed verbatim rather than inferred grammar.
  const grammar = [...word.meaningVi, ...word.meaningEn].filter((s) => /\bCL:|\bclassifier\b|\bused (?:as|with|to)\b|\busage\b/i.test(s));

  // Curated senses grouped by POS, ordered by first sense ordinal; senses
  // without a POS go last with the legacy meanings.
  const senseGroups: { pos: string | null; senses: WordSenseDetail[] }[] = [];
  for (const sense of word.senses) {
    const group = senseGroups.find((g) => g.pos === sense.pos);
    if (group) group.senses.push(sense);
    else senseGroups.push({ pos: sense.pos, senses: [sense] });
  }
  senseGroups.sort((a, b) => {
    if (a.pos == null) return 1;
    if (b.pos == null) return -1;
    return a.senses[0]!.ordinal - b.senses[0]!.ordinal;
  });
  const { vi: legacyVi, en: legacyEn } = filterLegacyMeanings(word.senses, word.meaningVi, word.meaningEn);
  const hasMeanings = word.senses.length > 0 || legacyVi.length > 0 || legacyEn.length > 0;

  const wordLevelExamples = word.examples.filter((e) => e.senseId == null);
  const examplesForSense = (senseId: string) => word.examples.filter((e) => e.senseId === senseId);
  const showExamplesCard = word.examples.length === 0 || wordLevelExamples.length > 0;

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

  const langOrder = locale === "vi" ? (["vi", "en"] as const) : (["en", "vi"] as const);

  return (
    <div className="flex flex-col gap-5">
      <section className="card flex flex-wrap items-center gap-5 p-4 sm:p-6">
        <h1 className="hanzi flex flex-wrap gap-1 text-5xl font-medium sm:text-6xl" lang={traditional ? "zh-Hant" : "zh-Hans"}>
          {[...text].map((char, i) => <span key={i} className="practice-square flex h-20 w-20 items-center justify-center border border-line">{char}</span>)}
        </h1>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="text-2xl font-semibold" data-testid="pinyin"><TonePinyin text={word.pinyin} /></div>
          <SpeakButton text={text} />
          <div className="flex flex-wrap gap-2">
            {word.hskLevel != null ? <HskBadge level={word.hskLevel} /> : <span className="text-sm text-muted">{t("notHsk")}</span>}
            {word.pos.map((pos, i) => <span key={pos} className={`rounded-full px-2 py-1 text-xs font-semibold ${POS_COLORS[i % POS_COLORS.length]}`}>{pos}</span>)}
          </div>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2">
          <SaveButton wordId={word.id} initialSaved={saved} signedIn={signedIn} />
          <button type="button" className="btn btn-ghost" onClick={async () => {
            try { await navigator.clipboard.writeText(text); setCopied(true); setCopyError(false); }
            catch { setCopyError(true); }
          }}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? t("copied") : t("copy")}</button>
          {word.traditional !== word.simplified && <button type="button" className="btn btn-ghost" aria-pressed={traditional} onClick={() => setTraditional(!traditional)}>{traditional ? t("simplified") : t("traditional")}</button>}
          {copyError && <span role="status" className="text-sm text-brand-dark">{t("copyError")}</span>}
        </div>
      </section>

      <nav className="flex flex-wrap gap-2" aria-label={t("jumpTo")}>
        {sections.map((s) => <a key={s.id} href={`#${s.id}`} className="rounded-full border border-line bg-white px-3 py-1.5 text-sm font-semibold text-brand hover:border-brand">{s.label}</a>)}
      </nav>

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
        {word.meaningVi.length === 0 && locale === "vi" && word.senses.length === 0 && <p className="text-sm text-muted">{t("noVi")}</p>}
        {senseGroups.map((group) => (
          <div key={group.pos ?? "unassigned"}>
            <h3 className="mb-3 font-bold text-brand-dark">{group.pos == null ? t("unassigned") : posLabel(group.pos, locale)}</h3>
            <ol className="space-y-4">
              {group.senses.map((sense, i) => (
                <li key={sense.id} className="flex items-baseline gap-3">
                  <span className="font-bold text-brand-dark">{i + 1}.</span>
                  <div className="min-w-0 flex-1 space-y-1">
                    {langOrder.map((lang) => {
                      const value = lang === "vi" ? sense.meaningVi : sense.meaningEn;
                      return value ? <p key={lang} lang={lang} className={`break-words ${lang === (locale === "vi" ? "vi" : "en") ? "font-semibold" : "text-muted"}`}>
                        <span className="mr-2 text-xs font-semibold text-muted">{t(lang === "vi" ? "meaningVi" : "meaningEn")}</span>{value}</p> : null;
                    })}
                    <p className="text-xs text-muted">{sense.source}{sense.sourceRef ? ` · ${sense.sourceRef}` : ""}</p>
                    {examplesForSense(sense.id).map((example) => <ExampleBlock key={example.id} example={example} word={word} />)}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        ))}
        {(legacyVi.length > 0 || legacyEn.length > 0) && (
          <div>
            <h3 className="mb-3 font-bold text-brand-dark">{word.senses.length > 0 ? t("legacyMeanings") : t("unassigned")}</h3>
            {langOrder.map((lang) => {
              const meanings = lang === "vi" ? legacyVi : legacyEn;
              return meanings.length > 0 && (
                <div key={lang} className="mb-3 last:mb-0">
                  <p className="mb-2 text-sm font-semibold text-muted">{t(lang === "vi" ? "meaningVi" : "meaningEn")}</p>
                  <ol className="space-y-3" lang={lang}>{meanings.map((sense, i) => <li key={i} className="flex items-baseline gap-3">
                    <span className="font-bold text-brand-dark">{i + 1}.</span>
                    <span className={i === 0 ? "font-semibold break-words" : "break-words text-muted"}>{sense}</span>
                  </li>)}</ol>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {showExamplesCard && (
        <section id="examples" tabIndex={-1} className="card space-y-4 p-4 sm:p-6" aria-label={t("examples")}>
          <h2 className="font-bold">{t("examples")}</h2>
          {word.examples.length === 0
            ? <p className="py-6 text-center text-muted">{t("noExamples")}</p>
            : <ul className="space-y-4">{wordLevelExamples.map((example) => <li key={example.id}><ExampleBlock example={example} word={word} /></li>)}</ul>}
        </section>
      )}

      {word.synonyms.length > 0 && (
        <section id="synonyms" tabIndex={-1} className="card space-y-3 p-4 sm:p-6" aria-label={t("synonyms")}>
          <h2 className="font-bold">{t("synonyms")}</h2>
          <ul className="divide-y divide-line">
            {word.synonyms.map((rel) => (
              <li key={rel.word.id} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
                <Link href={`/dictionary/${rel.word.id}`} prefetch={false} className="hanzi min-w-16 text-2xl font-medium text-brand-dark underline underline-offset-4">{rel.word.simplified}</Link>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-brand"><TonePinyin text={rel.word.pinyin} /></span>
                  <span className="block truncate text-sm text-muted">{(() => {
                    const primary = locale === "vi" ? rel.word.meaningVi : rel.word.meaningEn;
                    const fallback = locale === "vi" ? rel.word.meaningEn : rel.word.meaningVi;
                    return primary ?? (<>{fallback ?? ""}{fallback != null && <span className="ml-1 rounded bg-paper px-1 text-xs font-semibold">{locale === "vi" ? "EN" : "VI"}</span>}</>);
                  })()}</span>
                  <span className="block text-xs text-muted">{rel.source}{rel.sourceRef ? ` · ${rel.sourceRef}` : ""}</span>
                </span>
                <HskBadge level={rel.word.hskLevel} />
                <SpeakButton text={rel.word.simplified} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {word.antonyms.length > 0 && (
        <section id="antonyms" tabIndex={-1} className="card space-y-3 p-4 sm:p-6" aria-label={t("antonyms")}>
          <h2 className="font-bold">{t("antonyms")}</h2>
          <ul className="divide-y divide-line">
            {word.antonyms.map((rel) => (
              <li key={rel.word.id} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
                <Link href={`/dictionary/${rel.word.id}`} prefetch={false} className="hanzi min-w-16 text-2xl font-medium text-brand-dark underline underline-offset-4">{rel.word.simplified}</Link>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-brand"><TonePinyin text={rel.word.pinyin} /></span>
                  <span className="block truncate text-sm text-muted">{(() => {
                    const primary = locale === "vi" ? rel.word.meaningVi : rel.word.meaningEn;
                    const fallback = locale === "vi" ? rel.word.meaningEn : rel.word.meaningVi;
                    return primary ?? (<>{fallback ?? ""}{fallback != null && <span className="ml-1 rounded bg-paper px-1 text-xs font-semibold">{locale === "vi" ? "EN" : "VI"}</span>}</>);
                  })()}</span>
                  <span className="block text-xs text-muted">{rel.source}{rel.sourceRef ? ` · ${rel.sourceRef}` : ""}</span>
                </span>
                <HskBadge level={rel.word.hskLevel} />
                <SpeakButton text={rel.word.simplified} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section id="characters" tabIndex={-1} className="card space-y-4 p-4 sm:p-6" aria-label={t("characters")}>
        <h2 className="font-bold">{t("characters")}</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          {chars.map(({ char, entry, pinyin }, i) => (
            <div key={`${char}-${i}`} className="card flex flex-col items-center gap-3 p-5">
              {entry ? <Link href={`/dictionary/${entry.id}`} className="hanzi text-3xl text-brand-dark underline underline-offset-4">{char}</Link> : <span className="hanzi text-3xl">{char}</span>}
              {pinyin && <TonePinyin text={pinyin} />}
              <HanziStroke char={char} showMetadata />
            </div>
          ))}
        </div>
      </section>

      {grammar.length > 0 && (
        <section id="usage" tabIndex={-1} className="card p-4 sm:p-6" aria-label={t("usageNotes")}>
          <h2 className="mb-3 font-bold">{t("usageNotes")}</h2>
          <ul className="list-inside list-disc space-y-3">{grammar.map((note, i) => <li key={i} className="break-words">{note}</li>)}</ul>
        </section>
      )}

      {related.length > 0 && (
        <section id="related" tabIndex={-1} className="space-y-2" aria-label={t("related")}>
          <h2 className="font-bold">{t("related")}</h2>
          <ul className="card divide-y divide-line">{related.map((w) => <li key={w.id}><WordRow word={w} locale={locale} prefetch={false} /></li>)}</ul>
        </section>
      )}

      {contributions}
      <p className="text-xs text-muted">{t("source")}</p>
    </div>
  );
}
