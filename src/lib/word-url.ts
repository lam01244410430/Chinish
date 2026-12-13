/** Canonical word page URL: the hanzi itself, never the database id. */
export function wordHref(simplified: string, pinyinNumbered?: string, traditional?: string): string {
  const base = `/dictionary/${encodeURIComponent(simplified)}`;
  const params = new URLSearchParams();
  if (pinyinNumbered) params.set("p", pinyinNumbered);
  if (traditional && traditional !== simplified) params.set("t", traditional);
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}
