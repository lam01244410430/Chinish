import { NextResponse } from "next/server";
import { respond } from "@/server/api";
import { findExactWord, safePageNumber, searchWords } from "@/server/search";

// Dictionary content is public and identical for every user, so anonymous
// search results may be shared at the CDN edge. Admin edits become visible
// within a minute; users always see a fresh-first response thanks to SWR.
const CACHE = { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } as const;

export const GET = (req: Request) =>
  respond(async () => {
    const url = new URL(req.url);
    const q = url.searchParams.get("q") ?? "";
    if (url.searchParams.get("mode") === "suggest") {
      // Exact suggestion only: zero or one item, never a broad list.
      if (!q.trim()) return NextResponse.json({ items: [] }, { headers: CACHE });
      const word = await findExactWord(q);
      return NextResponse.json({ items: word ? [word] : [] }, { headers: CACHE });
    }
    return NextResponse.json(await searchWords(q, safePageNumber(Number(url.searchParams.get("page") ?? "1"))), { headers: CACHE });
  });
