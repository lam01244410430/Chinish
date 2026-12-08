"use client";

import Link from "next/link";
import { Copy, Check, ChevronDown, Network, Triangle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cloneElement, isValidElement, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactElement, type ReactNode } from "react";
import { glyphHighlight, type PlaybackState } from "@/lib/speech";
import type { WordDetail as Detail, WordSenseDetail, WordSummary } from "@/server/types";
import { assignExamplesToMeanings, dictionaryGloss, dictionaryMeaningLanguage, filterLegacyMeanings, highlightWordInExample, wordCharacters } from "@/lib/dictionary";
import { browseTypeForPos, normalizeWordPos, posSectionId, posTranslationKey } from "@/lib/pos";
import type { BrowseWordType } from "@/lib/word-types";
import { isTatoebaSource } from "@/lib/tatoeba-display";
import { buildWordTocEntries, wordTocHref, type WordTocEntry } from "@/lib/word-toc";
import { HskBadge } from "./hsk-badge";
import { SaveButton } from "./save-button";
import { SpeakButton } from "./speak-button";
import { TonePinyin } from "./tone-pinyin";
import { HanziStroke } from "./hanzi-stroke";
import { WordRow } from "./word-row";
import GooeyNav from "./reactbits/gooey-nav";
import { TOCItems } from "./fumadocs/toc-block";
import { ScrollProgress } from "./magicui/scroll-progress";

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
    <div data-testid={isTatoebaSource(example.source) ? "tatoeba-example" : "dictionary-example"} data-source={isTatoebaSource(example.source) ? example.source : undefined} className="example-block min-w-0">
      <div className="flex min-w-0 items-start gap-2">
        <SpeakButton
          text={example.textZh}
          size={16}
          compact
          className="!h-8 !min-h-8 !w-8 !min-w-8 !rounded-none !bg-transparent !text-ink hover:!bg-transparent hover:!text-ink"
          onPlaybackState={setPlaybackState}
        />
        <p className="hanzi wrap-anywhere min-w-0 max-w-[75ch] flex-1 text-lg font-bold text-ink" lang={example.textLanguage ?? "zh-Hans"}>
          {highlightedParts}
        </p>
      </div>
      {example.pinyin && <p className="ml-10 mt-1 wrap-anywhere text-sm text-muted" lang="zh-Latn">{example.pinyin}</p>}
      {translation && <p className="ml-10 mt-1 wrap-anywhere max-w-[75ch] text-sm font-normal text-ink" lang={translationLanguage ?? undefined}>{translation}</p>}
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

