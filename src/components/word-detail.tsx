"use client";

import Link from "next/link";
import { ChevronDown, Network, Triangle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { createContext, useCallback, useEffect, useId, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { glyphHighlight, type PlaybackState } from "@/lib/speech";
import type { WordDetail as Detail, WordSenseDetail, WordSummary } from "@/server/types";
import { assignExamplesToMeanings, dictionaryGloss, dictionaryMeaningLanguage, filterLegacyMeanings, highlightWordInExample, normalizeDisplayPinyin, wordCharacters } from "@/lib/dictionary";
import { browseTypeForPos, normalizeWordPos, posSectionId, posTranslationKey } from "@/lib/pos";
import type { BrowseWordType } from "@/lib/word-types";
import { isTatoebaSource } from "@/lib/tatoeba-display";
import { buildWordTocEntries, wordTocHref, type WordTocEntry } from "@/lib/word-toc";
import { wordHref } from "@/lib/word-url";
import { ChinishIcon } from "./chinish-icons";
import styles from "./word-detail.module.css";
import { HskBadge } from "./hsk-badge";
import { SaveButton } from "./save-button";
import { SpeakButton } from "./speak-button";
import { TonePinyin } from "./tone-pinyin";
import { HanziStroke } from "./hanzi-stroke";
import { WordRow } from "./word-row";
import GooeyNav from "./reactbits/gooey-nav";
import { TOCItems } from "./fumadocs/toc-block";
import { ScrollProgress } from "./magicui/scroll-progress";

type SectionCollapseContextValue = {
  isCollapsed: (id: string) => boolean;
  toggleSection: (id: string) => void;
};

export const WordDetailSectionCollapseContext = createContext<SectionCollapseContextValue | null>(null);

function useGooeyNavColors() {
  const [colors, setColors] = useState<{ brand?: string; white?: string }>({});
  useEffect(() => {
    const styles = getComputedStyle(document.documentElement);
    const brand = styles.getPropertyValue("--color-brand").trim();
    const white = styles.getPropertyValue("--color-white").trim();
    setColors({ brand: brand || undefined, white: white || undefined });
  }, []);
  return colors;
}

type ExampleDTO = Detail["examples"][number];
type WordTocLink = WordTocEntry & { href: string };
type WordSenseGroup = { pos: string | null; label?: string; senses: WordSenseDetail[] };
const qinqieGlosses = ["thân thiện", "ấm áp", "gần gũi", "quen thuộc"];
const qinqieExampleIds = ["432901", "810108", "832082"].map((id) => `tatoeba-${id}-64a74d3b06bb6bd3`);
const ruanGlosses = [
  "họ [Ruan3]",
  "nhà nước nhỏ trong thời Thương (1600-1046 TCN) nằm ở phía đông nam tỉnh Cam Túc ngày nay",
];

function matchesInOrder(actual: readonly string[], expected: readonly string[]) {
  return actual.length === expected.length && actual.every((value, index) => value === expected[index]);
}

const detailCard = `card ${styles.card} min-w-0 space-y-2 p-4 sm:p-5`;

type PosSenseGroup = WordSenseGroup & { pos: string };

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
      ? <span key={i} data-testid="example-word-highlight" className="font-bold text-brand">{glyphs}</span>
      : <span key={i}>{glyphs}</span>;
  });
  return (
    <div data-testid="dictionary-example" data-example-id={example.id.replace(/^tatoeba-/, "")} className="example-block min-w-0">
      <SpeakButton
        text={example.textZh}
        size={16}
        variant="pill"
        className="!h-8 !min-h-8 !w-8 !min-w-8 !rounded-none !bg-transparent !text-ink hover:!bg-transparent hover:!text-ink"
        onPlaybackState={setPlaybackState}
      />
      <p className="example-sentence hanzi wrap-anywhere min-w-0 max-w-[75ch] text-base font-medium text-ink" lang={example.textLanguage ?? "zh-Hans"}>
        {highlightedParts}
      </p>
      {example.pinyin && <p className="example-pinyin wrap-anywhere text-base text-[#475467]" lang="zh-Latn">{example.pinyin}</p>}
      {translation && <p className="example-translation wrap-anywhere max-w-[75ch] text-base font-normal text-ink" lang={translationLanguage ?? undefined}>{translation}</p>}
    </div>
  );
}

