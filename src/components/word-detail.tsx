"use client";

import Link from "next/link";
import { Copy, Check } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import type { WordDetail as Detail, WordSummary } from "@/server/types";
import { hasHan } from "@/lib/pinyin";
import { HskBadge } from "./hsk-badge";
import { SaveButton } from "./save-button";
import { SpeakButton } from "./speak-button";
import { TonePinyin } from "./tone-pinyin";
import { HanziStroke } from "./hanzi-stroke";
import { WordRow } from "./word-row";

const POS_COLORS = ["bg-jade-soft text-jade-dark", "bg-brand-soft text-brand-dark", "bg-blue-50 text-blue-800", "bg-amber-50 text-amber-800"];

export function WordDetail({ word, characters, related, saved, signedIn }: {
  word: Detail; characters: WordSummary[]; related: WordSummary[]; saved: boolean; signedIn: boolean;
}) {
  const t = useTranslations("word");
  const locale = useLocale();
  const [tab, setTab] = useState("word");
  const [traditional, setTraditional] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const text = traditional ? word.traditional : word.simplified;
  const chars = [...word.simplified].filter(hasHan);
  const syllables = word.pinyin.split(/\s+/);
  // These are existing dictionary usage notes, displayed verbatim rather than inferred grammar.
  const grammar = [...word.meaningVi, ...word.meaningEn].filter((s) => /\bCL:|\bclassifier\b|\bused (?:as|with|to)\b|\busage\b/i.test(s));
  const tabs = ["word", "character", "sentence", ...(grammar.length ? ["grammar"] : [])];

  return (
    <>
      <section className="card flex flex-wrap items-center gap-5 p-5 sm:p-6">
        <h1 className="hanzi flex flex-wrap gap-1 text-5xl font-medium sm:text-6xl" lang={traditional ? "zh-Hant" : "zh-Hans"}>
          {[...text].map((char, i) => <span key={i} className="practice-square flex h-20 w-20 items-center justify-center border border-line">{char}</span>)}
        </h1>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="text-2xl font-semibold" data-testid="pinyin"><TonePinyin text={word.pinyin} /></div>
          <SpeakButton text={text} speedControl />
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

      <div role="tablist" aria-label={t("details")} className="flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map((name) => <button key={name} type="button" role="tab" id={`tab-${name}`} aria-selected={tab === name} aria-controls={`panel-${name}`} tabIndex={tab === name ? 0 : -1}
          onClick={() => setTab(name)} onKeyDown={(e) => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
            e.preventDefault();
            const next = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (tabs.indexOf(name) + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
            setTab(tabs[next]!);
            document.getElementById(`tab-${tabs[next]}`)?.focus();
          }} className={`shrink-0 border-b-2 px-4 py-3 font-semibold ${tab === name ? "border-brand text-brand-dark" : "border-transparent text-muted hover:text-ink"}`}>{t(`tab_${name}`)}</button>)}
      </div>

      {tabs.map((name) => <section key={name} role="tabpanel" id={`panel-${name}`} aria-labelledby={`tab-${name}`} hidden={tab !== name} tabIndex={0} className="space-y-5">
        {name === "word" && <>
          {word.meaningVi.length === 0 && locale === "vi" && <p className="text-sm text-muted">{t("noVi")}</p>}
          {(locale === "vi" ? ["vi", "en"] : ["en", "vi"]).map((lang) => {
            const meanings = lang === "vi" ? word.meaningVi : word.meaningEn;
            return meanings.length > 0 && <div key={lang} className="card p-5">
              <h2 className="mb-3 font-bold">{t(lang === "vi" ? "meaningVi" : "meaningEn")}</h2>
              <ol className="space-y-3" lang={lang}>{meanings.map((sense, i) => <li key={i} className="flex items-baseline gap-3">
                <span className="font-bold text-brand-dark">{i + 1}.</span>
                <div><span className={i === 0 ? "font-semibold" : "text-muted"}>{sense}</span>
                  {word.pos.length > 0 && <span className="ml-2 text-xs text-jade-dark">{word.pos.join(" · ")}</span>}</div>
              </li>)}</ol>
            </div>;
          })}
          {related.length > 0 && <div><h2 className="mb-2 font-bold">{t("related")}</h2><ul className="card divide-y divide-line">{related.map((w) => <li key={w.id}><WordRow word={w} locale={locale} /></li>)}</ul></div>}
        </>}
        {name === "character" && <div className="grid gap-5 sm:grid-cols-2">
          {chars.map((char, i) => {
            const entry = characters.find((w) => w.simplified === char) ?? (chars.length === 1 ? word : null);
            const pinyin = syllables.length === chars.length ? syllables[i]! : entry?.pinyin;
            return <div key={`${char}-${i}`} className="card flex flex-col items-center gap-3 p-5">
              {entry ? <Link href={`/dictionary/${entry.id}`} className="hanzi text-3xl text-brand-dark underline underline-offset-4">{char}</Link> : <span className="hanzi text-3xl">{char}</span>}
              {pinyin && <TonePinyin text={pinyin} />}
              <HanziStroke char={char} showMetadata />
            </div>;
          })}
        </div>}
        {name === "sentence" && (word.examples.length ? <ul className="space-y-4">
          {word.examples.map((example) => <li key={example.id} className="rounded-xl bg-jade-soft p-5">
            <div className="flex items-start justify-between gap-3"><p className="hanzi text-xl" lang="zh-Hans">{example.textZh}</p><SpeakButton text={example.textZh} speedControl /></div>
            {example.pinyin && <p className="mt-2"><TonePinyin text={example.pinyin} /></p>}
            {example.translationVi && <p className="mt-3 font-semibold" lang="vi">{example.translationVi}</p>}
            {example.translationEn && <p className="mt-1 text-muted" lang="en">{example.translationEn}</p>}
            <p className="mt-3 text-xs text-muted">{example.source}</p>
          </li>)}
        </ul> : <p className="py-10 text-center text-muted">{t("noExamples")}</p>)}
        {name === "grammar" && <ul className="card list-inside list-disc space-y-3 p-5">{grammar.map((note, i) => <li key={i}>{note}</li>)}</ul>}
      </section>)}
      <p className="text-xs text-muted">{t("source")}</p>
    </>
  );
}
