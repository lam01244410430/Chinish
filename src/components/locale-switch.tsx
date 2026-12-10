"use client";

import { useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import { LOCALE_COOKIE, LOCALE_NAMES, LOCALES, type Locale } from "@/i18n/locales";

// Three-segment pill [VI] [EN] [中文]: the active locale is the red
// segment, the others are plain. Same semantics as the old select — a
// `locale` cookie plus router.refresh() — so switching never loses client
// state (e.g. an open contribution draft).
const SHORT_LABEL: Record<Locale, string> = { vi: "VI", en: "EN", zh: "中文" };

export function LocaleSwitch({ label }: { label: string }) {
  const locale = useLocale();
  const router = useRouter();
  function switchTo(next: Locale) {
    if (next === locale) return;
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }
  return (
    <div className="inline-flex min-h-11 items-center rounded-full border border-line bg-white p-0.5 sm:min-h-9" role="group" aria-label={label}>
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => switchTo(l)}
          aria-pressed={locale === l}
          aria-label={LOCALE_NAMES[l]}
          className={`min-h-10 rounded-full px-2 text-sm font-bold sm:min-h-8 sm:px-2.5 ${locale === l ? "bg-brand text-white" : "text-muted hover:text-ink"}`}
        >
          {SHORT_LABEL[l]}
        </button>
      ))}
    </div>
  );
}
