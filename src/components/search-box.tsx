"use client";

import Link from "next/link";
import { wordHref } from "@/lib/word-url";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { dictionaryGloss, normalizeDictionaryQuery } from "@/lib/dictionary";
import { isHanLookupLabel, recordDictionaryLookup, useDictionaryHistory } from "@/lib/dictionary-history";
import type { WordSummary } from "@/server/types";
import { ChinishIcon } from "./chinish-icons";
import { DictionarySearchInputs } from "./dictionary-search-inputs";
import { HskBadge } from "./hsk-badge";
import { TonePinyin } from "./tone-pinyin";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import styles from "./dictionary-search.module.css";

const CLIENT_CACHE_MAX = 32;
const CLIENT_CACHE_POSITIVE_TTL = 60_000;
const CLIENT_CACHE_NEGATIVE_TTL = 15_000;
type CacheEntry = { at: number; item: WordSummary | null };

function canReturnWithinApp() {
  const navigation = (window as Window & {
    navigation?: { currentEntry?: { index: number }; entries(): { url?: string }[] };
  }).navigation;
  const index = navigation?.currentEntry?.index ?? -1;
  const previous = index > 0 ? navigation?.entries()[index - 1]?.url : undefined;
  if (!previous) return false;
  const url = new URL(previous);
  return url.origin === window.location.origin && !url.pathname.startsWith("/api/");
}

