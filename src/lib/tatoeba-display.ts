export const TATOEBA_LICENSE_URL = "https://creativecommons.org/licenses/by/2.0/fr/";

export function tatoebaSentenceUrl(sentenceId: string): string {
  return `https://tatoeba.org/sentences/show/${encodeURIComponent(sentenceId)}`;
}

export function isTatoebaSource(source: string): boolean {
  return source === "tatoeba" || source === "tatoeba-via-en";
}

export function tatoebaSentenceId(source: string, sourceRef: string | null, id: string): string | null {
  if (!isTatoebaSource(source)) return null;
  return /^cmn#(\d+)/.exec(sourceRef ?? "")?.[1] ?? /^tatoeba-(\d+)-/.exec(id)?.[1] ?? null;
}

export function tatoebaAuthors(sourceRef: string | null): string[] {
  return (sourceRef ?? "")
    .split(";")
    .map((part) => part.trim().replace(/^[a-z]+#\d+\s*/i, "").trim())
    .filter(Boolean);
}
