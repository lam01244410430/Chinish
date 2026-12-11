export const LOCALES = ["vi", "en", "zh"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "vi";
export const LOCALE_COOKIE = "locale";
export const LOCALE_NAMES: Record<Locale, string> = { vi: "Tiếng Việt", en: "English", zh: "中文" };

export const isLocale = (v: unknown): v is Locale => LOCALES.includes(v as Locale);

/** Meaning in the dictionary language, not the UI chrome language:
 *  Vietnamese UI → Vietnamese meanings; English and Chinese UI → English
 *  meanings (the Chinese UI is a Chinese–English dictionary; the DB stores
 *  no Chinese glosses). Lam 2026-12-11 18:30. */
export function pickMeaning(locale: string, en: string | null | undefined, vi: string | null | undefined): string {
  return (locale === "vi" ? vi || en : en || vi) || "";
}