/** Exact-only autocomplete. Native submit continues to work before autocomplete resolves. */
export function SearchBox({ defaultValue = "", large = false, autoFocus = false, browseType, variant, backHref }: {
  defaultValue?: string;
  large?: boolean;
  autoFocus?: boolean;
  browseType?: string;
  variant?: "home" | "detail";
  backHref?: string;
}) {
  const t = useTranslations("search");
  const ux = useTranslations("dictionarySearch");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const route = `${pathname}?${params}`;
  const id = useId();
  const [query, setQuery] = useState(defaultValue);
  const [result, setResult] = useState<{ item: WordSummary | null; key: string }>();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [composing, setComposing] = useState(false);
  const cacheRef = useRef(new Map<string, CacheEntry>());
  const requestRef = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const routeDefaults = useRef({ route, defaultValue });
  const composingRef = useRef(false);
  const imeConfirmRef = useRef(false);
  const stopCapture = useRef<(() => void) | null>(null);
  const { items: historyItems } = useDictionaryHistory();
  const key = normalizeDictionaryQuery(query);

  useEffect(() => {
    const previous = routeDefaults.current;
    if (previous.route === route && previous.defaultValue === defaultValue) {
      // Preserve text entered into the server-rendered input before hydration.
      if (input.current && input.current.value !== defaultValue) {
        setQuery(input.current.value);
        setOpen(document.activeElement === input.current);
      }
      return;
    }
    routeDefaults.current = { route, defaultValue };
    setQuery(defaultValue);
    setActive(-1);
    setOpen(document.activeElement === input.current);
    setResult(undefined);
    stopCapture.current?.();
  }, [defaultValue, route]);

  useEffect(() => {
    if (!open || composing || !key) return;
    const cache = cacheRef.current;
    const cached = cache.get(key);
    if (cached && Date.now() - cached.at < (cached.item ? CLIENT_CACHE_POSITIVE_TTL : CLIENT_CACHE_NEGATIVE_TTL)) {
      cache.delete(key);
      cache.set(key, cached);
      setResult({ item: cached.item, key });
      return;
    }
    cache.delete(key);
    setResult(undefined);
    const controller = new AbortController();
    requestRef.current = controller;
    const timer = setTimeout(() => {
      fetch(`/api/search?mode=suggest&q=${encodeURIComponent(key)}`, { signal: controller.signal })
        .then((response) => response.ok ? response.json() : Promise.reject())
        .then((data: { items?: WordSummary[] }) => {
          if (controller.signal.aborted) return;
          const found = data.items?.[0] ?? null;
          if (cache.size >= CLIENT_CACHE_MAX) {
            const oldest = cache.keys().next().value;
            if (oldest !== undefined) cache.delete(oldest);
          }
          cache.set(key, { at: Date.now(), item: found });
          setResult({ item: found, key });
        })
        .catch(() => undefined);
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
      if (requestRef.current === controller) requestRef.current = null;
    };
  }, [key, open, composing, route]);

  const suggestion = open && !composing && result?.key === key ? result.item : null;
  const recents = open && !composing && variant === "home" && query === "" ? historyItems.filter(({ hanzi }) => isHanLookupLabel(hanzi)).slice(0, 4) : [];
  const options = suggestion ? [suggestion] : recents;
  const gloss = suggestion ? dictionaryGloss(locale, suggestion.meaningEn, suggestion.meaningVi) : null;
  const placeholder = variant === "detail" ? ux("placeholder") : t("placeholder");

  function closeSuggestions() {
    requestRef.current?.abort();
    setOpen(false);
    setActive(-1);
    setResult(undefined);
  }

  function changeQuery(value: string, openSuggestions = true) {
    if (normalizeDictionaryQuery(value) !== key) {
      requestRef.current?.abort();
      setResult(undefined);
    }
    setQuery(value);
    setActive(-1);
    setOpen(openSuggestions);
  }

  function select(option: (typeof options)[number]) {
    const word = "wordId" in option
      ? { id: option.wordId, simplified: option.hanzi, pinyin: option.pinyin }
      : option;
    closeSuggestions();
    stopCapture.current?.();
    recordDictionaryLookup(word, "selection");
    router.push(wordHref(word.simplified, "pinyinNumbered" in word ? word.pinyinNumbered : undefined, "traditional" in word ? word.traditional : undefined));
  }

  const searchIcon = variant
    ? <Button type="submit" variant="ghost" size="icon" className={styles.control} aria-label={t("button")} title={t("button")}>
        <ChinishIcon name="search" />
      </Button>
    : <ChinishIcon name="search" className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ds-muted" size={large ? 22 : 18} />;

  return (
    <form action="/dictionary" role="search" className={variant ? styles[variant] : "mx-auto flex w-full max-w-3xl gap-2"}
      data-search-variant={variant}
      data-search-surface={variant === "detail" && backHref ? "word-detail" : undefined}
      onPointerDown={() => { imeConfirmRef.current = false; }}
      onSubmit={(event) => {
        if (composingRef.current || imeConfirmRef.current) {
          event.preventDefault();
          return;
        }
        const option = options[active];
        if (option) {
          event.preventDefault();
          select(option);
          return;
        }
        if (suggestion && !browseType) recordDictionaryLookup(suggestion, "native");
        closeSuggestions();
        stopCapture.current?.();
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) closeSuggestions();
      }}>
      {browseType && <input type="hidden" name="type" value={browseType} />}
      <div className={variant ? styles.pill : "relative min-w-0 flex-1"}
        data-search-pill="" data-has-query={query.length > 0 ? "" : undefined}>
        {variant === "detail" && backHref && <Link href={backHref} className={styles.control}
          aria-label={ux("back")} title={ux("back")} onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !canReturnWithinApp()) return;
            event.preventDefault();
            router.back();
          }}><ChinishIcon name="chevron-left" /></Link>}
        {searchIcon}
        <Input ref={input} name="q" type="search" role="combobox" value={query} autoFocus={autoFocus}
          autoComplete="off" maxLength={100} placeholder={placeholder} aria-label={placeholder}
          aria-controls={options.length ? id : undefined} aria-expanded={options.length > 0} aria-autocomplete="list"
          aria-activedescendant={options[active] ? `${id}-${active}` : undefined}
          onChange={(event) => changeQuery(event.target.value)} onFocus={() => setOpen(true)}
          onCompositionStart={() => {
            composingRef.current = true;
            imeConfirmRef.current = false;
            stopCapture.current?.();
            closeSuggestions();
            setComposing(true);
          }}
          onCompositionEnd={(event) => {
            composingRef.current = false;
            setComposing(false);
            changeQuery(event.currentTarget.value);
          }}
          onKeyDown={(event) => {
            const imeOwnsKey = composingRef.current || event.nativeEvent.isComposing || event.keyCode === 229;
            if (imeOwnsKey) {
              if (event.key === "Enter") imeConfirmRef.current = true;
              return;
            }
            imeConfirmRef.current = false;
            if (event.key === "Escape") {
              closeSuggestions();
              stopCapture.current?.();
            }
            if (options.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
              event.preventDefault();
              setActive((previous) => {
                if (previous === -1) return event.key === "ArrowDown" ? 0 : options.length - 1;
                return (previous + (event.key === "ArrowDown" ? 1 : options.length - 1)) % options.length;
              });
            }
          }}
          onKeyUp={() => {
            if (imeConfirmRef.current) window.setTimeout(() => { imeConfirmRef.current = false; }, 0);
          }}
          className={variant ? `${styles.query} rounded-none border-0 bg-transparent p-0` : `min-w-0 pl-11 ${large ? "h-14 text-lg" : "h-11"}`} />
        {variant && query && <Button variant="ghost" size="icon" className={styles.control} aria-label={ux("clear")} title={ux("clear")}
          onClick={() => {
            closeSuggestions();
            stopCapture.current?.();
            setQuery("");
            input.current?.focus();
          }}><ChinishIcon name="x" /></Button>}
        {variant && <DictionarySearchInputs key={route}
          stopRef={stopCapture} onInsert={(text) => {
            if (composingRef.current) return;
            changeQuery(text);
            input.current?.focus();
          }} onAppend={(text) => {
            if (composingRef.current) return;
            // Keep the suggestion listbox closed while the panel is open, or
            // it would cover the canvas when the next character is drawn.
            // Focus stays in the panel (the canvas), not the input.
            changeQuery(query + text, false);
          }} />}
        {options.length > 0 && <ul id={id} role="listbox" aria-label={suggestion ? t("suggestions") : ux("recents")}
          className={`absolute inset-x-0 top-full z-40 mt-2 overflow-hidden rounded-ds-control border border-ds-line bg-ds-surface shadow-ds-float ${variant ? styles.options : ""}`}>
          {options.map((option, index) => (
            <li key={"wordId" in option ? option.wordId : option.id} id={`${id}-${index}`} role="option"
              aria-selected={active === index} onPointerDown={(event) => event.preventDefault()} onClick={() => select(option)}
              className={`min-h-ds-target cursor-pointer px-4 py-3 text-left hover:bg-ds-paper ${active === index ? "bg-brand-soft" : ""}`}>
              {"wordId" in option ? <span className="hanzi">{option.hanzi}</span> : <>
                <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="hanzi text-xl font-semibold">{option.simplified}</span>
                  {option.traditional !== option.simplified && <span className="hanzi text-lg text-muted">{option.traditional}</span>}
                  <TonePinyin text={option.pinyin} />
                  <span className="ml-auto shrink-0"><HskBadge level={option.hskLevel} /></span>
                </span>
                {gloss && <span className="block truncate text-sm text-muted">{gloss}</span>}
              </>}
            </li>
          ))}
        </ul>}
      </div>
      {!variant && <Button type="submit" size={large ? "lg" : "md"} className={large ? "h-14" : undefined}>
        {t("button")}
      </Button>}
    </form>
  );
}
