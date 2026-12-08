import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { gzipSync } from "node:zlib";
import { normalizeTatoebaHans, tsvField } from "./tatoeba-hans";

const BASE_URL = "https://downloads.tatoeba.org/exports/per_language";
const EXPORTS = [
  "cmn_sentences_detailed.tsv.bz2",
  "vie_sentences_detailed.tsv.bz2",
  "eng_sentences_detailed.tsv.bz2",
  "cmn-vie_links.tsv.bz2",
  "cmn-eng_links.tsv.bz2",
  "eng-vie_links.tsv.bz2",
  "cmn_transcriptions.tsv.bz2",
] as const;
const OUTPUT_DIR = path.join(process.cwd(), "data", "sources", "tatoeba");

type Sentence = { text: string; author: string };
type Transcription = { hans?: string; latn?: string };
type SelectedSentence = {
  cmnId: string;
  cmnText: string;
  cmnAuthor: string;
  hans: string;
  latn: string;
  vieId: string;
  vieText: string;
  vieAuthor: string;
  viaEngId: string;
  engId: string;
  engText: string;
  engAuthor: string;
};

async function* bzipLines(filePath: string): AsyncGenerator<string> {
  const child = spawn("python3", [
    "-c",
    "import bz2,sys\nwith bz2.open(sys.argv[1], 'rt', encoding='utf-8', newline='') as f:\n for line in f: sys.stdout.write(line)",
    filePath,
  ], { stdio: ["ignore", "pipe", "inherit"] });
  const exit = new Promise<number>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) => resolve(code ?? -1));
  });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  for await (const line of lines) yield line.replace(/\r$/, "");
  const code = await exit;
  if (code !== 0) throw new Error(`python3 failed to decompress ${filePath} (exit ${code})`);
}

async function download(fileName: string, destination: string) {
  const response = await fetch(`${BASE_URL}/${fileName}`);
  if (!response.ok || !response.body) throw new Error(`Tatoeba download failed for ${fileName}: ${response.status}`);
  await pipeline(Readable.fromWeb(response.body as unknown as NodeReadableStream<Uint8Array>), createWriteStream(destination));
}

async function resolveExports(tempDir: string): Promise<Map<string, string>> {
  const cacheDir = process.env.TATOEBA_CACHE_DIR;
  const paths = new Map<string, string>();
  for (const name of EXPORTS) {
    const cached = cacheDir ? path.join(cacheDir, name) : "";
    if (cached && existsSync(cached)) {
      paths.set(name, cached);
      continue;
    }
    const destination = path.join(tempDir, name);
    await download(name, destination);
    paths.set(name, destination);
  }
  return paths;
}

