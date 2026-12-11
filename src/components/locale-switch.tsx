"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check, Languages } from "lucide-react";
import { useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import { LOCALE_COOKIE, LOCALE_NAMES, LOCALES, type Locale } from "@/i18n/locales";

// Language switcher: an icon-only dropdown (shadcn/ui Dropdown Menu pattern,
// built on its @radix-ui/react-dropdown-menu primitive in the project's own
// styling). The site is for learning Chinese, so no 中文 text button — a
// `Languages` icon opens a menu with the full locale names. Same semantics
// as the old three-segment pill: a `locale` cookie plus router.refresh(),
// so switching never loses client state (e.g. an open contribution draft).
export function LocaleSwitch({ label }: { label: string }) {
  const locale = useLocale();
  const router = useRouter();
  function switchTo(next: Locale) {
    if (next === locale) return;
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }
  return (
    // Non-modal: a modal dropdown scroll-locks the body (Radix injects
    // margin-right = scrollbar width on body[data-scroll-locked]). On the
    // homepage the viewport scrollbar stays put, so that margin just
    // narrows the page and shifts the floating header left. Non-modal
    // still closes on outside click / Escape.
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={label}
          title={label}
          className="inline-grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-white text-muted transition-colors hover:bg-paper hover:text-ink data-[state=open]:bg-paper data-[state=open]:text-ink"
        >
          <Languages size={18} aria-hidden />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          sideOffset={8}
          align="end"
          className="z-50 min-w-44 overflow-hidden rounded-xl border border-line bg-white p-1 shadow-lg"
        >
          <DropdownMenu.RadioGroup value={locale} onValueChange={(value) => switchTo(value as Locale)}>
            {LOCALES.map((l) => (
              <DropdownMenu.RadioItem
                key={l}
                value={l}
                className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-ink outline-none select-none data-[highlighted]:bg-paper"
              >
                <span className="grid w-4 shrink-0 place-items-center">
                  <DropdownMenu.ItemIndicator>
                    <Check size={16} className="text-brand" aria-hidden />
                  </DropdownMenu.ItemIndicator>
                </span>
                {LOCALE_NAMES[l]}
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
