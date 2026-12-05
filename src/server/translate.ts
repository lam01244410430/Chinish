/**
 * Google Translate sentence translation for the unknown-phrase sentence view.
 *
 * PENDING API KEY: the key is read from the `GOOGLE_TRANSLATE_API_KEY`
 * environment variable only — no key is stored in code or in this repo.
 * When the key is absent (or the request fails), this returns null and the
 * caller falls back to the dictionary-backed word-by-word gloss view.
 * Raw query text is sent to Google only when the key is configured.
 */
export type SentenceTranslation = { text: string; sourceLang: string | null };

const ENDPOINT = "https://translation.googleapis.com/language/translate/v2";

export async function translateSentence(text: string, target: "vi" | "en"): Promise<SentenceTranslation | null> {
  const key = process.env.GOOGLE_TRANSLATE_API_KEY?.trim();
  if (!key || !text.trim()) return null;
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ q: text, target, format: "text", key }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      data?: { translations?: { translatedText?: string; detectedSourceLanguage?: string }[] };
    };
    const first = data.data?.translations?.[0];
    if (!first?.translatedText) return null;
    return { text: first.translatedText, sourceLang: first.detectedSourceLanguage ?? null };
  } catch {
    return null;
  }
}
