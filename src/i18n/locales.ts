export const LOCALES = ["vi", "en", "zh"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "vi";
export const LOCALE_COOKIE = "locale";
export const LOCALE_NAMES: Record<Locale, string> = { vi: "Tiếng Việt", en: "English", zh: "中文" };

export const isLocale = (v: unknown): v is Locale => LOCALES.includes(v as Locale);

/** Meaning in the UI language, falling back to the other language when missing. */
export function pickMeaning(locale: string, en: string | null | undefined, vi: string | null | undefined): string {
  return (locale === "vi" ? vi || en : en || vi) || "";
}
