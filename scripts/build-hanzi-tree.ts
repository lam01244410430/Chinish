import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const sourceCommit = "bddc96d41bef78427ed0e034e9f7e31d71fd1b92";
const sourceUrl = `https://raw.githubusercontent.com/skishore/makemeahanzi/${sourceCommit}/dictionary.txt`;
const outputPath = path.join(__dirname, "..", "src", "data", "hanzi-tree.json");

type SourceEntry = { character: string; decomposition: string; radical: string };

async function main() {
  const response = await fetch(sourceUrl);
  if (!response.ok) throw new Error(`Could not download dictionary.txt: ${response.status} ${response.statusText}`);
  const source = await response.text();
  const entries: Record<string, { d: string; r: string }> = {};
  let sourceCount = 0;

  for (const line of source.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const row = JSON.parse(line) as SourceEntry;
    sourceCount += 1;
    if (!row.character || !row.decomposition || !row.radical) {
      throw new Error(`Invalid dictionary entry: ${line}`);
    }
    if (row.decomposition.startsWith("？")) continue;
    entries[row.character] = { d: row.decomposition, r: row.radical };
  }

  const sortedEntries = Object.fromEntries(
    Object.entries(entries).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0),
  );
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(sortedEntries)}\n`);
  console.log(`Generated Hanzi tree from ${sourceCount} rows: ${Object.keys(sortedEntries).length} entries (makemeahanzi ${sourceCommit}).`);
}

void main();