function SectionHeading({ id, label, count, expanded, onToggle, action }: {
  id: string; label: string; count: number; expanded: boolean; onToggle: () => void; action?: ReactNode;
}) {
  const t = useTranslations("word");
  return (
    <div className="flex min-w-0 items-center justify-between gap-3">
      <h2 aria-labelledby={`${id}-label ${id}-count`} className="min-w-0 text-lg font-bold">
        <button
          type="button"
          className="flex min-h-11 min-w-0 items-center gap-2 text-left"
          aria-expanded={expanded}
          aria-controls={`${id}-content`}
          aria-label={expanded ? t("collapseSection") : t("expandSection")}
          title={expanded ? t("collapseSection") : t("expandSection")}
          onClick={onToggle}
        >
          <Triangle size={12} fill="currentColor" className={`shrink-0 text-brand transition-transform duration-200 ease-out ${expanded ? "rotate-180" : "-rotate-90"}`} />
          <span id={`${id}-label`} className="min-w-0">{label}</span>
          <span id={`${id}-count`} className="rounded-full bg-paper px-2 py-0.5 text-xs font-semibold text-muted">{count}</span>
        </button>
      </h2>
      <div className="flex shrink-0 items-center gap-2">
        {action}
      </div>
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
    <li className="word-card-snap-item relative">
      <Link href={`/dictionary/${word.id}`} prefetch={false} className="flex h-full min-h-28 flex-col gap-1 rounded-xl border border-line bg-white p-3 transition hover:bg-paper">
        <span className="block pr-8 text-xs font-medium text-muted">{word.pinyin}</span>
        <span className="hanzi wrap-anywhere block text-xl font-medium text-ink" lang="zh-Hans">{highlightedParts}</span>
        {word.hanViet && <span data-testid="word-card-hanviet" className="wrap-anywhere block text-[10px] font-semibold text-muted">{word.hanViet.toLocaleUpperCase("vi")}</span>}
        {gloss && (
          <span className="dictionary-row-gloss mt-auto block text-xs text-muted">{gloss}</span>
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

export function WordDetail({ word, characters, related, compounds, alternates, sameSpelling, saved, signedIn, contributions, allowedBrowseTypes }: {
  word: Detail; characters: WordSummary[]; related: WordSummary[]; compounds: WordSummary[]; alternates: WordSummary[]; sameSpelling: WordSummary[]; saved: boolean; signedIn: boolean;
  allowedBrowseTypes: BrowseWordType[];
  contributions?: ReactNode;
}) {
  const t = useTranslations("word");
  const tDictionary = useTranslations("dictionary");
  const locale = useLocale();
  const navColors = useGooeyNavColors();
  const gooeyColorProps = navColors.brand && navColors.white
    ? { color: navColors.brand, activeTextColor: navColors.white }
    : {};
  const posLabel = (pos: string) => {
    const key = `pos.${posTranslationKey(pos)}`;
    return tDictionary.has(key) ? tDictionary(key) : pos;
  };
  const browseLinksForTypes = (types: BrowseWordType[]) => {
    const allowedTypes = [...new Set(types.filter((type) => allowedBrowseTypes.includes(type)))];
    if (!allowedTypes.length) return null;
    return (
      <div className="flex flex-wrap items-center justify-end gap-x-2">
        {allowedTypes.map((type) => (
          <Link
            key={type}
            href={`/dictionary?mode=results&type=${type}`}
            className="text-xs font-semibold text-muted underline underline-offset-2"
          >
            {t("viewAllType", { type: posLabel(type) })}
          </Link>
        ))}
      </div>
    );
  };
  const browseLinksForPos = (positions: string[]) => {
    const types = positions
      .map(browseTypeForPos)
      .filter((type): type is BrowseWordType => type !== null);
    return browseLinksForTypes(types);
  };
  const [headerPlayback, setHeaderPlayback] = useState<PlaybackState>({ status: "idle" });
  const [relationPlayback, setRelationPlayback] = useState<Record<string, PlaybackState>>({});
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const collapsedSectionsRef = useRef(collapsedSections);
  const [treeExpanded, setTreeExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [activeSection, setActiveSection] = useState(0);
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
  const meaningLanguage = dictionaryMeaningLanguage(locale);
  const legacy = filterLegacyMeanings(word.senses, word.meaningVi, word.meaningEn);
  const legacyMeanings = meaningLanguage === "vi" ? legacy.vi : meaningLanguage === "en" ? legacy.en : [];
  const wordLevelRawExamples = word.examples.filter((e) => e.senseId == null);
  const wordLevelTatoebaExamples = wordLevelRawExamples.filter((example) => isTatoebaSource(example.source));
  const wordLevelOtherExamples = wordLevelRawExamples.filter((example) => !isTatoebaSource(example.source));
  const examplesForSense = (senseId: string) => word.examples.filter((e) => e.senseId === senseId);
  // These are existing dictionary usage notes, displayed verbatim rather than inferred grammar.
  const selectedMeanings = meaningLanguage === "vi" ? word.meaningVi : meaningLanguage === "en" ? word.meaningEn : [];
  const grammarPattern = meaningLanguage === "en"
    ? /\bCL:|\bclassifier\b|\bused (?:as|with|to)\b|\busage\b/i
    : meaningLanguage === "vi"
      ? /lượng từ|(?:^|[\s(])dùng (?:như|với|để)\s|cách dùng/iu
      : null;
  const grammar = grammarPattern ? selectedMeanings.filter((s) => grammarPattern.test(s)) : [];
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
    dictionaryGloss(locale, sense.meaningEn, sense.meaningVi) !== null || examplesForSense(sense.id).length > 0,
  );
  for (const sense of visibleSenses) {
    const group = senseGroups.find((g) => g.pos === sense.pos);
    if (group) group.senses.push(sense);
    else senseGroups.push({ pos: sense.pos, senses: [sense] });
  }
  const inferredWordPos = word.senses.every((sense) => sense.pos === null)
    ? [...new Set(word.pos.map(normalizeWordPos).filter(Boolean))]
    : [];
  const inferredWordPosGroup = inferredWordPos.length > 0
    ? {
      pos: inferredWordPos[0]!,
      ...(inferredWordPos.length > 1
        ? { label: inferredWordPos.map(posLabel).join(" · ") }
        : {}),
    }
    : null;
  if (visibleSenses.length > 0 && inferredWordPosGroup) {
    senseGroups.splice(0, senseGroups.length, { ...inferredWordPosGroup, senses: visibleSenses });
  }
  senseGroups.sort((a, b) => {
    if (a.pos == null) return 1;
    if (b.pos == null) return -1;
    return a.senses[0]!.ordinal - b.senses[0]!.ordinal;
  });
  const hasMeanings = word.senses.some((sense) => dictionaryGloss(locale, sense.meaningEn, sense.meaningVi) !== null) || legacyMeanings.length > 0;

  const legacyPosGroup = legacyMeanings.length > 0 && inferredWordPosGroup
    && !senseGroups.some((group) => group.pos === inferredWordPosGroup.pos)
    ? inferredWordPosGroup
    : null;
  const posSenseGroups = senseGroups.filter((group): group is PosSenseGroup => group.pos !== null);
  const unassignedSenseGroups = senseGroups.filter((group) => group.pos === null);
  const inferredSenseGroup = inferredWordPosGroup
    ? posSenseGroups.find((group) => group.pos === inferredWordPosGroup.pos)
    : undefined;
  const cardBrowseTypes = new Set<BrowseWordType>(
    [
      ...posSenseGroups.flatMap((group) => group === inferredSenseGroup ? inferredWordPos : [group.pos]),
      ...(legacyPosGroup ? inferredWordPos : []),
    ]
      .map(browseTypeForPos)
      .filter((type): type is BrowseWordType => type !== null && allowedBrowseTypes.includes(type)),
  );
  const headerBrowseTypes = [...new Set(word.pos
    .map(browseTypeForPos)
    .filter((type): type is BrowseWordType =>
      type !== null && allowedBrowseTypes.includes(type) && !cardBrowseTypes.has(type)))];
  const firstMeaningTargetId = posSenseGroups.length
    ? posSectionId(posSenseGroups[0]!.pos)
    : legacyPosGroup
      ? posSectionId(legacyPosGroup.pos)
      : null;
  const untitledMeaningsId = firstMeaningTargetId ? "meanings-extra" : "meanings";
  const hasUnlabeledMeaningsCard = unassignedSenseGroups.length > 0
    || (!posSenseGroups.length && !legacyPosGroup)
    || (legacyMeanings.length > 0 && !legacyPosGroup && !inferredSenseGroup);
  const untitledMeaningsCount = unassignedSenseGroups.reduce((count, group) => count + group.senses.length, 0)
    + (legacyMeanings.length > 0 && !legacyPosGroup && !inferredSenseGroup ? legacyMeanings.length : 0);
  const legacyMeaningRefs = legacyMeanings.map((text, index) => ({ key: `legacy-${index}`, text }));
  const senseMeaningRefs = (senses: WordSenseDetail[]) => senses.flatMap((sense) => {
    const text = dictionaryGloss(locale, sense.meaningEn, sense.meaningVi);
    return text ? [{ key: sense.id, text }] : [];
  });
  const visibleMeaningRefs = [
    ...posSenseGroups.flatMap((group) => [
      ...senseMeaningRefs(group.senses),
      ...(group === inferredSenseGroup && legacyMeanings.length > 0 && !legacyPosGroup ? legacyMeaningRefs : []),
    ]),
    ...(legacyPosGroup ? legacyMeaningRefs : []),
    ...unassignedSenseGroups.flatMap((group) => senseMeaningRefs(group.senses)),
    ...(legacyMeanings.length > 0 && !legacyPosGroup && !inferredSenseGroup ? legacyMeaningRefs : []),
  ];
  const assignedExamples = assignExamplesToMeanings(
    wordLevelTatoebaExamples,
    visibleMeaningRefs.map((entry) => entry.text),
    meaningLanguage,
  );
  const examplesByMeaning = new Map(
    visibleMeaningRefs.map((entry, index) => [entry.key, assignedExamples.byMeaning[index] ?? []]),
  );
  const wordLevelExamples = [...assignedExamples.general, ...wordLevelOtherExamples];
  const showExamplesCard = word.examples.length === 0 || wordLevelExamples.length > 0;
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
    posEntries.push(...inferredWordPos.map((pos) => ({
      key: posSectionId(pos),
      targetId,
      label: posLabel(pos),
    })));
  }
  const remainingEntries: WordTocEntry[] = [
    ...(hasUnlabeledMeaningsCard ? [{ key: untitledMeaningsId, targetId: untitledMeaningsId, label: t("meanings") }] : []),
    ...(alternates.length ? [{ key: "alternates", targetId: "alternates", label: t("alternates") }] : []),
    ...(sameSpelling.length ? [{ key: "same-spelling", targetId: "same-spelling", label: t("sameSpelling") }] : []),
    ...(showExamplesCard ? [{ key: "examples", targetId: "examples", label: t("examples") }] : []),
    ...(word.synonyms.length ? [{ key: "synonyms", targetId: "synonyms", label: t("synonyms") }] : []),
    ...(word.antonyms.length ? [{ key: "antonyms", targetId: "antonyms", label: t("antonyms") }] : []),
    ...(grammar.length ? [{ key: "usage", targetId: "usage", label: t("usageNotes") }] : []),
    ...(compounds.length ? [{ key: "compounds", targetId: "compounds", label: t("compounds") }] : []),
    ...(related.length ? [{ key: "related", targetId: "related", label: t("related") }] : []),
    ...(contributions ? [{ key: "contributions", targetId: "contributions", label: t("contributions") }] : []),
    { key: "characters", targetId: "characters", label: t("characters") },
  ];
  const tocEntries = buildWordTocEntries(t("vocabulary"), posEntries, remainingEntries);
  const sections = tocEntries.map((entry) => ({ ...entry, href: wordTocHref(entry, tocEntries) }));
  const activeSectionId = sections[activeSection]?.targetId;
  const activeTocIds = activeSectionId
    ? sections.filter((section) => section.targetId === activeSectionId).map((section) => section.key)
    : [];
  const activeNavIndex = activeSectionId
    ? sections.findIndex((section) => section.targetId === activeSectionId)
    : 0;
  const posAliases = (targetId: string) => sections
    .filter((section) => section.targetId === targetId && section.key !== targetId)
    .map(({ key }) => <span key={key} id={key} aria-hidden="true" className="inline-block h-0 w-0 overflow-hidden" />);
  const meaningsAlias = <span id="meanings" aria-hidden="true" className="inline-block h-0 w-0 overflow-hidden" />;
  const renderExamples = (examples: ExampleDTO[]) => examples.length > 0 && (
    <div className="ml-1 space-y-3 border-l-2 border-line pl-4">
      {examples.map((example) => <ExampleBlock key={example.id} example={example} word={word} locale={locale} />)}
    </div>
  );
  const renderSenseGroup = ({ senses }: WordSenseGroup) => (
    <ol className="space-y-4">
      {senses.map((sense, i) => (
        <li key={sense.id} className="flex items-baseline gap-3">
          <span className="font-bold text-brand-dark">{i + 1}.</span>
          <div className="min-w-0 flex-1 space-y-1">
            {dictionaryGloss(locale, sense.meaningEn, sense.meaningVi) && (
              <p lang={meaningLanguage ?? undefined} className="wrap-anywhere max-w-[75ch] font-semibold text-ink">
                {dictionaryGloss(locale, sense.meaningEn, sense.meaningVi)}
              </p>
            )}
            {renderExamples(examplesByMeaning.get(sense.id) ?? [])}
            <p className="wrap-anywhere max-w-[75ch] text-xs text-muted">{sense.source}{sense.sourceRef ? ` · ${sense.sourceRef}` : ""}</p>
            {renderExamples(examplesForSense(sense.id))}
          </div>
        </li>
      ))}
    </ol>
  );
  const renderLegacyMeanings = () => (
    <>
      {word.senses.length > 0 && <h3 className="mb-3 font-bold text-brand-dark">{t("legacyMeanings")}</h3>}
      <ol className="space-y-3" lang={meaningLanguage ?? undefined}>{legacyMeanings.map((sense, i) => <li key={i} className="flex items-baseline gap-3">
        <span className="font-bold text-brand-dark">{i + 1}.</span>
        <div className="min-w-0 flex-1 space-y-2">
          <span className={`wrap-anywhere max-w-[75ch] ${i === 0 ? "font-semibold" : "text-muted"}`}>{sense}</span>
          {renderExamples(examplesByMeaning.get(`legacy-${i}`) ?? [])}
        </div>
      </li>)}</ol>
    </>
  );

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
      const lastVisible = sectionsRef.current.reduce((last, { targetId }, index) => {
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
      stickyOffsetRef.current = headerHeight + navHeight;
      grid.style.setProperty("--word-detail-header-height", `${headerHeight}px`);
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
    expandThenScroll(section.targetId, scroll);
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

  const contributionSection = isValidElement(contributions)
    ? cloneElement(contributions as ReactElement<{
      collapsed?: boolean; onToggleCollapse?: () => void; collapseLabel?: string; expandLabel?: string;
    }>, {
      collapsed: isCollapsed("contributions"),
      onToggleCollapse: () => toggleSection("contributions"),
      collapseLabel: t("collapseSection"),
      expandLabel: t("expandSection"),
    })
    : contributions;
  useEffect(() => {
    if (!activeSectionId) return;
    const links = wordDetailGridRef.current?.querySelectorAll<HTMLAnchorElement>(".word-detail-nav a[href], .word-detail-nav-sidebar a[href]") ?? [];
    const link = Array.from(links)
      .find((anchor) => anchor.getAttribute("href") === `#${activeSectionId}`);
    link?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeSectionId]);

  return (
    <div className="word-detail-grid" ref={wordDetailGridRef}>
      <div className="word-detail-nav-sticky" ref={stickyNavRef}>
        <div className="word-detail-nav-sidebar relative">
          <ScrollProgress />
          <TOCItems
            ariaLabel={t("jumpTo")}
            items={sections.map(({ key, label, href }) => ({ id: key, label, href }))}
            activeIds={activeTocIds}
            onItemClick={(index) => navigateToSection(index)}
            className="min-w-0 flex-1 ps-2"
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
      <div className="word-detail-main flex min-w-0 flex-col gap-4">
      <div className="word-detail-sections card min-w-0 overflow-hidden">
      <section id="vocabulary" tabIndex={-1} className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 min-[360px]:flex-nowrap">
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
            <h1 className={`hanzi ${[...word.simplified].length <= 4 ? "whitespace-nowrap" : "wrap-anywhere"} font-medium leading-none text-brand sm:text-4xl ${[...word.simplified].length > 2 ? "text-[clamp(1.25rem,6.5vw,1.875rem)]" : "text-3xl"}`} lang="zh-Hans">
              {glyphHighlight(word.simplified, headerPlayback).map((glyph, i) => (
                <span key={i} className="speech-glyph" data-active={glyph.active ? "true" : undefined}>{glyph.text}</span>
              ))}
            </h1>
            {word.traditional !== word.simplified && (
              <span data-testid="traditional-word" className="hanzi wrap-anywhere text-2xl text-muted" lang="zh-Hant">
                {word.traditional}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <SpeakButton text={word.simplified} size={18} compact onPlaybackState={setHeaderPlayback} />
            <SaveButton wordId={word.id} initialSaved={saved} signedIn={signedIn} compact />
            <button type="button" aria-label={copied ? t("copied") : t("copy")} title={copied ? t("copied") : t("copy")} className="btn btn-ghost h-9 min-h-9 w-9 !p-0" onClick={async () => {
              try { await navigator.clipboard.writeText(word.simplified); setCopied(true); setCopyError(false); }
              catch { setCopyError(true); }
            }}>{copied ? <Check size={16} /> : <Copy size={16} />}<span className="sr-only">{copied ? t("copied") : t("copy")}</span></button>
          </div>
        </div>
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-muted sm:text-base">
          <span data-testid="pinyin" lang="zh-Latn">[{word.pinyin}]</span>
          {word.hanViet !== null && (
            <span data-testid="hanviet" lang="vi">
              [{word.hanViet.toLocaleUpperCase("vi")}]
            </span>
          )}
        </div>
        {tree && (
          <div className="min-w-0 border-t border-line pt-3">
            <div className="flex min-w-0 items-center gap-2">
              <p data-testid="hanzi-tree-radicals" className="min-w-0 text-sm text-ink">
                <span className="text-muted">{t("radicals")}:</span>{" "}
                {radicals.map((radical, index) => (
                  <span key={`${radical.char}-${index}`}>{index > 0 ? ", " : ""}{radical.hanViet && `${radical.hanViet.toLocaleUpperCase("vi")} `}<span className="hanzi" lang="zh-Hans">{radical.char}</span></span>
                ))}
              </p>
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
              className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${treeExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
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
        {word.hskLevel != null && (
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <span className="text-xs font-semibold text-muted">{t("level")}:</span>
            <HskBadge level={word.hskLevel} className="!rounded-none !bg-transparent !px-0 !py-0 !text-muted" />
          </div>
        )}
        {browseLinksForTypes(headerBrowseTypes)}
        {[...word.simplified].length === 1 && (
          <Link
            href={`/dictionary?q=${encodeURIComponent(word.simplified)}&mode=results`}
            className="text-sm font-semibold text-muted underline underline-offset-2"
          >
            {t("browseCharacter", { character: word.simplified })}
          </Link>
        )}
        {copyError && <span role="status" className="text-sm text-brand-dark">{t("copyError")}</span>}
      </section>

      {posSenseGroups.map((group, index) => {
        const id = posSectionId(group.pos);
        const includesLegacyMeanings = group === inferredSenseGroup && legacyMeanings.length > 0 && !legacyPosGroup;
        return (
          <section key={id} id={id} tabIndex={-1} className="word-meanings-card space-y-4 border-t border-line p-4 sm:p-5">
            <SectionHeading
              id={id}
              label={group.label ?? posLabel(group.pos)}
              count={group.senses.length}
              expanded={!isCollapsed(id)}
              onToggle={() => toggleSection(id)}
              action={browseLinksForPos(group === inferredSenseGroup ? inferredWordPos : [group.pos])}
            />
            {id === firstMeaningTargetId && meaningsAlias}
            {posAliases(id)}
            <div id={`${id}-content`} hidden={isCollapsed(id)} className="ml-1 border-l-2 border-line pl-4">
              {!hasMeanings && !hasUnlabeledMeaningsCard && index === 0 && <p className="text-sm text-muted">{t("noMeanings")}</p>}
              {renderSenseGroup(group)}
              {includesLegacyMeanings && renderLegacyMeanings()}
            </div>
          </section>
        );
      })}

      {legacyPosGroup && (
        <section id={posSectionId(legacyPosGroup.pos)} tabIndex={-1} className="word-meanings-card space-y-4 border-t border-line p-4 sm:p-5">
          <SectionHeading
            id={posSectionId(legacyPosGroup.pos)}
            label={legacyPosGroup.label ?? posLabel(legacyPosGroup.pos)}
            count={legacyMeanings.length}
            expanded={!isCollapsed(posSectionId(legacyPosGroup.pos))}
            onToggle={() => toggleSection(posSectionId(legacyPosGroup.pos))}
            action={browseLinksForPos(inferredWordPos)}
          />
          {posSectionId(legacyPosGroup.pos) === firstMeaningTargetId && meaningsAlias}
          {posAliases(posSectionId(legacyPosGroup.pos))}
          <div id={`${posSectionId(legacyPosGroup.pos)}-content`} hidden={isCollapsed(posSectionId(legacyPosGroup.pos))} className="ml-1 border-l-2 border-line pl-4">
            {renderLegacyMeanings()}
          </div>
        </section>
      )}

      {hasUnlabeledMeaningsCard && (
        <section id={untitledMeaningsId} tabIndex={-1} className="word-meanings-card space-y-4 border-t border-line p-4 sm:p-5" aria-label={t("meanings")}>
          <SectionHeading id={untitledMeaningsId} label={t("meanings")} count={untitledMeaningsCount} expanded={!isCollapsed(untitledMeaningsId)} onToggle={() => toggleSection(untitledMeaningsId)} />
          <div id={`${untitledMeaningsId}-content`} hidden={isCollapsed(untitledMeaningsId)} className="ml-1 border-l-2 border-line pl-4">
            {!hasMeanings && <p className="text-sm text-muted">{t("noMeanings")}</p>}
            {unassignedSenseGroups.map((group) => <div key="unassigned">{renderSenseGroup(group)}</div>)}
            {legacyMeanings.length > 0 && !legacyPosGroup && !inferredSenseGroup && renderLegacyMeanings()}
          </div>
        </section>
      )}

      {alternates.length > 0 && (
        <section id="alternates" tabIndex={-1} className="space-y-3 border-t border-line p-4 sm:p-5" aria-label={t("alternates")}>
          <SectionHeading id="alternates" label={t("alternates")} count={alternates.length} expanded={!isCollapsed("alternates")} onToggle={() => toggleSection("alternates")} />
          <div id="alternates-content" hidden={isCollapsed("alternates")} className="ml-1 border-l-2 border-line pl-4">
            <ul className="divide-y divide-line">{alternates.map((w) => <li key={w.id}><WordRow word={w} locale={locale} prefetch={false} /></li>)}</ul>
          </div>
        </section>
      )}

      {sameSpelling.length > 0 && (
        <section id="same-spelling" tabIndex={-1} className="space-y-3 border-t border-line p-4 sm:p-5" aria-label={t("sameSpelling")}>
          <SectionHeading id="same-spelling" label={t("sameSpelling")} count={sameSpelling.length} expanded={!isCollapsed("same-spelling")} onToggle={() => toggleSection("same-spelling")} />
          <div id="same-spelling-content" hidden={isCollapsed("same-spelling")} className="ml-1 border-l-2 border-line pl-4">
            <ul className="divide-y divide-line">{sameSpelling.map((w) => <li key={w.id}><WordRow word={w} locale={locale} prefetch={false} showTraditional /></li>)}</ul>
          </div>
        </section>
      )}

      {showExamplesCard && (
        <section id="examples" tabIndex={-1} className="space-y-4 border-t border-line p-4 sm:p-5" aria-label={t("examples")}>
          <SectionHeading id="examples" label={t("examples")} count={wordLevelExamples.length} expanded={!isCollapsed("examples")} onToggle={() => toggleSection("examples")} />
          <div id="examples-content" hidden={isCollapsed("examples")}>
            {word.examples.length === 0
              ? <div className="ml-1 border-l-2 border-line py-3 pl-4"><p className="text-muted">{t("noExamples")}</p></div>
              : renderExamples(wordLevelExamples)}
          </div>
        </section>
      )}

      {word.synonyms.length > 0 && (
        <section id="synonyms" tabIndex={-1} className="min-w-0 space-y-3 border-t border-line p-4 sm:p-5" aria-label={t("synonyms")}>
          <SectionHeading id="synonyms" label={t("synonyms")} count={word.synonyms.length} expanded={!isCollapsed("synonyms")} onToggle={() => toggleSection("synonyms")} />
          <div id="synonyms-content" hidden={isCollapsed("synonyms")} className="ml-1 border-l-2 border-line pl-4">
            <ul className="word-card-snap-row">{word.synonyms.map((rel) => <WordMiniCard key={rel.word.id} word={rel.word} locale={locale} {...relationPlaybackProps(`synonym:${rel.word.id}`)} />)}</ul>
          </div>
        </section>
      )}

      {word.antonyms.length > 0 && (
        <section id="antonyms" tabIndex={-1} className="min-w-0 space-y-3 border-t border-line p-4 sm:p-5" aria-label={t("antonyms")}>
          <SectionHeading id="antonyms" label={t("antonyms")} count={word.antonyms.length} expanded={!isCollapsed("antonyms")} onToggle={() => toggleSection("antonyms")} />
          <div id="antonyms-content" hidden={isCollapsed("antonyms")} className="ml-1 border-l-2 border-line pl-4">
            <ul className="word-card-snap-row">{word.antonyms.map((rel) => <WordMiniCard key={rel.word.id} word={rel.word} locale={locale} {...relationPlaybackProps(`antonym:${rel.word.id}`)} />)}</ul>
          </div>
        </section>
      )}

      {grammar.length > 0 && (
        <section id="usage" tabIndex={-1} className="border-t border-line p-4 sm:p-5" aria-label={t("usageNotes")}>
          <SectionHeading id="usage" label={t("usageNotes")} count={grammar.length} expanded={!isCollapsed("usage")} onToggle={() => toggleSection("usage")} />
          <div id="usage-content" hidden={isCollapsed("usage")} className="ml-1 border-l-2 border-line pl-4 pt-3">
            <ul className="max-w-[75ch] list-inside list-disc space-y-3">{grammar.map((note, i) => <li key={i} className="wrap-anywhere">{note}</li>)}</ul>
          </div>
        </section>
      )}

      {compounds.length > 0 && (
        <section id="compounds" tabIndex={-1} className="min-w-0 space-y-3 border-t border-line p-4 sm:p-5" aria-label={t("compounds")}>
          <SectionHeading id="compounds" label={t("compounds")} count={compounds.length} expanded={!isCollapsed("compounds")} onToggle={() => toggleSection("compounds")} />
          <div id="compounds-content" hidden={isCollapsed("compounds")} className="ml-1 border-l-2 border-line pl-4">
            <ul className="word-card-snap-row">{compounds.map((compound) => <WordMiniCard key={compound.id} word={compound} locale={locale} query={word.simplified} {...relationPlaybackProps(`compound:${compound.id}`)} />)}</ul>
          </div>
        </section>
      )}

      {related.length > 0 && (
        <section id="related" tabIndex={-1} className="min-w-0 space-y-3 border-t border-line p-4 sm:p-5" aria-label={t("related")}>
          <SectionHeading id="related" label={t("related")} count={related.length} expanded={!isCollapsed("related")} onToggle={() => toggleSection("related")} />
          <div id="related-content" hidden={isCollapsed("related")} className="ml-1 border-l-2 border-line pl-4">
            <ul className="word-card-snap-row">{related.map((w) => <WordMiniCard key={w.id} word={w} locale={locale} {...relationPlaybackProps(`related:${w.id}`)} />)}</ul>
          </div>
        </section>
      )}

      </div>
      {contributionSection}
      <p className="wrap-anywhere max-w-[75ch] text-xs text-muted">
        {t("source")}
        {word.hanViet !== null && <span className="mt-1 block">{t("hanVietSource")}</span>}
        {tree !== null && <span className="mt-1 block">{t("hanziTreeSource")}</span>}
        {tree !== null && <span className="mt-1 block">{t("hanExtFontSource")}</span>}
      </p>
      </div>
      <section id="characters" tabIndex={-1} className="word-detail-side card min-w-0 space-y-4 p-4 sm:p-5" aria-label={t("characters")}>
        <SectionHeading id="characters" label={t("characters")} count={chars.length} expanded={!isCollapsed("characters")} onToggle={() => toggleSection("characters")} />
        <div id="characters-content" hidden={isCollapsed("characters")} className="ml-1 border-l-2 border-line pl-4">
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
            <div data-testid="selected-character" className="flex flex-col items-center gap-3 pt-2">
              {selectedCharacter.entry
                ? <Link href={`/dictionary/${selectedCharacter.entry.id}`} className="hanzi flex min-h-11 min-w-11 items-center justify-center text-3xl text-brand-dark underline underline-offset-4">{selectedCharacter.char}</Link>
                : <span className="hanzi text-3xl">{selectedCharacter.char}</span>}
              {selectedCharacter.pinyin && <TonePinyin text={selectedCharacter.pinyin} />}
              <HanziStroke key={`${selectedCharacter.char}${selectedCharacterIndex}`} char={selectedCharacter.char} showMetadata />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
