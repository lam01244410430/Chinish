import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { parseTatoebaSubset } from "@/lib/tatoeba";

let hansBySentenceId: Map<string, string> | undefined;

export function tatoebaHans(sentenceId: string): string | undefined {
  if (!hansBySentenceId) {
    const sourcePath = path.join(process.cwd(), "data", "sources", "tatoeba", "examples.tsv.gz");
    hansBySentenceId = existsSync(sourcePath)
      ? new Map(parseTatoebaSubset(gunzipSync(readFileSync(sourcePath)).toString("utf8")).map((sentence) => [sentence.cmnId, sentence.hans]))
      : new Map();
  }
  return hansBySentenceId.get(sentenceId);
}
