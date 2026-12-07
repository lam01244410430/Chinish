"use client";

import { Globe } from "lucide-react";
import { useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import { LOCALE_COOKIE, LOCALE_NAMES, LOCALES } from "@/i18n/locales";

export function LocaleSwitch({ label }: { label: string }) {
  const locale = useLocale();
  const router = useRouter();
  return (
    <label className="inline-flex min-h-11 min-w-11 items-center gap-1 text-sm text-muted sm:min-h-9">
      <Globe size={16} className="hidden sm:block" aria-hidden />
      <span className="sr-only">{label}</span>
      <select
        value={locale}
        aria-label={label}
        onChange={(e) => {
          document.cookie = `${LOCALE_COOKIE}=${e.target.value}; path=/; max-age=31536000; samesite=lax`;
          router.refresh();
        }}
        className="min-h-11 rounded-lg bg-transparent py-1 text-base! text-ink outline-none sm:min-h-9"
      >
        {LOCALES.map((l) => <option key={l} value={l}>{LOCALE_NAMES[l]}</option>)}
      </select>
    </label>
  );
}
