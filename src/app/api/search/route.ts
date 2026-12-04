import { respond } from "@/server/api";
import { searchWords } from "@/server/search";

export const GET = (req: Request) =>
  respond(async () => {
    const url = new URL(req.url);
    return searchWords(url.searchParams.get("q") ?? "", Number(url.searchParams.get("page") ?? "1"));
  });
