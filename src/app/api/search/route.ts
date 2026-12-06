import { respond } from "@/server/api";
import { findExactWord, safePageNumber, searchWords } from "@/server/search";

export const GET = (req: Request) =>
  respond(async () => {
    const url = new URL(req.url);
    const q = url.searchParams.get("q") ?? "";
    if (url.searchParams.get("mode") === "suggest") {
      // Exact suggestion only: zero or one item, never a broad list.
      if (!q.trim()) return { items: [] };
      const word = await findExactWord(q);
      return { items: word ? [word] : [] };
    }
    return searchWords(q, safePageNumber(Number(url.searchParams.get("page") ?? "1")));
  });
