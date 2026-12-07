"use client";

import { Search} from "lucide-react";
import { useRouter} from "next/navigation";
import { useLocale, useTranslations} from "next-intl";
import { useEffect, useId, useRef, useState} from "react";
import { dictionaryGloss, normalizeDictionaryQuery } from "@/lib/dictionary";
import type { WordSummary} from "@/server/types";
import { HskBadge} from "./hsk-badge";
import { TonePinyin} from "./tone-pinyin";

const CLIENT_CACHE_MAX = 32;
const CLIENT_CACHE_POSITIVE_TTL = 60_000;
const CLIENT_CACHE_NEGATIVE_TTL = 15_000;
type CacheEntry = { at: number; item: WordSummary | null};

/**
* Exact-match suggestion box: at most one suggestion, shown only when the
* query has an exact dictionary entry. No suggestion for a miss — Enter then
* goes through the server resolver to the sentence view. Plain form
* submission always works before a suggestion fetch resolves.
*/
export function SearchBox({ defaultValue = "", large = false, autoFocus = false, browseType }: { defaultValue?: string; large?: boolean; autoFocus?: boolean; browseType?: string }) {
const t = useTranslations("search");
const locale = useLocale();
const router = useRouter();
const id = useId();
const [query, setQuery] = useState(defaultValue);
const [item, setItem] = useState<WordSummary | null>(null);
const [itemQuery, setItemQuery] = useState("");
const [open, setOpen] = useState(false);
const [active, setActive] = useState(-1);
const [composing, setComposing] = useState(false);
const cacheRef = useRef(new Map<string, CacheEntry>());
const requestRef = useRef(0);
const composingRef = useRef(false);
const imeConfirmRef = useRef(false);
useEffect(() => setQuery(defaultValue), [defaultValue]);

useEffect(() => {
setItem(null);
setItemQuery("");
setActive(-1);
if (!open || composing ||!query.trim()) return;
const cache = cacheRef.current;
// Keyed on the normalized query (trim + NFC), like the server: "你好" and
// "你好 " share one entry and one fetch.
const key = normalizeDictionaryQuery(query);
const cached = cache.get(key);
if (cached && Date.now() - cached.at < (cached.item? CLIENT_CACHE_POSITIVE_TTL: CLIENT_CACHE_NEGATIVE_TTL)) {
// Refresh LRU position on hit: a hot entry survives later eviction.
cache.delete(key);
cache.set(key, cached);
setItem(cached.item);
setItemQuery(query);
return;
}
if (cached) cache.delete(key);
const controller = new AbortController();
const requested = query;
// Generation counter: the effect re-runs per query, so a response only
// applies while it is still the latest request (an aborted fetch rejects,
// but a response that arrives after a newer request started must not win).
const generation = ++requestRef.current;
const timer = setTimeout(() => {
fetch(`/api/search?mode=suggest&q=${encodeURIComponent(requested)}`, { signal: controller.signal})
.then((r) => r.ok? r.json(): Promise.reject())
.then((data) => {
if (controller.signal.aborted || generation !== requestRef.current) return;
const found = (data.items?.[0]?? null) as WordSummary | null;
if (cache.size >= CLIENT_CACHE_MAX) {
const oldest = cache.keys().next().value;
if (oldest!== undefined) cache.delete(oldest);
}
cache.set(key, { at: Date.now(), item: found});
setItem(found);
setItemQuery(requested);
})
.catch(() => undefined);
}, 200);
return () => { clearTimeout(timer); controller.abort();};
}, [query, open, composing]);

const suggestion = item && itemQuery === query? item: null;
const visibleSuggestion = open && !composing && suggestion? suggestion: null;
const visibleSuggestionGloss = visibleSuggestion
? dictionaryGloss(locale, visibleSuggestion.meaningEn, visibleSuggestion.meaningVi)
: null;

function goTo(word: WordSummary) {
if (!visibleSuggestion || visibleSuggestion.id !== word.id) return;
setOpen(false);
router.push(`/dictionary/${word.id}`);
}

return (
<form action="/dictionary" role="search" className="mx-auto flex w-full max-w-3xl gap-2" onPointerDown={() => { imeConfirmRef.current = false;}} onSubmit={(e) => {
if (composingRef.current || imeConfirmRef.current) {
e.preventDefault();
return;
}
if (active === 0 && visibleSuggestion) {
e.preventDefault();
goTo(visibleSuggestion);
}
setOpen(false);
}} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);}}>
{browseType && <input type="hidden" name="type" value={browseType} />}
<div className="relative min-w-0 flex-1">
<Search className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" size={large? 22: 18} />
<input name="q" type="search" role="combobox" value={query} autoFocus={autoFocus} autoComplete="off" maxLength={100}
placeholder={t("placeholder")} aria-label={t("placeholder")} aria-controls={id} aria-expanded={visibleSuggestion !== null}
aria-activedescendant={active === 0 && visibleSuggestion? `${id}-0`: undefined}
onChange={(e) => { setQuery(e.target.value); setOpen(true);}} onFocus={() => setOpen(true)}
onCompositionStart={() => {
composingRef.current = true;
imeConfirmRef.current = false;
requestRef.current += 1;
setComposing(true);
setOpen(false);
setActive(-1);
}}
onCompositionEnd={(e) => { composingRef.current = false; setComposing(false); setQuery(e.currentTarget.value); setOpen(true);}}
onKeyDown={(e) => {
const imeOwnsKey = composingRef.current || e.nativeEvent.isComposing || e.keyCode === 229;
if (imeOwnsKey) {
if (e.key === "Enter") imeConfirmRef.current = true;
return;
}
imeConfirmRef.current = false;
if (e.key === "Escape") { setOpen(false); setActive(-1);}
if ((e.key === "ArrowDown" || e.key === "ArrowUp") && visibleSuggestion) {
e.preventDefault();
setActive(0);
}
}} onKeyUp={() => {
if (imeConfirmRef.current) window.setTimeout(() => { imeConfirmRef.current = false; }, 0);
}} className={`input min-w-0 text-base pl-11! ${large? "h-14 py-0! text-lg! shadow-sm": "h-11 py-0!"}`} />
{visibleSuggestion && <ul id={id} role="listbox" aria-label={t("suggestions")} className="absolute inset-x-0 top-full z-40 mt-2 overflow-hidden rounded-xl border border-line bg-white shadow-lg">
<li key={visibleSuggestion.id} id={`${id}-0`} role="option" aria-selected={active === 0} onPointerDown={(e) => e.preventDefault()} onClick={() => goTo(visibleSuggestion)}
className={`cursor-pointer px-4 py-3 text-left hover:bg-paper ${active === 0? "bg-brand-soft": ""}`}>
<span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
<span className="hanzi text-xl font-semibold">{visibleSuggestion.simplified}</span>
{visibleSuggestion.traditional!== visibleSuggestion.simplified && <span className="hanzi text-lg text-muted">{visibleSuggestion.traditional}</span>}
<TonePinyin text={visibleSuggestion.pinyin} />
<span className="ml-auto shrink-0"><HskBadge level={visibleSuggestion.hskLevel} /></span>
</span>
{visibleSuggestionGloss && <span className="block truncate text-sm text-muted">{visibleSuggestionGloss}</span>}
</li>
</ul>}
</div>
<button type="submit" className={`btn btn-primary min-h-0! shrink-0 py-0! shadow-none! active:translate-y-0! ${large? "h-14 px-6 text-base": "h-11"}`}>{t("button")}</button>
</form>
);
}
