/** Canonical word page URL: the hanzi itself, never the database id. */
export function wordHref(simplified: string, pinyinNumbered?: string, traditional?: string): string {
  const base = `/dictionary/${encodeURIComponent(simplified)}`;
  const params = new URLSearchParams();
  if (pinyinNumbered) params.set("p", pinyinNumbered.trim().replace(/\s+/g, " "));
  // t is emitted even when equal to simplified: 后 empress (t=后) vs
  // 後 after (t=後) share p=hou4 and differ only in traditional.
  if (traditional) params.set("t", traditional);
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}
