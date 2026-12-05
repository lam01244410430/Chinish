"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { pickMeaning } from "@/i18n/locales";
import type { WordSummary } from "@/server/types";
import { TonePinyin } from "./tone-pinyin";

export function SearchBox({ defaultValue = "", large = false, autoFocus = false }: { defaultValue?: string; large?: boolean; autoFocus?: boolean }) {
  const t = useTranslations("search");
  const locale = useLocale();
  const router = useRouter();
  const id = useId();
  const [query, setQuery] = useState(defaultValue);
  const [items, setItems] = useState<WordSummary[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  useEffect(() => setQuery(defaultValue), [defaultValue]);
  useEffect(() => {
    setItems([]);
    setActive(-1);
    if (!open || !query.trim()) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal: controller.signal })
        .then((r) => r.ok ? r.json() : Promise.reject())
        .then((data) => { if (!controller.signal.aborted) setItems(data.items.slice(0, 6)); })
        .catch(() => undefined);
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, open]);
  return (
    <form action="/dictionary" role="search" className="flex w-full gap-2" onSubmit={(e) => {
      if (open && active >= 0 && items[active]) {
        e.preventDefault();
        router.push(`/dictionary/${items[active]!.id}`);
      }
      setOpen(false);
    }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" size={large ? 22 : 18} />
        <input name="q" type="search" value={query} autoFocus={autoFocus} autoComplete="off" maxLength={100}
          placeholder={t("placeholder")} aria-label={t("placeholder")} aria-controls={id}
          aria-activedescendant={active >= 0 && items[active] ? `${id}-${active}` : undefined}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape") { setOpen(false); setActive(-1); }
            if ((e.key === "ArrowDown" || e.key === "ArrowUp") && items.length) {
              e.preventDefault();
              setActive((a) => a === -1
                ? (e.key === "ArrowDown" ? 0 : items.length - 1)
                : (a + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length);
            }
          }} className={`input !pl-11 ${large ? "py-4 text-lg shadow-sm" : ""}`} />
        {open && items.length > 0 && <ul id={id} aria-label={t("suggestions")} className="absolute inset-x-0 top-full z-40 mt-2 divide-y divide-line overflow-hidden rounded-xl border border-line bg-white shadow-lg">
          {items.map((w, i) => <li key={w.id} id={`${id}-${i}`} className={active === i ? "bg-brand-soft" : ""}>
            <Link href={`/dictionary/${w.id}`} onClick={() => setOpen(false)} className="block px-4 py-3 hover:bg-paper">
              <span className="hanzi mr-3 text-xl font-semibold">{w.simplified}</span><TonePinyin text={w.pinyin} />
              <span className="block truncate text-sm text-muted">{pickMeaning(locale, w.meaningEn, w.meaningVi)}</span>
            </Link>
          </li>)}
        </ul>}
      </div>
      <button type="submit" className={`btn btn-primary ${large ? "px-6 text-base" : ""}`}>{t("button")}</button>
    </form>
  );
}