function HanziTreeNodeView({
  node,
  radicalLabel,
  atomicLabel,
  isCharacterLevel = false,
  childrenAreCharacters = false,
}: {
  node: NonNullable<Detail["tree"]>;
  radicalLabel: string;
  atomicLabel: string;
  isCharacterLevel?: boolean;
  childrenAreCharacters?: boolean;
}) {
  const leaf = !node.children?.length;
  const codePoint = node.char.codePointAt(0);
  const linkableLeaf = leaf
    && node.char !== "?"
    && codePoint !== undefined
    && (codePoint <= 0xffff || node.hasTreeEntry === true);
  return (
    <div className="hanzi-tree-node" data-char={node.char || undefined}>
      {node.char && (
        <div className="hanzi-tree-value">
          {linkableLeaf
            ? <Link href={`/dictionary?q=${encodeURIComponent(node.char)}`} className={`hanzi hanzi-tree-glyph ${node.isRadical ? "rounded-full ring-2 ring-brand ring-offset-2 ring-offset-white" : ""}`} lang="zh-Hans">{node.char}</Link>
            : <span className={`hanzi hanzi-tree-glyph ${node.isRadical ? "rounded-full ring-2 ring-brand ring-offset-2 ring-offset-white" : ""}`} lang="zh-Hans">{node.char}</span>}
          {node.hanViet && <span className="hanzi-tree-reading" lang="vi">{node.hanViet.toLocaleUpperCase("vi")}</span>}
          {node.isRadical && <span data-testid="hanzi-tree-radical" className="hanzi-tree-radical">{radicalLabel}</span>}
          {node.atomic && isCharacterLevel && <span data-testid="hanzi-tree-atomic" className="hanzi-tree-atomic">{atomicLabel}</span>}
        </div>
      )}
      {node.children && node.children.length > 0 && (
        <ul className="hanzi-tree-children">
          {node.children.map((child, index) => (
            <li key={`${child.char}-${index}`} className="hanzi-tree-child">
              <HanziTreeNodeView
                node={child}
                radicalLabel={radicalLabel}
                atomicLabel={atomicLabel}
                isCharacterLevel={childrenAreCharacters}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SectionHeading({ id, label, count, expanded, onToggle, action, anchorIds = [], hideSingleCount = false }: {
  id: string; label: string; count: number; expanded: boolean; onToggle: () => void; action?: ReactNode; anchorIds?: string[];
  /** Sense-count headings hide a lone "1" (Lam); other sections keep their total. */
  hideSingleCount?: boolean;
}) {
  const showCount = !(hideSingleCount && count <= 1);
  const t = useTranslations("word");
  return (
    <div className="flex min-w-0 items-center justify-between gap-3">
      <h2 aria-labelledby={showCount ? `${id}-label ${id}-count` : `${id}-label`} className="min-w-0 text-lg font-bold">
        <button
          type="button"
          className="relative flex min-h-11 min-w-0 items-center gap-2 text-left"
          aria-expanded={expanded}
          aria-controls={`${id}-content`}
          aria-label={expanded ? t("collapseSection") : t("expandSection")}
          title={expanded ? t("collapseSection") : t("expandSection")}
          onClick={onToggle}
        >
          {anchorIds.map((anchorId) => <span key={anchorId} id={anchorId} aria-hidden="true" className="absolute left-0 top-0 h-0 w-0 overflow-hidden" />)}
          <Triangle size={12} fill="currentColor" className={`shrink-0 text-brand transition-transform duration-200 ease-out ${expanded ? "rotate-180" : "-rotate-90"}`} />
          <span id={`${id}-label`} className="min-w-0">{label}</span>
          {showCount && <span id={`${id}-count`} className="rounded-full bg-paper px-2 py-0.5 text-xs font-semibold text-muted">{count}</span>}
        </button>
      </h2>
      <div className="flex shrink-0 items-center gap-2">
        {action}
      </div>
    </div>
  );
}

/**
 * One meaning block, Hanzii-style: numbered gloss line, then the child
 * lines (Chinese definition, example sentence, example pinyin, example
 * translation) under a vertical line that starts directly below the
 * number. Lines with no data are omitted. Only the first example shows
 * by default; the rest collapse behind a "Xem thêm" pill button
 * (Lam). Word-level examples (no gloss) render without the line.
 */
function MeaningLines({ examples, word, locale, glossRow, glossLanguage, description, definition, grammar, lined = false }: {
  examples: ExampleDTO[];
  word: Detail;
  locale: string;
  glossRow?: ReactNode;
  glossLanguage?: string;
  description?: string;
  definition?: string | null;
  grammar?: string | null;
  lined?: boolean;
}) {
  const t = useTranslations("word");
  const restId = useId();
  const [expanded, setExpanded] = useState(false);
  const [firstExample, ...restExamples] = examples;
  // "Xem thêm" pill below the examples, left-aligned like the unlock
  // pill in Lam's reference; becomes "Thu gọn" when expanded.
  const examplesToggle = restExamples.length > 0 ? (
    <button
      type="button"
      data-testid="examples-toggle"
      className="inline-flex min-h-9 shrink-0 items-center self-start rounded-full bg-paper px-4 py-1.5 text-sm font-semibold text-ink transition-colors hover:bg-line/60"
      aria-expanded={expanded}
      aria-controls={restId}
      onClick={() => setExpanded(!expanded)}
    >
      {expanded ? t("collapseExamples") : t("expandExamples")}
    </button>
  ) : null;
  const children = (
    <>
      {definition && <p lang="zh-Hans" className="wrap-anywhere">{definition}</p>}
      {firstExample && <ExampleBlock key={firstExample.id} example={firstExample} word={word} locale={locale} />}
      {restExamples.length > 0 && (
        <>
          <div id={restId} hidden={!expanded} className="space-y-3">
            {restExamples.map((example) => (
              <ExampleBlock key={example.id} example={example} word={word} locale={locale} />
            ))}
          </div>
          {examplesToggle}
        </>
      )}
    </>
  );
  const hasChildren = Boolean(definition) || examples.length > 0;
  return (
    <div>
      {glossRow && (
        <p lang={glossLanguage} title={description} data-meaning-gloss>
          {glossRow}
        </p>
      )}
      {grammar && (
        <p className={styles.grammarStructure} data-grammar-structure>
          {grammar.split(word.simplified).map((part, i, parts) => (
            <span key={i}>{part}{i < parts.length - 1 && <span className={styles.grammarHeadword} lang="zh-Hans">{word.simplified}</span>}</span>
          ))}
        </p>
      )}
      {hasChildren && (lined
        ? <div className={styles.meaningChildren} data-meaning-children>{children}</div>
        : <div className="space-y-3">{children}</div>)}
    </div>
  );
}

function CompoundReading({ pinyin }: { pinyin: string }) {
  const t = useTranslations("dictionaryWordUx");
  const id = useId();
  const line = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(false);
  const [open, setOpen] = useState(false);
  const reading = normalizeDisplayPinyin(pinyin);
  useEffect(() => {
    const element = line.current;
    if (!element) return;
    const measure = () => setOverflow(element.scrollWidth > element.clientWidth);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    measure();
    return () => observer.disconnect();
  }, [reading]);

  return (
    <div className="mb-1 text-sm">
      <span ref={line} className={styles.compoundReading} lang="zh-Latn"><TonePinyin text={reading} /></span>
      {overflow && (
        <>
          <button type="button" className="py-1 font-semibold underline" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
            {t("pinyin")}
          </button>
          <div id={id} hidden={!open} className="wrap-anywhere" lang="zh-Latn"><TonePinyin text={reading} /></div>
        </>
      )}
    </div>
  );
}

function WordMiniCard({ word, locale, query, playbackState, onPlaybackState }: {
  word: WordSummary; locale: string; query?: string; playbackState: PlaybackState; onPlaybackState: (state: PlaybackState) => void;
}) {
  const [unavailableMessage, setUnavailableMessage] = useState("");
  const parts = query ? highlightWordInExample(word.simplified, query, query) : [{ text: word.simplified, highlighted: false }];
  const gloss = dictionaryGloss(locale, word.meaningEn, word.meaningVi);
  let offset = 0;
  const highlightedParts = parts.map((part, index) => {
    const partOffset = offset;
    offset += part.text.length;
    const state = playbackState.status === "playing" && playbackState.range
      ? { status: "playing" as const, range: { start: playbackState.range.start - partOffset, end: playbackState.range.end - partOffset } }
      : playbackState;
    const glyphs = glyphHighlight(part.text, state).map((glyph, glyphIndex) =>
      <span key={glyphIndex} className="speech-glyph" data-active={glyph.active ? "true" : undefined}>{glyph.text}</span>,
    );
    return part.highlighted
      ? <span key={index} className="font-bold text-ink">{glyphs}</span>
      : <span key={index}>{glyphs}</span>;
  });
  return (
    <li className={`relative ${query ? styles.compound : "word-card-snap-item"}`}>
      {query && <CompoundReading pinyin={word.pinyin} />}
      <Link href={wordHref(word.simplified, word.pinyinNumbered, word.traditional)} prefetch={false} className={query
        ? "flex min-w-0 flex-col gap-1 hover:underline"
        : "flex h-full min-h-28 flex-col gap-1 rounded-xl border border-line bg-white p-3 transition hover:bg-paper"}>
        {!query && <span className="block pr-8 text-xs font-medium text-muted">{word.pinyin}</span>}
        <span className={`hanzi wrap-anywhere block text-xl font-medium text-ink ${query ? "pr-9" : ""}`} lang="zh-Hans">{highlightedParts}</span>
        {word.hanViet && <span data-testid="word-card-hanviet" className="wrap-anywhere block text-[10px] font-semibold text-muted">{word.hanViet.toLocaleUpperCase("vi")}</span>}
        {gloss && (
          <span className={query ? "wrap-anywhere block text-sm text-muted" : "dictionary-row-gloss mt-auto block text-xs text-muted"}>{gloss}</span>
        )}
        {unavailableMessage && <span data-testid="word-card-no-voice" className="block line-clamp-2 text-xs text-muted">{unavailableMessage}</span>}
      </Link>
      <span className="absolute right-2 top-2 z-10 inline-flex w-fit">
        <SpeakButton
          text={word.simplified}
          size={14}
          compact
          className="!h-7 !min-h-7 !w-7 !min-w-7"
          onPlaybackState={onPlaybackState}
          onPlaybackResult={(ok) => { if (ok) setUnavailableMessage(""); }}
          onUnavailable={setUnavailableMessage}
        />
      </span>
    </li>
  );
}

export function WordDetail({ word, characters, related, compounds, alternates, sameSpelling, saved, signedIn, contributions, canonicalHref }: {
  word: Detail; characters: WordSummary[]; related: WordSummary[]; compounds: WordSummary[]; alternates: WordSummary[]; sameSpelling: WordSummary[]; saved: boolean; signedIn: boolean;
  allowedBrowseTypes: BrowseWordType[];
  contributions?: ReactNode;
  /** Canonical word URL (bare primary, ?p=&t= specific) for share/login. */
  canonicalHref?: string;
}) {
  const t = useTranslations("word");
  const tDictionary = useTranslations("dictionary");
  const ux = useTranslations("dictionaryWordUx");
  const locale = useLocale();
  const navColors = useGooeyNavColors();
  const gooeyColorProps = navColors.brand && navColors.white
    ? { color: navColors.brand, activeTextColor: navColors.white }
    : {};
  const posLabel = (pos: string) => {
    const key = `pos.${posTranslationKey(pos)}`;
    return tDictionary.has(key) ? tDictionary(key) : pos;
  };
  const [headerPlayback, setHeaderPlayback] = useState<PlaybackState>({ status: "idle" });
  const [relationPlayback, setRelationPlayback] = useState<Record<string, PlaybackState>>({});
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const collapsedSectionsRef = useRef(collapsedSections);
  const [treeExpanded, setTreeExpanded] = useState(false);
  const [actionStatus, setActionStatus] = useState<{ text: string; error: boolean; key: number }>();
  const showActionStatus = (text: string, error: boolean) => setActionStatus({ text, error, key: Date.now() });
  useEffect(() => {
    if (!actionStatus) return;
    const timer = setTimeout(() => setActionStatus(undefined), 1800);
    return () => clearTimeout(timer);
  }, [actionStatus]);
  const copyText = async (text: string, link = false) => {
    try {
      await navigator.clipboard.writeText(text);
      showActionStatus(ux(link ? "linkCopied" : "copied"), false);
    } catch {
      showActionStatus(ux(link ? "shareFailed" : "copyFailed"), true);
    }
  };
  const shareWord = async () => {
    // Share the canonical URL, never the address bar as-is: it may carry
    // q/wordId/tracking params or a fragment that are not the word's address.
    const url = new URL(canonicalHref ?? wordHref(word.simplified, word.pinyinNumbered, word.traditional), window.location.origin).href;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: word.simplified, url });
        showActionStatus(ux("shared"), false);
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    await copyText(url, true);
  };
  const [activeSection, setActiveSection] = useState(0);
  const [initialPosition, setInitialPosition] = useState(true);
  const [characterSelection, setCharacterSelection] = useState({ wordId: word.id, index: 0 });
  const activeCharacterIndex = characterSelection.wordId === word.id ? characterSelection.index : 0;
  const wordDetailGridRef = useRef<HTMLDivElement>(null);
  const stickyNavRef = useRef<HTMLDivElement>(null);
  const navScrollRef = useRef<HTMLDivElement>(null);
  const sectionsRef = useRef<WordTocLink[]>([]);
  const stickyOffsetRef = useRef(0);
  const scrollSpyPausedRef = useRef(false);
  const observeSectionsRef = useRef<() => void>(() => {});
  const lastClickedSectionRef = useRef<number | null>(null);
  const userScrollIntentRef = useRef(false);
  const scrollEndHandlerRef = useRef<(() => void) | null>(null);
  const scrollEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const treeScrollerRef = useRef<HTMLDivElement | null>(null);
  const tree = word.tree;
  const treeCharacterCount = [...word.simplified].filter((char) => /\p{Script=Han}/u.test(char)).length;
  const radicals = word.radicals;
  const classifiers = word.classifiers ?? [];
  const simplifiedChars = wordCharacters(word, characters, false);
  const chars = [...simplifiedChars];
  const characterCardKey = ({ char, pinyin }: { char: string; pinyin?: string }) =>
    `${char}:${pinyin?.toLowerCase() ?? ""}`;
  const seenCharacterCards = new Set(simplifiedChars.map(characterCardKey));
  for (const [index, character] of wordCharacters(word, characters, true).entries()) {
    if (character.char === simplifiedChars[index]?.char) continue;
    const key = characterCardKey(character);
    if (seenCharacterCards.has(key)) continue;
    seenCharacterCards.add(key);
    chars.push(character);
  }
  const selectedCharacterIndex = Math.min(activeCharacterIndex, Math.max(chars.length - 1, 0));
  const selectedCharacter = chars[selectedCharacterIndex];
  const selectedRadical = selectedCharacter && word.characterRadicals?.[selectedCharacter.char];
  const meaningLanguage = dictionaryMeaningLanguage(locale);
  const legacy = filterLegacyMeanings(word.senses, word.meaningVi, word.meaningEn);
  const displayMeanings = word.displayMeanings ?? legacy;
  const sourceLegacyMeanings = meaningLanguage === "vi" ? legacy.vi : meaningLanguage === "en" ? legacy.en : [];
  const examplesForSense = (senseId: string) => word.examples.filter((e) => e.senseId === senseId);
  const unassignedExamples = word.examples.filter((e) => e.senseId == null);
  const qinqieExamples = meaningLanguage === "vi"
    && word.id === "64a74d3b06bb6bd3"
    && word.senses.length === 0
    && matchesInOrder(word.pos, ["Adj"])
    && matchesInOrder(word.meaningVi, qinqieGlosses)
    && word.examples.length === qinqieExampleIds.length
    // The approved order counts Chinese characters without the source space in 810108.
    ? qinqieExampleIds.flatMap((id) =>
      unassignedExamples.filter((example) => example.id === id && example.source === "tatoeba"))
    : [];
  const showQinqieGroup = qinqieExamples.length === qinqieExampleIds.length;
  const surnameReading = word.hanViet;
  const showRuanGroup = meaningLanguage === "vi"
    && word.id === "1e0381460675e2c0"
    && word.pinyinNumbered === "Ruan3"
    && word.senses.length === 0
    && word.pos.length === 0
    && word.examples.length === 0
    && surnameReading?.toLocaleLowerCase("vi") === "nguyễn"
    && matchesInOrder(word.meaningVi, ruanGlosses);
  const legacyMeanings = showQinqieGroup ? [sourceLegacyMeanings.join("; ")] : sourceLegacyMeanings;
  // These are existing dictionary usage notes, displayed verbatim rather than inferred grammar.
  const selectedMeanings = meaningLanguage ? displayMeanings[meaningLanguage] : [];
  const grammarPattern = meaningLanguage === "en"
    ? /\bCL:|\bclassifier\b|\bused (?:as|with|to)\b|\busage\b/i
    : meaningLanguage === "vi"
      ? /lượng từ|(?:^|[\s(])dùng (?:như|với|để)\s|cách dùng/iu
      : null;
  const grammar = grammarPattern ? selectedMeanings.filter((s) => grammarPattern.test(s)) : [];
  // Legacy usage notes are not structures; only classifier alias remains.
  const classifierPrefix = meaningLanguage === "vi" ? /^lượng từ\s*:/iu : /^CL\s*:/iu;
  // Classifier-only usage notes keep their old anchor inside the classifier card.
  const classifierNotes = classifiers.map(({ annotations }) =>
    annotations.find(({ language, text }) => language === meaningLanguage && classifierPrefix.test(text))
      ?.text.match(classifierPrefix)?.[0],
  );
  const classifierUsageAlias = grammar.length === 0 && classifierNotes.some(Boolean);
  const isCollapsed = (id: string) => Boolean(collapsedSections[id]);
  const updateSectionCollapsed = useCallback((id: string, collapsed: boolean) => {
    const next = { ...collapsedSectionsRef.current, [id]: collapsed };
    collapsedSectionsRef.current = next;
    setCollapsedSections(next);
  }, []);
  const toggleSection = (id: string) => updateSectionCollapsed(id, !collapsedSectionsRef.current[id]);
  const expandThenScroll = useCallback((id: string, scroll: () => void) => {
    if (!collapsedSectionsRef.current[id]) {
      scroll();
      return;
    }
    updateSectionCollapsed(id, false);
    window.requestAnimationFrame(() => window.requestAnimationFrame(scroll));
  }, [updateSectionCollapsed]);
  const relationPlaybackProps = (key: string) => ({
    playbackState: relationPlayback[key] ?? { status: "idle" as const },
    onPlaybackState: (state: PlaybackState) => setRelationPlayback((current) => ({ ...current, [key]: state })),
  });

  // Curated senses follow their source POS, or the word POS when all are missing.
  const senseGroups: WordSenseGroup[] = [];
  const visibleSenses = word.senses.filter((sense) =>
    dictionaryGloss(locale, sense.meaningEn, sense.meaningVi) !== null || Boolean(sense.definitionZh) || examplesForSense(sense.id).length > 0,
  );
  for (const sense of visibleSenses) {
    const pos = sense.pos ? normalizeWordPos(sense.pos) : null;
    const group = senseGroups.find((g) => g.pos === pos);
    if (group) group.senses.push(sense);
    else senseGroups.push({ pos, senses: [sense] });
  }
  const normalizedWordPos = [...new Set(word.pos.map(normalizeWordPos).filter(Boolean))];
  const allSensesPosless = word.senses.every((sense) => sense.pos === null);
  // Label meanings by word class whenever the class is known: all senses
  // posless takes the word POS as before, and a single known word class
  // also claims the posless senses / legacy meanings instead of leaving
  // them under the generic "Nghĩa" heading. No class data, no label is
  // invented — the generic heading stays.
  const inferredWordPos = allSensesPosless || normalizedWordPos.length === 1
    ? normalizedWordPos
    : [];
  const inferredWordPosGroup = inferredWordPos.length > 0
    ? {
      pos: inferredWordPos[0]!,
      ...(inferredWordPos.length > 1
        ? { label: inferredWordPos.map(posLabel).join(" · ") }
        : {}),
    }
    : null;
  if (visibleSenses.length > 0 && inferredWordPosGroup && allSensesPosless) {
    senseGroups.splice(0, senseGroups.length, { ...inferredWordPosGroup, senses: visibleSenses });
  } else if (normalizedWordPos.length === 1) {
    const poslessGroup = senseGroups.find((group) => group.pos === null);
    if (poslessGroup) {
      const classGroup = senseGroups.find((group) => group.pos === normalizedWordPos[0]);
      if (classGroup) {
        classGroup.senses = [...classGroup.senses, ...poslessGroup.senses]
          .sort((a, b) => a.ordinal - b.ordinal);
        senseGroups.splice(senseGroups.indexOf(poslessGroup), 1);
      } else {
        poslessGroup.pos = normalizedWordPos[0]!;
      }
    }
  }
  senseGroups.sort((a, b) => {
    const aKnown = a.pos !== null && tDictionary.has(`pos.${posTranslationKey(a.pos)}`);
    const bKnown = b.pos !== null && tDictionary.has(`pos.${posTranslationKey(b.pos)}`);
    if (aKnown !== bKnown) return aKnown ? -1 : 1;
    return a.senses[0]!.ordinal - b.senses[0]!.ordinal;
  });
  const hasMeanings = word.senses.some((sense) => dictionaryGloss(locale, sense.meaningEn, sense.meaningVi) !== null) || legacyMeanings.length > 0;

  const legacyPosGroup = legacyMeanings.length > 0 && inferredWordPosGroup
    && !senseGroups.some((group) => group.pos === inferredWordPosGroup.pos)
    ? inferredWordPosGroup
    : showRuanGroup ? { pos: "noun", label: posLabel("noun") } : null;
  const posSenseGroups = senseGroups.filter((group): group is PosSenseGroup => group.pos !== null);
  const unassignedSenseGroups = senseGroups.filter((group) => group.pos === null);
  const inferredSenseGroup = inferredWordPosGroup
    ? posSenseGroups.find((group) => group.pos === inferredWordPosGroup.pos)
    : undefined;
  const firstMeaningTargetId = posSenseGroups.length
    ? posSectionId(posSenseGroups[0]!.pos)
    : legacyPosGroup
      ? posSectionId(legacyPosGroup.pos)
      : null;
  const untitledMeaningsId = firstMeaningTargetId ? "meanings-extra" : "meanings";
  // Legacy meanings join the single known class card; with several class
  // cards they stay unassigned rather than risk a wrong class label.
  const legacyInInferredGroup = legacyMeanings.length > 0 && !legacyPosGroup
    && inferredSenseGroup !== undefined && posSenseGroups.length === 1;
  const untitledMeaningsCount = unassignedSenseGroups.reduce((count, group) => count + group.senses.length, 0)
    + (legacyMeanings.length > 0 && !legacyPosGroup && !legacyInInferredGroup ? legacyMeanings.length : 0);
  // No meanings at all: no card, no note — the component is omitted.
  const hasUnlabeledMeaningsCard = untitledMeaningsCount > 0;
  const legacyMeaningRefs = legacyMeanings.map((text, index) => ({ key: `legacy-${index}`, text }));
  const senseMeaningRefs = (senses: WordSenseDetail[]) => senses.flatMap((sense) => {
    const text = dictionaryGloss(locale, sense.meaningEn, sense.meaningVi);
    return text ? [{ key: sense.id, text }] : [];
  });
  const visibleMeaningRefs = [
    ...posSenseGroups.flatMap((group) => [
      ...senseMeaningRefs(group.senses),
      ...(group === inferredSenseGroup && legacyInInferredGroup ? legacyMeaningRefs : []),
    ]),
    ...(legacyPosGroup ? legacyMeaningRefs : []),
    ...unassignedSenseGroups.flatMap((group) => senseMeaningRefs(group.senses)),
    ...(legacyMeanings.length > 0 && !legacyPosGroup && !legacyInInferredGroup ? legacyMeaningRefs : []),
  ];
  const assignedExamples = assignExamplesToMeanings(
    showQinqieGroup ? [] : unassignedExamples.filter((example) => isTatoebaSource(example.source)),
    visibleMeaningRefs.map((entry) => entry.text),
    meaningLanguage,
  );
  const examplesByMeaning = new Map(
    visibleMeaningRefs.map((entry, index) => [entry.key, assignedExamples.byMeaning[index] ?? []]),
  );
  const inferredIds = new Set(assignedExamples.byMeaning.flatMap((examples) => examples.map(({ id }) => id)));
  if (showQinqieGroup) {
    qinqieExamples.forEach(({ id }) => inferredIds.add(id));
  }
  const wordLevelExamples = word.examples.filter((example) =>
    example.senseId === null
      ? !inferredIds.has(example.id)
      : !word.senses.some((sense) => sense.id === example.senseId),
  );
  const posEntries: WordTocEntry[] = senseGroups.flatMap((group) => {
    if (group.pos === null) return [];
    const targetId = posSectionId(group.pos);
    if (inferredWordPosGroup?.pos === group.pos) {
      return inferredWordPos.map((pos) => ({
        key: posSectionId(pos),
        targetId,
        label: posLabel(pos),
      }));
    }
    return [{ key: targetId, targetId, label: group.label ?? posLabel(group.pos) }];
  });
  if (legacyPosGroup) {
    const targetId = posSectionId(legacyPosGroup.pos);
    posEntries.push(...(showRuanGroup ? [legacyPosGroup.pos] : inferredWordPos).map((pos) => ({
      key: posSectionId(pos),
      targetId,
      label: posLabel(pos),
    })));
  }
  const groupedExamplesTarget = (showQinqieGroup || showRuanGroup) ? firstMeaningTargetId : null;
  const remainingEntries: WordTocEntry[] = [
    ...(hasUnlabeledMeaningsCard ? [{ key: untitledMeaningsId, targetId: untitledMeaningsId, label: t("meanings") }] : []),
    ...(showQinqieGroup
      ? [{ key: "examples", targetId: groupedExamplesTarget ?? "examples", label: t("examples") }]
      : []),
    ...(word.distinctions.length ? [{ key: "distinctions", targetId: "distinctions", label: t("distinctions") }] : []),
    ...(compounds.length ? [{ key: "compounds", targetId: "compounds", label: t("compounds") }] : []),
    { key: "characters", targetId: "characters", label: t("characters") },
    ...(alternates.length ? [{ key: "alternates", targetId: "alternates", label: t("alternates") }] : []),
    ...(sameSpelling.length ? [{ key: "same-spelling", targetId: "same-spelling", label: t("sameSpelling") }] : []),
    ...(wordLevelExamples.length > 0 ? [{ key: "examples", targetId: "examples", label: t("examples") }] : []),
    ...(word.synonyms.length ? [{ key: "synonyms", targetId: "synonyms", label: t("synonyms") }] : []),
    ...(word.antonyms.length ? [{ key: "antonyms", targetId: "antonyms", label: t("antonyms") }] : []),
    ...(classifierUsageAlias
      ? [{ key: "usage", targetId: "classifiers", label: t("usageNotes") }]
      : []),
    ...(related.length ? [{ key: "related", targetId: "related", label: t("related") }] : []),
    ...(contributions ? [{ key: "contributions", targetId: "contributions", label: locale === "vi" ? "Góp ý" : t("contributions") }] : []),
  ];
  const tocEntries = buildWordTocEntries(t("vocabulary"), posEntries, remainingEntries, {
    classifiers: classifiers.length ? ux("classifiers") : undefined,
    report: contributions ? ux("reportError") : undefined,
  });
  const sections = tocEntries.map((entry) => ({ ...entry, href: wordTocHref(entry, tocEntries) }));
  const sidebarSections = [...sections];
  const usageIndex = sidebarSections.findIndex(({ key }) => key === "usage");
  if (usageIndex >= 0 && contributions) {
    const [usage] = sidebarSections.splice(usageIndex, 1);
    const contributionIndex = sidebarSections.findIndex(({ key }) => key === "contributions");
    sidebarSections.splice(contributionIndex + 1, 0, usage!);
  }
  const activeSectionId = sections[activeSection]?.targetId;
  const activeTocIds = sections[activeSection]?.key === "report-error"
    ? ["report-error"]
    : sections.filter(({ key, targetId }) => key !== "report-error" && targetId === activeSectionId).map(({ key }) => key);
  const activeNavIndex = sections[activeSection]?.key === "report-error"
    ? activeSection
    : Math.max(sections.findIndex((section) => section.targetId === activeSectionId), 0);
  const posAliasIds = (targetId: string) => sections
    .filter((section) => section.targetId === targetId && section.key !== targetId && !(groupedExamplesTarget && section.key === "examples"))
    .map(({ key }) => key);
  const renderMeaning = (key: string, index: number, gloss: string | null, sense?: WordSenseDetail, showNumber = true) => {
    const assigned = examplesByMeaning.get(key) ?? [];
    const attached = sense ? examplesForSense(sense.id) : [];
    const matches = new Set([...assigned, ...attached].map(({ id }) => id));
    const wordLevelGroup = showQinqieGroup && key === "legacy-0";
    const examples = wordLevelGroup ? qinqieExamples : attached.length
      ? [attached[0]!, ...word.examples.filter((example) => example.id !== attached[0]!.id && matches.has(example.id))]
      : assigned;
    const compactSurname = showRuanGroup && key.startsWith("legacy-");
    const description = compactSurname && index === 1 ? gloss ?? undefined : undefined;
    const displayGloss = compactSurname
      ? index === 0 && surnameReading
        ? `họ ${surnameReading.charAt(0).toLocaleUpperCase("vi")}${surnameReading.slice(1)}`
        : "nhà nước nhỏ thời Thương"
      : gloss;
    return (
      <li key={key} id={wordLevelGroup || (compactSurname && index === 0) ? "examples" : undefined}>
        <div role={wordLevelGroup ? "group" : undefined} aria-label={wordLevelGroup ? t("examples") : undefined}>
          <MeaningLines
            lined
            examples={examples}
            word={word}
            locale={locale}
            glossLanguage={displayGloss ? meaningLanguage ?? undefined : "zh-Latn"}
            glossRow={
              <span className={styles.gloss}>
                {showNumber && <><span>{index + 1}.</span>{" "}</>}
                {displayGloss
                  ? <span>{displayGloss}</span>
                  : <span lang="zh-Latn"><TonePinyin text={word.pinyin} /></span>}
              </span>
            }
            description={description}
            definition={sense?.definitionZh}
            grammar={sense?.grammarPattern}
          />
        </div>
      </li>
    );
  };
  const renderSenseGroup = ({ senses }: WordSenseGroup, includeLegacy = false) => (
    <>
      {includeLegacy && legacyMeanings.length > 0 && senses.length === 0 && word.senses.length > 0 && (
        <h3 className="mb-2 font-bold text-ink">{t("legacyMeanings")}</h3>
      )}
      <ol className="space-y-4" lang={senses.length === 0 ? meaningLanguage ?? undefined : undefined}>
        {senses.map((sense, i) => renderMeaning(sense.id, i, dictionaryGloss(locale, sense.meaningEn, sense.meaningVi), sense, senses.length + (includeLegacy ? legacyMeanings.length : 0) > 1))}
        {includeLegacy && legacyMeanings.map((gloss, i) => renderMeaning(`legacy-${i}`, senses.length + i, gloss, undefined, senses.length + legacyMeanings.length > 1))}
      </ol>
    </>
  );
  // No gloss in this locale is not announced; zh still shows the pinyin.
  const renderNoMeanings = () => meaningLanguage
    ? null
    : <p lang="zh-Latn" className={styles.gloss}><TonePinyin text={word.pinyin} /></p>;

  useEffect(() => {
    sectionsRef.current = sections;
  });

  useEffect(() => {
    setTreeExpanded(false);
  }, [word.id]);

  useEffect(() => {
    if (!treeExpanded) return;
    const scroller = treeScrollerRef.current;
    const rootValue = scroller?.querySelector<HTMLElement>(":scope > .hanzi-tree-node > .hanzi-tree-value");
    if (!scroller || !rootValue || scroller.scrollWidth <= scroller.clientWidth) return;
    const scrollerRect = scroller.getBoundingClientRect();
    const rootRect = rootValue.getBoundingClientRect();
    const rootCenter = rootRect.left + rootRect.width / 2;
    const viewportCenter = scrollerRect.left + scroller.clientWidth / 2;
    const target = scroller.scrollLeft + rootCenter - viewportCenter;
    scroller.scrollLeft = Math.max(0, Math.min(target, scroller.scrollWidth - scroller.clientWidth));
  }, [word.id, treeExpanded]);

  const updateActiveFromScroll = useCallback(() => {
    if (scrollSpyPausedRef.current) return;
    const stickyOffset = stickyOffsetRef.current;
    const main = wordDetailGridRef.current?.querySelector(".word-detail-main");
    const side = wordDetailGridRef.current?.querySelector(".word-detail-side");
    const sideBesideMain = main && side
      ? side.getBoundingClientRect().left >= main.getBoundingClientRect().right - 1
      : false;
    const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    const clickedIndex = lastClickedSectionRef.current;
    const clickedId = clickedIndex === null ? undefined : sectionsRef.current[clickedIndex]?.targetId;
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
      const lastVisible = sectionsRef.current.reduce((last, { key, targetId }, index) => {
        if (key === "report-error") return last;
        const section = document.getElementById(targetId);
        if (sideBesideMain && section?.closest(".word-detail-side")) return last;
        return section && section.getBoundingClientRect().top < window.innerHeight ? index : last;
      }, 0);
      setActiveSection(lastVisible);
      return;
    }
    if (clickedIndex !== null && clickedTop !== undefined && clickedTop <= stickyOffset + 1) {
      setActiveSection(clickedIndex);
      return;
    }
    const passed: { index: number; top: number }[] = [];
    sectionsRef.current.forEach(({ targetId }, index) => {
      const section = document.getElementById(targetId);
      if (!section) return;
      if (sideBesideMain && section.closest(".word-detail-side")) return;
      const top = section.getBoundingClientRect().top;
      if (top <= stickyOffset + 1) passed.push({ index, top });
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
    const mobileNav = navScrollRef.current;
    if (!grid || !stickyNav || !mobileNav) return;
    const header = document.querySelector<HTMLElement>("header.sticky");
    let scrollFrame = 0;
    const measure = () => {
      const headerHeight = header?.getBoundingClientRect().height ?? 0;
      const navHeight = window.matchMedia("(min-width: 1024px)").matches ? 0 : stickyNav.getBoundingClientRect().height;
      // The site header is a floating card (`sticky top-3 sm:top-4`), so when stuck its
      // bottom edge sits headerHeight + 12px (mobile) / + 16px (sm and up) below the
      // viewport top. Every consumer that clears the header — scroll-margin, sticky nav
      // and rails, the scroll-spy reading line — must include that top gap, or anchor
      // targets land hidden underneath the header.
      const headerTopOffset = window.matchMedia("(min-width: 640px)").matches ? 16 : 12;
      stickyOffsetRef.current = headerHeight + headerTopOffset + navHeight;
      grid.style.setProperty("--word-detail-header-height", `${headerHeight}px`);
      grid.style.setProperty("--word-detail-header-top-offset", `${headerTopOffset}px`);
      grid.style.setProperty("--word-detail-nav-height", `${navHeight}px`);
      observeSections();
      updateActiveFromScroll();
    };
    const onIntersect = () => {
      if (scrollFrame) return;
      scrollFrame = window.requestAnimationFrame(() => {
        scrollFrame = 0;
        updateActiveFromScroll();
      });
    };
    let observers: IntersectionObserver[] = [];
    const observeSections = () => {
      observers.forEach((observer) => observer.disconnect());
      const offset = Math.round(stickyOffsetRef.current);
      const readingLine = new IntersectionObserver(onIntersect, {
        rootMargin: `-${offset}px 0px -${Math.max(0, window.innerHeight - offset - 1)}px 0px`,
      });
      const viewport = new IntersectionObserver(onIntersect, { threshold: [0, 1] });
      observers = [readingLine, viewport];
      new Set(sectionsRef.current.map(({ targetId }) => targetId)).forEach((id) => {
        const element = document.getElementById(id);
        if (!element) return;
        readingLine.observe(element);
        viewport.observe(element);
      });
    };
    observeSectionsRef.current = observeSections;
    const resizeObserver = new ResizeObserver(measure);
    if (header) resizeObserver.observe(header);
    resizeObserver.observe(stickyNav);
    resizeObserver.observe(mobileNav);
    window.addEventListener("resize", measure);
    measure();
    return () => {
      resizeObserver.disconnect();
      observers.forEach((observer) => observer.disconnect());
      window.removeEventListener("resize", measure);
      if (scrollFrame) window.cancelAnimationFrame(scrollFrame);
    };
  }, [updateActiveFromScroll]);

  const sectionTargetKey = sections.map(({ targetId }) => targetId).join(" ");
  useEffect(() => {
    observeSectionsRef.current();
  }, [sectionTargetKey]);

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
      const sectionIndex = sectionsRef.current.findIndex((section) => section.key === id || section.href === `#${id}`);
      const section = sectionIndex >= 0 ? sectionsRef.current[sectionIndex] : undefined;
      const target = (section ? document.getElementById(section.targetId) : null)
        ?? document.getElementById(id)?.closest<HTMLElement>(".word-meanings-card")
        ?? null;
      const targetId = section?.targetId ?? target?.id;
      const index = sectionIndex >= 0
        ? sectionIndex
        : targetId
          ? sectionsRef.current.findIndex((entry) => entry.targetId === targetId)
          : -1;
      if (index >= 0) {
        lastClickedSectionRef.current = index;
        setInitialPosition(false);
        setActiveSection(index);
      } else {
        updateActiveFromScroll();
      }
      if (target && targetId) {
        expandThenScroll(targetId, () => target.scrollIntoView({ block: "start", behavior: "auto" }));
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
  }, [expandThenScroll, updateActiveFromScroll]);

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
    let edgeState = "";
    let spyFrame = 0;
    const onScroll = () => {
      const userInitiated = userScrollIntentRef.current;
      userScrollIntentRef.current = false;
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      const releasedClick = !atBottom && userInitiated && lastClickedSectionRef.current !== null;
      if (releasedClick) lastClickedSectionRef.current = null;
      const nextEdgeState = `${window.scrollY <= 0}:${atBottom}`;
      if (!releasedClick && nextEdgeState === edgeState) return;
      edgeState = nextEdgeState;
      if (spyFrame) return;
      spyFrame = window.requestAnimationFrame(() => {
        spyFrame = 0;
        updateActiveFromScroll();
      });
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
      if (spyFrame) window.cancelAnimationFrame(spyFrame);
    };
  }, [updateActiveFromScroll]);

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
    const target = section ? document.getElementById(section.targetId) : null;
    if (!section || !target) return;
    lastClickedSectionRef.current = index;
    setInitialPosition(false);
    const resume = pauseScrollSpy();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setActiveSection(index);
    const scroll = () => {
      if (!reducedMotion) {
        target.removeAttribute("data-flash");
        void target.offsetWidth;
        const clearFlash = (event: AnimationEvent) => {
          if (event.target !== target) return;
          target.removeAttribute("data-flash");
          target.removeEventListener("animationend", clearFlash);
        };
        target.addEventListener("animationend", clearFlash);
        target.setAttribute("data-flash", "true");
      }
      target.scrollIntoView({ block: "start", behavior: reducedMotion ? "auto" : "smooth" });
      target.focus({ preventScroll: true });
      if (window.location.hash !== section.href) window.history.pushState(null, "", section.href);
      if (reducedMotion) window.requestAnimationFrame(resume);
    };
    // report-error is an anchor inside the contributions section, whose collapse key is "contributions".
    expandThenScroll(section.targetId === "report-error" ? "contributions" : section.targetId, scroll);
  };

  const handleNavClickCapture = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[href^="#"]');
    if (!link) return;
    event.preventDefault();
    const href = link.getAttribute("href");
    if (!href) return;
    const index = sectionsRef.current.findIndex((section) => section.href === href);
    if (index === activeNavIndex) navigateToSection(index);
  };

  const contributionSection = (
    <WordDetailSectionCollapseContext.Provider value={{ isCollapsed, toggleSection }}>
      {contributions && <span id="report-error" className="sr-only" />}
      {contributions}
    </WordDetailSectionCollapseContext.Provider>
  );
  useEffect(() => {
    if (!activeSectionId) return;
    const links = wordDetailGridRef.current?.querySelectorAll<HTMLAnchorElement>(".word-detail-nav a[href], .word-detail-nav-sidebar a[href]") ?? [];
    const link = Array.from(links)
      .find((anchor) => anchor.getAttribute("href") === `#${activeSectionId}`);
    link?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeSectionId]);

  return (
    <div className={`word-detail-grid ${styles.grid}`} ref={wordDetailGridRef}>
      <div className="word-detail-nav-sticky" ref={stickyNavRef}>
        <div className={`word-detail-nav-sidebar relative ${styles.sidebar}`}>
          <ScrollProgress />
          <TOCItems
            ariaLabel={t("jumpTo")}
            items={sidebarSections.map(({ key, label, href }) => ({ id: key, label, href }))}
            activeIds={activeSectionId === "vocabulary" && initialPosition && firstMeaningTargetId ? [firstMeaningTargetId] : activeTocIds}
            onItemClick={(index) => navigateToSection(sections.indexOf(sidebarSections[index]!))}
            className="min-w-0 flex-1"
          />
        </div>
        <div className="word-detail-nav" ref={navScrollRef} onClickCapture={handleNavClickCapture}>
          <GooeyNav
            ariaLabel={t("jumpTo")}
            items={sections.map(({ label, href }) => ({ label, href }))}
            activeIndex={activeNavIndex}
            onChange={(index) => navigateToSection(index)}
            theme="light"
            {...gooeyColorProps}
            size="sm"
            className="word-detail-nav-gooey"
          />
        </div>
      </div>
      <div className={`word-detail-main word-detail-sections ${styles.stack}`}>
        <section id="vocabulary" tabIndex={-1} className={`${detailCard} ${styles.headword}`}>
          <div className={styles.headerRow}>
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
              <h1 className={`hanzi ${styles.title} ${[...word.simplified].length > 4 ? styles.longTitle : ""}`} lang="zh-Hans">
                {glyphHighlight(word.simplified, headerPlayback).map((glyph, i) => (
                  <span key={i} className="speech-glyph" data-active={glyph.active ? "true" : undefined}>{glyph.text}</span>
                ))}
              </h1>
              {word.traditional !== word.simplified && (
                <span data-testid="traditional-word" className="hanzi wrap-anywhere text-2xl text-muted" lang="zh-Hant">【{word.traditional}】</span>
              )}
            </div>
            <div className={styles.actions} data-headword-actions>
              <SpeakButton
                text={word.simplified}
                size={24}
                variant="pill"
                onPlaybackState={setHeaderPlayback}
                onPlaybackResult={(ok) => { if (!ok) showActionStatus(t("noVoice"), true); }}
              />
              <button type="button" aria-label={ux("copy")} title={ux("copy")} onClick={() => void copyText(word.simplified)}>
                <ChinishIcon name="copy" size={24} />
              </button>
              <button type="button" aria-label={ux("share")} title={ux("share")} onClick={() => void shareWord()}>
                <ChinishIcon name="share" size={24} />
              </button>
              <SaveButton
                wordId={word.id}
                wordHref={canonicalHref}
                initialSaved={saved}
                signedIn={signedIn}
                variant="pill"
                compact
                onStatus={(status) => showActionStatus(ux(status), status === "saveFailed")}
              />
            </div>
          </div>
          {actionStatus && (
            <p key={actionStatus.key} role="status" aria-live="polite" data-testid="action-toast" className={`${styles.toast} ${actionStatus.error ? styles.toastError : ""}`}>{actionStatus.text}</p>
          )}
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-muted sm:text-base">
            <span data-testid="pinyin" className="wrap-anywhere" lang="zh-Latn">[<TonePinyin text={word.pinyin} />]</span>
            {word.hanViet && <span data-testid="hanviet" className="wrap-anywhere" lang="vi">[{word.hanViet.toLocaleUpperCase("vi")}]</span>}
          </div>
          {word.hskLevel !== null && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
              <span>{t("level")}:</span>
              <HskBadge level={word.hskLevel} className={styles.hsk} />
            </div>
          )}
        </section>

        {posSenseGroups.map((group) => {
          const id = posSectionId(group.pos);
          const includesLegacyMeanings = group === inferredSenseGroup && legacyInInferredGroup;
          return (
            <section key={id} id={id} tabIndex={-1} className={`word-meanings-card ${detailCard}`}>
              <SectionHeading
                id={id}
                label={group.label ?? posLabel(group.pos)}
                count={group.senses.length + (includesLegacyMeanings ? legacyMeanings.length : 0)}
                hideSingleCount
                expanded={!isCollapsed(id)}
                onToggle={() => toggleSection(id)}
                anchorIds={[...(id === firstMeaningTargetId ? ["meanings"] : []), ...posAliasIds(id)]}
              />
              <div id={`${id}-content`} hidden={isCollapsed(id)}>
                {renderSenseGroup(group, includesLegacyMeanings)}
              </div>
            </section>
          );
        })}

        {legacyPosGroup && (
          <section id={posSectionId(legacyPosGroup.pos)} tabIndex={-1} className={`word-meanings-card ${detailCard}`}>
            <SectionHeading
              id={posSectionId(legacyPosGroup.pos)}
              label={legacyPosGroup.label ?? posLabel(legacyPosGroup.pos)}
              count={legacyMeanings.length}
              hideSingleCount
              expanded={!isCollapsed(posSectionId(legacyPosGroup.pos))}
              onToggle={() => toggleSection(posSectionId(legacyPosGroup.pos))}
              anchorIds={[
                ...(posSectionId(legacyPosGroup.pos) === firstMeaningTargetId ? ["meanings"] : []),
                ...posAliasIds(posSectionId(legacyPosGroup.pos)),
              ]}
            />
            <div id={`${posSectionId(legacyPosGroup.pos)}-content`} hidden={isCollapsed(posSectionId(legacyPosGroup.pos))}>
              {renderSenseGroup({ pos: null, senses: [] }, true)}
            </div>
          </section>
        )}

        {hasUnlabeledMeaningsCard && (
          <section id={untitledMeaningsId} tabIndex={-1} className={`word-meanings-card ${detailCard}`} aria-label={t("meanings")}>
            <SectionHeading id={untitledMeaningsId} label={t("meanings")} count={untitledMeaningsCount} hideSingleCount expanded={!isCollapsed(untitledMeaningsId)} onToggle={() => toggleSection(untitledMeaningsId)} />
            <div id={`${untitledMeaningsId}-content`} hidden={isCollapsed(untitledMeaningsId)}>
              {!hasMeanings && (meaningLanguage || unassignedSenseGroups.length === 0) && renderNoMeanings()}
              {renderSenseGroup({ pos: null, senses: unassignedSenseGroups.flatMap(({ senses }) => senses) }, !legacyPosGroup && !legacyInInferredGroup)}
            </div>
          </section>
        )}

        {word.distinctions.map((distinction, index) => {
          const id = index === 0 ? "distinctions" : `distinctions-${index + 1}`;
          const columns = [
            distinction.currentNote
              ? { key: "current", simplified: word.simplified, pinyin: word.pinyin, note: distinction.currentNote, href: null }
              : null,
            distinction.otherNote
              ? {
                  key: "other",
                  simplified: distinction.other.simplified,
                  pinyin: distinction.other.pinyin,
                  note: distinction.otherNote,
                  href: wordHref(distinction.other.simplified, distinction.other.pinyinNumbered, distinction.other.traditional),
                }
              : null,
          ].filter((column) => column !== null);
          return (
            <section key={distinction.id} id={id} tabIndex={-1} data-testid="word-distinction" className={detailCard} aria-label={`${t("distinctions")} ${word.simplified} ⇄ ${distinction.other.simplified}`}>
              <SectionHeading
                id={id}
                label={`${t("distinctions")} ${word.simplified} ⇄ ${distinction.other.simplified}`}
                count={1}
                hideSingleCount
                expanded={!isCollapsed(id)}
                onToggle={() => toggleSection(id)}
              />
              <div id={`${id}-content`} hidden={isCollapsed(id)} className="space-y-3">
                {distinction.same && (
                  <div data-testid="distinction-same" className={styles.distinctionSame}>
                    <h3 className={styles.distinctionLabel}>{t("distinctionSame")}</h3>
                    <p className="wrap-anywhere whitespace-pre-line">{distinction.same}</p>
                  </div>
                )}
                {columns.length > 0 && (
                  <div data-testid="distinction-different">
                    <h3 className={styles.distinctionLabel}>{t("distinctionDifferent")}</h3>
                    <div className={styles.distinctionColumns}>
                      {columns.map((column) => (
                        <div key={column.key} className={styles.distinctionColumn}>
                          <p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                            {column.href
                              ? <Link href={column.href} prefetch={false} className="hanzi wrap-anywhere text-lg font-semibold text-brand-dark underline underline-offset-2" lang="zh-Hans">{column.simplified}</Link>
                              : <span className="hanzi wrap-anywhere text-lg font-semibold text-ink" lang="zh-Hans">{column.simplified}</span>}
                            <span className="wrap-anywhere text-sm text-muted" lang="zh-Latn">[<TonePinyin text={column.pinyin} />]</span>
                          </p>
                          <p className="wrap-anywhere whitespace-pre-line">{column.note}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          );
        })}

        {compounds.length > 0 && (
          <section id="compounds" tabIndex={-1} className={detailCard} aria-label={t("compounds")}>
            <SectionHeading id="compounds" label={t("compounds")} count={compounds.length} expanded={!isCollapsed("compounds")} onToggle={() => toggleSection("compounds")} />
            <div id="compounds-content" hidden={isCollapsed("compounds")}>
              <ul className="grid min-w-0 gap-3">{compounds.map((compound) => <WordMiniCard key={compound.id} word={compound} locale={locale} query={word.simplified} {...relationPlaybackProps(`compound:${compound.id}`)} />)}</ul>
            </div>
          </section>
        )}

      </div>
      <section id="characters" tabIndex={-1} className={`word-detail-side ${detailCard}`} aria-label={t("characters")}>
        <SectionHeading id="characters" label={t("characters")} count={chars.length} expanded={!isCollapsed("characters")} onToggle={() => toggleSection("characters")} />
        <div id="characters-content" hidden={isCollapsed("characters")}>
          {chars.length > 1 && (
            <GooeyNav
              ariaLabel={t("characters")}
              items={chars.map(({ char }) => ({ label: char }))}
              activeIndex={selectedCharacterIndex}
              onChange={(index) => setCharacterSelection({ wordId: word.id, index })}
              theme="light"
              {...gooeyColorProps}
              className="w-full overflow-x-clip"
              size="sm"
            />
          )}
          {selectedCharacter && (
            <div data-testid="selected-character" className="min-w-0 pt-2">
              <HanziStroke
                key={`${selectedCharacter.char}${selectedCharacterIndex}`}
                char={selectedCharacter.char}
                detailMetadata={(
                  <>
                    {selectedCharacter.pinyin && (
                      <p>{ux("pinyin")}: <span lang="zh-Latn"><TonePinyin text={selectedCharacter.pinyin} /></span></p>
                    )}
                    {selectedRadical && (
                      <p>{ux("radical")}: <span className="whitespace-nowrap">
                        {selectedRadical.hanViet?.toLocaleUpperCase("vi")}{" "}
                        <span className="hanzi" lang="zh-Hans">{selectedRadical.char}</span>
                      </span></p>
                    )}
                  </>
                )}
              />
              <div className="mt-2 flex items-center gap-2">
                {selectedCharacter.entry
                  ? <Link href={wordHref(selectedCharacter.entry.simplified, selectedCharacter.entry.pinyinNumbered, selectedCharacter.entry.traditional)} className="hanzi inline-flex min-h-9 min-w-9 items-center justify-center font-semibold text-brand-dark underline underline-offset-2">{selectedCharacter.char}</Link>
                  : <span className="hanzi">{selectedCharacter.char}</span>}
                <SpeakButton text={selectedCharacter.char} size={14} compact variant="pill" />
              </div>
            </div>
          )}
        {tree && (
          <div className="min-w-0 border-t border-line pt-3">
            <div className="flex min-w-0 items-center gap-2">
              {radicals.length > 0 && <p data-testid="hanzi-tree-radicals" className={styles.radicals}>
                <span className="text-muted">{t("radicals")}:</span>{" "}
                {radicals.map((radical, index) => (
                  <span key={`${radical.char}-${index}`} className="whitespace-nowrap">
                    {radical.hanViet && `${radical.hanViet.toLocaleUpperCase("vi")} `}
                    <Link href={`/dictionary?q=${encodeURIComponent(radical.char)}`} className="hanzi underline decoration-line underline-offset-2" lang="zh-Hans">{radical.char}</Link>
                    {index < radicals.length - 1 ? ", " : ""}
                  </span>
                ))}
              </p>}
              <button
                type="button"
                className="btn btn-ghost h-9 min-h-9 w-9 shrink-0 !gap-0 !rounded-full !p-0"
                aria-expanded={treeExpanded}
                aria-controls="hanzi-tree-panel"
                aria-label={treeExpanded ? t("hideTree") : t("showTree")}
                title={treeExpanded ? t("hideTree") : t("showTree")}
                data-testid="hanzi-tree-toggle"
                onClick={() => setTreeExpanded((expanded) => !expanded)}
              >
                <Network size={16} />
                <ChevronDown size={12} className={`transition-transform ${treeExpanded ? "rotate-180" : ""}`} />
              </button>
            </div>
            <div
              id="hanzi-tree-panel"
              className={`grid transition-[grid-template-rows,opacity] duration-[250ms] ease-out motion-reduce:transition-none ${treeExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
              inert={!treeExpanded}
            >
              <div className={`min-h-0 overflow-hidden ${treeExpanded ? "pt-3" : ""}`}>
                <div ref={treeScrollerRef} data-testid="hanzi-tree-scroller" className="hanzi-tree-scroller flex min-w-0 flex-nowrap items-start gap-6">
                  <HanziTreeNodeView
                    node={tree}
                    radicalLabel={t("radicalMark")}
                    atomicLabel={t("atomicCharacter")}
                    isCharacterLevel={treeCharacterCount === 1}
                    childrenAreCharacters={treeCharacterCount > 1}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
        </div>
      </section>
      <div className={`word-detail-extras ${styles.stack}`}>
        {alternates.length > 0 && (
          <section id="alternates" tabIndex={-1} className={detailCard} aria-label={t("alternates")}>
            <SectionHeading id="alternates" label={t("alternates")} count={alternates.length} expanded={!isCollapsed("alternates")} onToggle={() => toggleSection("alternates")} />
            <div id="alternates-content" hidden={isCollapsed("alternates")} className="ml-1 border-l-2 border-line pl-4">
              <ul className="divide-y divide-line">{alternates.map((w) => <li key={w.id}><WordRow word={w} locale={locale} prefetch={false} disambiguate /></li>)}</ul>
            </div>
          </section>
        )}

        {sameSpelling.length > 0 && (
          <section id="same-spelling" tabIndex={-1} className={detailCard} aria-label={t("sameSpelling")}>
            <SectionHeading id="same-spelling" label={t("sameSpelling")} count={sameSpelling.length} expanded={!isCollapsed("same-spelling")} onToggle={() => toggleSection("same-spelling")} />
            <div id="same-spelling-content" hidden={isCollapsed("same-spelling")} className="ml-1 border-l-2 border-line pl-4">
              <ul className="divide-y divide-line">{sameSpelling.map((w) => <li key={w.id}><WordRow word={w} locale={locale} prefetch={false} showTraditional disambiguate /></li>)}</ul>
            </div>
          </section>
        )}

        {wordLevelExamples.length > 0 && (
          <section id="examples" tabIndex={-1} className={detailCard} aria-label={t("examples")}>
            <SectionHeading id="examples" label={t("examples")} count={wordLevelExamples.length} expanded={!isCollapsed("examples")} onToggle={() => toggleSection("examples")} />
            <div id="examples-content" hidden={isCollapsed("examples")}>
              <MeaningLines examples={wordLevelExamples} word={word} locale={locale} />
            </div>
          </section>
        )}

        {word.synonyms.length > 0 && (
          <section id="synonyms" tabIndex={-1} className={detailCard} aria-label={t("synonyms")}>
            <SectionHeading id="synonyms" label={t("synonyms")} count={word.synonyms.length} expanded={!isCollapsed("synonyms")} onToggle={() => toggleSection("synonyms")} />
            <div id="synonyms-content" hidden={isCollapsed("synonyms")} className="ml-1 border-l-2 border-line pl-4">
              <ul className="word-card-snap-row">{word.synonyms.map((rel) => <WordMiniCard key={rel.word.id} word={rel.word} locale={locale} {...relationPlaybackProps(`synonym:${rel.word.id}`)} />)}</ul>
            </div>
          </section>
        )}

        {word.antonyms.length > 0 && (
          <section id="antonyms" tabIndex={-1} className={detailCard} aria-label={t("antonyms")}>
            <SectionHeading id="antonyms" label={t("antonyms")} count={word.antonyms.length} expanded={!isCollapsed("antonyms")} onToggle={() => toggleSection("antonyms")} />
            <div id="antonyms-content" hidden={isCollapsed("antonyms")} className="ml-1 border-l-2 border-line pl-4">
              <ul className="word-card-snap-row">{word.antonyms.map((rel) => <WordMiniCard key={rel.word.id} word={rel.word} locale={locale} {...relationPlaybackProps(`antonym:${rel.word.id}`)} />)}</ul>
            </div>
          </section>
        )}

        {classifiers.length > 0 && (
          <section id="classifiers" tabIndex={-1} className={detailCard} aria-label={ux("classifiers")}>
            <SectionHeading id="classifiers" label={ux("classifiers")} count={classifiers.length} expanded={!isCollapsed("classifiers")} onToggle={() => toggleSection("classifiers")} />
            <div id="classifiers-content" hidden={isCollapsed("classifiers")}>
              <ul id={classifierUsageAlias ? "usage" : undefined} className="space-y-2">
                {classifiers.map(({ wordId, simplified, traditional, pinyin, pinyinNumbered }, index) => {
                  const spelling = (
                    <>
                      <span className="hanzi" lang="zh-Hans">{simplified}</span>
                      {traditional !== simplified && <> / <span className="hanzi" lang="zh-Hant">{traditional}</span></>}
                    </>
                  );
                  return (
                    <li key={`${traditional}|${simplified}[${pinyinNumbered}]`} className="wrap-anywhere">
                      {classifierNotes[index] && `${classifierNotes[index]} `}
                      {wordId ? <Link className="font-semibold text-brand-dark underline underline-offset-2" href={wordHref(simplified, pinyinNumbered, traditional)}>{spelling}</Link> : spelling}
                      {" "}<span lang="zh-Latn">[<TonePinyin text={pinyin} />]</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        )}


        {related.length > 0 && (
          <section id="related" tabIndex={-1} className={detailCard} aria-label={t("related")}>
            <SectionHeading id="related" label={t("related")} count={related.length} expanded={!isCollapsed("related")} onToggle={() => toggleSection("related")} />
            <div id="related-content" hidden={isCollapsed("related")} className="ml-1 border-l-2 border-line pl-4">
              <ul className="word-card-snap-row">{related.map((w) => <WordMiniCard key={w.id} word={w} locale={locale} {...relationPlaybackProps(`related:${w.id}`)} />)}</ul>
            </div>
          </section>
        )}

        {contributionSection}
      </div>
    </div>
  );
}
