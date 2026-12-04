import { readFile } from "node:fs/promises";
import path from "node:path";

const DATA_DIR = path.join(process.cwd(), "node_modules", "hanzi-writer-data");

/** Stroke data for one character, served from the bundled hanzi-writer-data (Make Me a Hanzi). */
export async function GET(_req: Request, { params }: { params: Promise<{ char: string }> }) {
  const { char } = await params;
  // One Han character only; this also keeps the value from being used as a path.
  if ([...char].length !== 1 || !/^\p{Script=Han}$/u.test(char)) {
    return Response.json({ error: { code: "bad_request", message: "Expected one Han character" } }, { status: 400 });
  }
  try {
    const json = await readFile(path.join(DATA_DIR, `${char}.json`), "utf8");
    return new Response(json, {
      headers: { "content-type": "application/json", "cache-control": "public, max-age=31536000, immutable" },
    });
  } catch {
    return Response.json({ error: { code: "not_found", message: "No stroke data" } }, { status: 404 });
  }
}
