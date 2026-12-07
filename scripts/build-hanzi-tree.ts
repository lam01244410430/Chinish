import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const sourceCommit = "bddc96d41bef78427ed0e034e9f7e31d71fd1b92";
const sourceUrl = `https://raw.githubusercontent.com/skishore/makemeahanzi/${sourceCommit}/dictionary.txt`;
const outputPath = path.join(__dirname, "..", "src", "data", "hanzi-tree.json");
const overridePath = path.join(__dirname, "..", "data", "hanzi-tree-overrides.json");

type SourceEntry = { character: string; decomposition: string; radical: string };
type Override = { d: string } | { atomic: true };

async function main() {
  const response = await fetch(sourceUrl);
  if (!response.ok) throw new Error(`Could not download dictionary.txt: ${response.status} ${response.statusText}`);
  const source = await response.text();
  const overrides = JSON.parse(await readFile(overridePath, "utf8")) as Record<string, Override>;
  const entries: Record<string, { d: string; r: string; atomic?: true }> = {};
  const sourceRadicals: Record<string, string> = {};
  const sourceJsonMissing = new Set<string>();
  let sourceCount = 0;

  for (const line of source.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const row = JSON.parse(line) as SourceEntry;
    sourceCount += 1;
    if (!row.character || !row.decomposition || !row.radical) {
      throw new Error(`Invalid dictionary entry: ${line}`);
    }
    sourceRadicals[row.character] = row.radical;
    if (row.decomposition.startsWith("？")) sourceJsonMissing.add(row.character);
    if (/[?？]/u.test(row.decomposition)) {
      entries[row.character] = {
        d: row.character,
        r: sourceJsonMissing.has(row.character) ? row.character : row.radical,
        atomic: true,
      };
      continue;
    }
    entries[row.character] = { d: row.decomposition, r: row.radical };
  }

  for (const [character, override] of Object.entries(overrides)) {
    const radical = sourceJsonMissing.has(character) ? character : sourceRadicals[character] ?? character;
    if ("atomic" in override) {
      entries[character] = { d: character, r: radical, atomic: true };
    } else {
      if (!override.d || /[?？]/u.test(override.d)) {
        throw new Error(`Invalid Hanzi tree override for ${character}: ${JSON.stringify(override)}`);
      }
      entries[character] = { d: override.d, r: radical };
    }
  }

  const sortedEntries = Object.fromEntries(
    Object.entries(entries).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0),
  );
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(sortedEntries)}\n`);
  console.log(`Generated Hanzi tree from ${sourceCount} rows and ${Object.keys(overrides).length} overrides: ${Object.keys(sortedEntries).length} entries (makemeahanzi ${sourceCommit}).`);
}

void main();
