import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { parseTatoebaSubset } from "@/lib/tatoeba";
import { normalizeTatoebaHansColumn } from "./tatoeba-hans";

const sourcePath = path.join(process.cwd(), "data", "sources", "tatoeba", "examples.tsv.gz");
const original = gunzipSync(readFileSync(sourcePath)).toString("utf8");
const normalized = normalizeTatoebaHansColumn(original);
const before = parseTatoebaSubset(original);
const after = parseTatoebaSubset(normalized);

if (before.length !== after.length) throw new Error("Tatoeba row count changed during normalization.");

let changed = 0;
for (const [index, sentence] of before.entries()) {
  const next = after[index]!;
  const { hans: beforeHans, ...beforeFields } = sentence;
  const { hans: afterHans, ...afterFields } = next;
  if (JSON.stringify(beforeFields) !== JSON.stringify(afterFields)) {
    throw new Error(`Non-Hans Tatoeba fields changed for sentence ${sentence.cmnId}.`);
  }
  if (beforeHans !== afterHans) changed++;
}

if (original !== normalized) {
  writeFileSync(sourcePath, gzipSync(Buffer.from(normalized, "utf8"), { level: 9 }));
}

console.log(`Normalized Hans text for ${changed} of ${before.length} Tatoeba sentences.`);
