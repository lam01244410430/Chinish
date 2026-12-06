"use client";

import Link from "next/link";
import { Copy, Check, Languages } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { glyphHighlight, type PlaybackState } from "@/lib/speech";
import type { WordDetail as Detail, WordSenseDetail, WordSummary } from "@/server/types";
import { dictionaryGloss, dictionaryMeaningLanguage, filterLegacyMeanings, highlightWordInExample, wordCharacters } from "@/lib/dictionary";
import { HskBadge } from "./hsk-badge";
import { SaveButton } from "./save-button";
import { SpeakButton } from "./speak-button";
import { TonePinyin } from "./tone-pinyin";
import { HanziStroke } from "./hanzi-stroke";
import { WordRow } from "./word-row";
import GooeyNav from "./reactbits/gooey-nav";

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

function HanziTreeNodeView({ node, radicalLabel }: { node: NonNullable<Detail["trees"][number]["tree"]>; radicalLabel: string }) {
  const leaf = !node.children?.length;
  return (
    <div className="hanzi-tree-node flex min-w-0 flex-col items-center">
      {node.char && (
        <div className="relative flex flex-col items-center">
          {leaf && node.char !== "?"
            ? <Link href={`/dictionary?q=${encodeURIComponent(node.char)}`} className={`hanzi text-lg leading-none ${node.isRadical ? "rounded-full ring-2 ring-brand ring-offset-2 ring-offset-white" : ""}`} lang="zh-Hans">{node.char}</Link>
            : <span className={`hanzi text-lg leading-none ${node.isRadical ? "rounded-full ring-2 ring-brand ring-offset-2 ring-offset-white" : ""}`} lang="zh-Hans">{node.char}</span>}
          {node.hanViet && <span className="mt-1 whitespace-nowrap text-[10px] font-semibold text-muted" lang="vi">{node.hanViet.toLocaleUpperCase("vi")}</span>}
          {node.isRadical && <span data-testid="hanzi-tree-radical" className="absolute -right-3 -top-3 rounded-full bg-brand px-1.5 py-0.5 text-[9px] font-bold leading-none text-white">{radicalLabel}</span>}
        </div>
      )}
      {node.children && node.children.length > 0 && (
        <div className="hanzi-tree-children flex items-start justify-center">
          {node.children.map((child, index) => (
            <div key={`${child.char}-${index}`} className="hanzi-tree-child flex min-w-0 flex-col items-center">
              <HanziTreeNodeView node={child} radicalLabel={radicalLabel} />
            </div>
          ))}
        </div>
      )}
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
  const [activeSection, setActiveSection] = useState(0);
  const wordDetailGridRef = useRef<HTMLDivElement>(null);
  const stickyNavRef = useRef<HTMLDivElement>(null);
  const navScrollRef = useRef<HTMLDivElement>(null);
  const sectionsRef = useRef<{ id: string; label: string }[]>([]);
  const stickyOffsetRef = useRef(0);
  const scrollSpyPausedRef = useRef(false);
  const lastClickedSectionRef = useRef<number | null>(null);
  const userScrollIntentRef = useRef(false);
  const scrollEndHandlerRef = useRef<(() => void) | null>(null);
  const scrollEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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

  const sections = useMemo<{ id: string; label: string }[]>(() => [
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
  ], [alternates.length, sameSpelling.length, showExamplesCard, word.synonyms.length, word.antonyms.length, grammar.length, related.length, contributions, t]);

  useEffect(() => {
    sectionsRef.current = sections;
  }, [sections]);

  const updateActiveFromScroll = useCallback(() => {
    if (scrollSpyPausedRef.current) return;
    const main = wordDetailGridRef.current?.querySelector(".word-detail-main");
    const side = wordDetailGridRef.current?.querySelector(".word-detail-side");
    const sideBesideMain = main && side
      ? side.getBoundingClientRect().left >= main.getBoundingClientRect().right - 1
      : false;
    const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    const clickedIndex = lastClickedSectionRef.current;
    const clickedId = clickedIndex === null ? undefined : sectionsRef.current[clickedIndex]?.id;
    const clickedTop = clickedId ? document.getElementById(clickedId)?.getBoundingClientRect().top : undefined;
    if (atBottom && clickedIndex !== null && clickedTop !== undefined && clickedTop >= 0 && clickedTop <= window.innerHeight) {
      setActiveSection(clickedIndex);
      return;
    }
    if (window.scrollY <= 0) {
      setActiveSection(0);
      return;
    }
    if (atBottom) {
      const lastVisible = sectionsRef.current.reduce((last, { id }, index) => {
        const section = document.getElementById(id);
        if (sideBesideMain && section?.closest(".word-detail-side")) return last;
        return section && section.getBoundingClientRect().top < window.innerHeight ? index : last;
      }, 0);
      setActiveSection(lastVisible);
      return;
    }
    if (clickedIndex !== null && clickedTop !== undefined && clickedTop <= stickyOffsetRef.current + 1) {
      setActiveSection(clickedIndex);
      return;
    }
    const passed: { index: number; top: number }[] = [];
    sectionsRef.current.forEach(({ id }, index) => {
      const section = document.getElementById(id);
      if (!section) return;
      if (sideBesideMain && section.closest(".word-detail-side")) return;
      const top = section.getBoundingClientRect().top;
      if (top <= stickyOffsetRef.current + 1) passed.push({ index, top });
    });
    const closestPassed = passed.reduce<{ index: number; top: number } | null>(
      (closest, section) => !closest || section.top > closest.top ? section : closest,
      null,
    );
    setActiveSection(closestPassed?.index ?? 0);
  }, []);

  useEffect(() => {
    const grid = wordDetailGridRef.current;
    const stickyNav = stickyNavRef.current;
    if (!grid || !stickyNav) return;
    const header = document.querySelector<HTMLElement>("header.sticky");
    let scrollFrame = 0;
    const measure = () => {
      const headerHeight = header?.getBoundingClientRect().height ?? 0;
      const navHeight = stickyNav.querySelector("nav")?.getBoundingClientRect().height ?? stickyNav.getBoundingClientRect().height;
      stickyOffsetRef.current = headerHeight + navHeight;
      grid.style.setProperty("--word-detail-header-height", `${headerHeight}px`);
      grid.style.setProperty("--word-detail-nav-height", `${navHeight}px`);
      updateActiveFromScroll();
    };
    const onScroll = () => {
      if (scrollFrame) return;
      scrollFrame = window.requestAnimationFrame(() => {
        scrollFrame = 0;
        updateActiveFromScroll();
      });
    };
    const resizeObserver = new ResizeObserver(measure);
    if (header) resizeObserver.observe(header);
    resizeObserver.observe(stickyNav);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", onScroll, { passive: true });
    measure();
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", onScroll);
      if (scrollFrame) window.cancelAnimationFrame(scrollFrame);
    };
  }, [updateActiveFromScroll]);

  useEffect(() => {
    const syncHistory = () => {
      lastClickedSectionRef.current = null;
      const previousHandler = scrollEndHandlerRef.current;
      if (previousHandler) window.removeEventListener("scrollend", previousHandler);
      scrollEndHandlerRef.current = null;
      if (scrollEndTimerRef.current) clearTimeout(scrollEndTimerRef.current);
      scrollEndTimerRef.current = null;
      scrollSpyPausedRef.current = false;
      const id = window.location.hash.slice(1);
      const index = sectionsRef.current.findIndex((section) => section.id === id);
      if (index >= 0) {
        lastClickedSectionRef.current = index;
        setActiveSection(index);
        document.getElementById(id)?.scrollIntoView({ block: "start", behavior: "auto" });
      } else {
        updateActiveFromScroll();
      }
    };
    syncHistory();
    window.addEventListener("popstate", syncHistory);
    window.addEventListener("hashchange", syncHistory);
    return () => {
      window.removeEventListener("popstate", syncHistory);
      window.removeEventListener("hashchange", syncHistory);
      const previousHandler = scrollEndHandlerRef.current;
      if (previousHandler) window.removeEventListener("scrollend", previousHandler);
      if (scrollEndTimerRef.current) clearTimeout(scrollEndTimerRef.current);
    };
  }, [updateActiveFromScroll]);

  useEffect(() => {
    const markUserScrollIntent = () => {
      userScrollIntentRef.current = true;
      window.setTimeout(() => {
        userScrollIntentRef.current = false;
      }, 100);
    };
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY !== 0) markUserScrollIntent();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "].includes(event.key)) return;
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return;
      markUserScrollIntent();
    };
    const onScroll = () => {
      const userInitiated = userScrollIntentRef.current;
      userScrollIntentRef.current = false;
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      if (!atBottom && (userInitiated || !scrollSpyPausedRef.current)) lastClickedSectionRef.current = null;
    };
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchmove", markUserScrollIntent, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchmove", markUserScrollIntent);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const pauseScrollSpy = () => {
    scrollSpyPausedRef.current = true;
    const previousHandler = scrollEndHandlerRef.current;
    if (previousHandler) window.removeEventListener("scrollend", previousHandler);
    if (scrollEndTimerRef.current) clearTimeout(scrollEndTimerRef.current);
    const resume = () => {
      if (scrollEndHandlerRef.current !== resume) return;
      scrollEndHandlerRef.current = null;
      if (scrollEndTimerRef.current) clearTimeout(scrollEndTimerRef.current);
      scrollEndTimerRef.current = null;
      scrollSpyPausedRef.current = false;
      updateActiveFromScroll();
    };
    scrollEndHandlerRef.current = resume;
    window.addEventListener("scrollend", resume, { once: true });
    scrollEndTimerRef.current = setTimeout(resume, 1000);
    return resume;
  };

  const navigateToSection = (index: number) => {
    const section = sectionsRef.current[index];
    const target = section ? document.getElementById(section.id) : null;
    if (!section || !target) return;
    lastClickedSectionRef.current = index;
    const resume = pauseScrollSpy();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setActiveSection(index);
    target.scrollIntoView({ block: "start", behavior: reducedMotion ? "auto" : "smooth" });
    target.focus({ preventScroll: true });
    if (window.location.hash !== `#${section.id}`) window.history.pushState(null, "", `#${section.id}`);
    if (reducedMotion) window.requestAnimationFrame(resume);
  };

  const handleNavClickCapture = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[href^="#"]');
    if (!link) return;
    event.preventDefault();
    const id = link.getAttribute("href")?.slice(1);
    const index = sectionsRef.current.findIndex((section) => section.id === id);
    if (index === activeSection) navigateToSection(index);
  };

  const activeSectionId = sections[activeSection]?.id;
  useEffect(() => {
    if (!activeSectionId) return;
    const link = Array.from(navScrollRef.current?.querySelectorAll<HTMLAnchorElement>("a[href]") ?? [])
      .find((anchor) => anchor.getAttribute("href") === `#${activeSectionId}`);
    link?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeSectionId]);

  return (
    <div className="word-detail-grid" ref={wordDetailGridRef}>
      <div className="word-detail-main flex min-w-0 flex-col gap-5">
      <div className="word-detail-nav-sticky" ref={stickyNavRef}>
        <div className="word-detail-nav" ref={navScrollRef} onClickCapture={handleNavClickCapture}>
          <GooeyNav
            ariaLabel={t("jumpTo")}
            items={sections.map(({ id, label }) => ({ label, href: `#${id}` }))}
            activeIndex={activeSection}
            onChange={(index) => navigateToSection(index)}
            theme="light"
            color="#d9363e"
            activeTextColor="#fff"
            size="sm"
            className="word-detail-nav-gooey"
          />
        </div>
      </div>
      <section className="card space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 min-[360px]:flex-nowrap">
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
            <h1 className="hanzi wrap-anywhere text-4xl font-medium leading-none sm:text-5xl lg:text-6xl" lang={traditional ? "zh-Hant" : "zh-Hans"}>
              {glyphHighlight(text, headerPlayback).map((glyph, i) => (
                <span key={i} className="speech-glyph" data-active={glyph.active ? "true" : undefined}>{glyph.text}</span>
              ))}
            </h1>
            {word.traditional !== word.simplified && (
              <span data-testid="traditional-word" className="hanzi wrap-anywhere text-2xl text-muted sm:text-3xl" lang={traditional ? "zh-Hans" : "zh-Hant"}>
                {traditional ? word.simplified : word.traditional}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <SpeakButton text={text} size={18} className="h-9 min-w-9 w-9 p-0" onPlaybackState={setHeaderPlayback} />
            <SaveButton wordId={word.id} initialSaved={saved} signedIn={signedIn} compact />
            <button type="button" aria-label={copied ? t("copied") : t("copy")} title={copied ? t("copied") : t("copy")} className="btn btn-ghost h-9 min-h-9 w-9 p-0" onClick={async () => {
              try { await navigator.clipboard.writeText(text); setCopied(true); setCopyError(false); }
              catch { setCopyError(true); }
            }}>{copied ? <Check size={16} /> : <Copy size={16} />}<span className="sr-only">{copied ? t("copied") : t("copy")}</span></button>
            {word.traditional !== word.simplified && (
              <button type="button" className="btn btn-ghost h-9 min-h-9 gap-1 px-2 py-1 text-xs" aria-label={traditional ? t("simplified") : t("traditional")} title={traditional ? t("simplified") : t("traditional")} aria-pressed={traditional} onClick={() => setTraditional(!traditional)}>
                <Languages size={14} /><span>{traditional ? t("simplified") : t("traditional")}</span>
              </button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-lg font-semibold sm:text-2xl">
          <span aria-hidden="true">[</span><span data-testid="pinyin"><TonePinyin text={word.pinyin} /></span><span aria-hidden="true">]</span>
          {word.hanViet !== null && (
            <span className="inline-block rounded-full bg-brand-soft px-2 py-1 text-sm font-bold text-brand-dark"
              data-testid="hanviet" lang="vi" role="group" aria-label={t("hanVietLabel")}>
              [{word.hanViet.toLocaleUpperCase("vi")}]
            </span>
          )}
        </div>
        {word.trees.length > 0 && (
          <div className="min-w-0 border-t border-line pt-3">
            <p className="text-xs text-muted">
              <span className="font-semibold text-ink">{t("radicals")}:</span>{" "}
              {word.trees.flatMap(({ radical }) => radical ? [radical] : []).map((radical, index) => (
                <span key={`${radical.char}-${index}`}>{index > 0 ? ", " : ""}<span className="hanzi" lang="zh-Hans">{radical.char}</span>{radical.hanViet && ` ${radical.hanViet.toLocaleUpperCase("vi")}`}</span>
              ))}
            </p>
            <div className="hanzi-tree-scroller mt-3 flex min-w-0 flex-wrap items-start gap-6">
              {word.trees.map(({ char, tree }, index) => tree
                ? <HanziTreeNodeView key={`${char}-${index}`} node={tree} radicalLabel={t("radicalMark")} />
                : <span key={`${char}-${index}`} className="hanzi text-lg">{char}</span>)}
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <span className="text-xs font-semibold text-muted">{t("level")}:</span>
          <HskBadge level={word.hskLevel} />
          {word.pos.map((pos, i) => <span key={pos} className={`rounded-full px-2 py-1 text-xs font-semibold ${POS_COLORS[i % POS_COLORS.length]}`}>{posLabel(pos, locale)}</span>)}
        </div>
        {copyError && <span role="status" className="text-sm text-brand-dark">{t("copyError")}</span>}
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
            {group.pos !== null && <h3 className="mb-3 font-bold text-brand-dark">{posLabel(group.pos, locale)}</h3>}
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
        {word.trees.some(({ tree }) => tree !== null) && <span className="mt-1 block">{t("hanziTreeSource")}</span>}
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