function sha256(filePath: string): string {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

async function readDetails(filePath: string, keepIds?: Set<string>) {
  const details = new Map<string, Sentence>();
  let rows = 0;
  for await (const line of bzipLines(filePath)) {
    rows++;
    const fields = line.split("\t");
    const id = fields[0];
    if (id === undefined || (keepIds && !keepIds.has(id))) continue;
    details.set(id, {
      text: fields[2] ?? "",
      author: fields[3] === "\\N" ? "" : fields[3] ?? "",
    });
  }
  return { details, rows };
}

async function readLinks(filePath: string, keepFirst?: Set<string>, keepSecond?: Set<string>) {
  const links = new Map<string, string[]>();
  let rows = 0;
  for await (const line of bzipLines(filePath)) {
    rows++;
    const [first, second] = line.split("\t");
    if (first === undefined || second === undefined || (keepFirst && !keepFirst.has(first)) || (keepSecond && !keepSecond.has(second))) continue;
    const values = links.get(first);
    if (values) values.push(second);
    else links.set(first, [second]);
  }
  return { links, rows };
}

function compareIds(left: string, right: string): number {
  const a = BigInt(left);
  const b = BigInt(right);
  return a < b ? -1 : a > b ? 1 : 0;
}

async function readTranscriptions(filePath: string, keepIds: Set<string>) {
  const transcriptions = new Map<string, Transcription>();
  let rows = 0;
  for await (const line of bzipLines(filePath)) {
    rows++;
    const [id, , script, , value] = line.split("\t");
    if (!id || !keepIds.has(id) || !script || value === undefined || (script !== "Hans" && script !== "Latn")) continue;
    const entry = transcriptions.get(id) ?? {};
    if (script === "Hans") entry.hans = value;
    else entry.latn = value;
    transcriptions.set(id, entry);
  }
  return { transcriptions, rows };
}

function authorRef(language: string, id: string, author: string): string {
  return `${language}#${id}${author ? ` ${author}` : ""}`;
}

function sourceMarkdown(
  date: string,
  stats: Map<string, { sha256: string; rows: number }>,
  sentences: SelectedSentence[],
) {
  const direct = sentences.filter((sentence) => !sentence.viaEngId).length;
  const fileRows = EXPORTS.map((name) => {
    const item = stats.get(name)!;
    return `| [${name}](${BASE_URL}/${name}) | ${item.sha256} | ${item.rows} |`;
  }).join("\n");
  return `# Tatoeba source subset

- Downloaded: ${date}
- Licence: [CC BY 2.0 FR](https://creativecommons.org/licenses/by/2.0/fr/)
- Selected sentences: ${sentences.length} (${direct} direct cmn→vie, ${sentences.length - direct} via cmn→eng→vie)
- Subset: \`examples.tsv.gz\`, one row per selected Mandarin sentence; columns are \`cmn_id, cmn_text, cmn_author, hans, latn, vie_id, vie_text, vie_author, via_eng_id, eng_id, eng_text, eng_author\`.
- Hans transcription: \`hans\` is normalized with \`OpenCC.Converter({ from: "t", to: "cn" })\` from \`opencc-js@1.4.2\`; \`cmn_text\` remains unchanged.
- Inputs: the seven exports consumed by the Python prototype. The feature brief says eight, but lists and uses seven.
- Rebuild with \`pnpm data:tatoeba\`; the script uses \`TATOEBA_CACHE_DIR\` when set and otherwise downloads the exports.
- Decompression uses Python 3's standard-library \`bz2\` module.

| Export | SHA-256 | Rows |
|---|---|---:|
${fileRows}
`;
}

async function buildSubset(paths: Map<string, string>) {
  const stats = new Map<string, { sha256: string; rows: number }>();
  const record = (name: string, rows: number) => stats.set(name, { sha256: sha256(paths.get(name)!), rows });

  const cmnResult = await readDetails(paths.get("cmn_sentences_detailed.tsv.bz2")!);
  const vieResult = await readDetails(paths.get("vie_sentences_detailed.tsv.bz2")!);
  record("cmn_sentences_detailed.tsv.bz2", cmnResult.rows);
  record("vie_sentences_detailed.tsv.bz2", vieResult.rows);

  const directResult = await readLinks(
    paths.get("cmn-vie_links.tsv.bz2")!,
    new Set(cmnResult.details.keys()),
    new Set(vieResult.details.keys()),
  );
  const cmnEnglishResult = await readLinks(paths.get("cmn-eng_links.tsv.bz2")!, new Set(cmnResult.details.keys()));
  const neededEnglishIds = new Set([...cmnEnglishResult.links.values()].flat());
  const englishResult = await readDetails(paths.get("eng_sentences_detailed.tsv.bz2")!, neededEnglishIds);
  const englishVietnameseResult = await readLinks(
    paths.get("eng-vie_links.tsv.bz2")!,
    new Set(englishResult.details.keys()),
    new Set(vieResult.details.keys()),
  );
  record("cmn-vie_links.tsv.bz2", directResult.rows);
  record("cmn-eng_links.tsv.bz2", cmnEnglishResult.rows);
  record("eng_sentences_detailed.tsv.bz2", englishResult.rows);
  record("eng-vie_links.tsv.bz2", englishVietnameseResult.rows);

  const transcriptionResult = await readTranscriptions(
    paths.get("cmn_transcriptions.tsv.bz2")!,
    new Set(cmnResult.details.keys()),
  );
  record("cmn_transcriptions.tsv.bz2", transcriptionResult.rows);

  const selected: SelectedSentence[] = [];
  for (const [cmnId, cmn] of cmnResult.details) {
    const transcription = transcriptionResult.transcriptions.get(cmnId);
    if (!transcription?.latn) continue;
    const englishIds = [...(cmnEnglishResult.links.get(cmnId) ?? [])]
      .filter((id) => englishResult.details.has(id))
      .sort(compareIds);
    const directIds = [...(directResult.links.get(cmnId) ?? [])].sort(compareIds);
    let vieId = directIds[0];
    let viaEngId = "";
    if (!vieId) {
      for (const engId of englishIds) {
        const candidates = [...(englishVietnameseResult.links.get(engId) ?? [])].sort(compareIds);
        if (candidates.length) {
          vieId = candidates[0];
          viaEngId = engId;
          break;
        }
      }
    }
    if (!vieId) continue;
    const engId = viaEngId || englishIds[0] || "";
    const vie = vieResult.details.get(vieId);
    const eng = englishResult.details.get(engId);
    if (!vie) continue;
    selected.push({
      cmnId,
      cmnText: cmn.text,
      cmnAuthor: cmn.author,
      hans: normalizeTatoebaHans(transcription.hans ?? cmn.text),
      latn: transcription.latn,
      vieId,
      vieText: vie.text,
      vieAuthor: vie.author,
      viaEngId,
      engId,
      engText: eng?.text ?? "",
      engAuthor: eng?.author ?? "",
    });
  }
  return { selected, stats };
}

async function main() {
  const tempDir = mkdtempSync(path.join(tmpdir(), "chinish-tatoeba-"));
  try {
    const paths = await resolveExports(tempDir);
    const { selected, stats } = await buildSubset(paths);
    const rows = selected.map((sentence) => [
      sentence.cmnId,
      sentence.cmnText,
      sentence.cmnAuthor,
      sentence.hans,
      sentence.latn,
      sentence.vieId,
      sentence.vieText,
      sentence.vieAuthor,
      sentence.viaEngId,
      sentence.engId,
      sentence.engText,
      sentence.engAuthor,
    ].map(tsvField).join("\t"));
    mkdirSync(OUTPUT_DIR, { recursive: true });
    writeFileSync(path.join(OUTPUT_DIR, "examples.tsv.gz"), gzipSync(Buffer.from(`${rows.join("\n")}\n`, "utf8"), { level: 9 }));
    writeFileSync(
      path.join(OUTPUT_DIR, "SOURCE.md"),
      sourceMarkdown(new Date().toISOString().slice(0, 10), stats, selected),
    );
    const direct = selected.filter((sentence) => !sentence.viaEngId).length;
    console.log(`Tatoeba sentences: ${selected.length}; direct ${direct}; via English ${selected.length - direct}`);
    console.log(`Wrote ${path.join(OUTPUT_DIR, "examples.tsv.gz")}`);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
