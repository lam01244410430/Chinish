import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parse } from "csv-parse/sync";

type SourceRow = { char: string; hanviet: string; pinyin: string };
type HanVietIndex = {
  star: Record<string, string>;
  exact: Record<string, string>;
  base: Record<string, string>;
};

function parseReadings(value: string): string[] {
  const input = value.trim();
  if (!input.startsWith("[") || !input.endsWith("]")) throw new Error(`Invalid reading list: ${value}`);
  const readings: string[] = [];
  let offset = 1;
  const end = input.length - 1;

  const skipWhitespace = () => {
    while (offset < end && /\s/.test(input[offset]!)) offset += 1;
  };

  while (offset < end) {
    skipWhitespace();
    if (offset >= end) break;
    const quote = input[offset]!;
    if (quote !== "'" && quote !== "\"") throw new Error(`Invalid reading list: ${value}`);
    offset += 1;
    let reading = "";
    let closed = false;
    while (offset < end) {
      const char = input[offset]!;
      if (char === "\\") {
        const escaped = input[offset + 1];
        if (escaped === undefined || offset + 1 >= end) throw new Error(`Invalid reading list: ${value}`);
        reading += escaped;
        offset += 2;
      } else if (char === quote) {
        offset += 1;
        closed = true;
        break;
      } else {
        reading += char;
        offset += 1;
      }
    }
    if (!closed || !reading) throw new Error(`Invalid reading list: ${value}`);
    readings.push(reading);
    skipWhitespace();
    if (offset < end) {
      if (input[offset] !== ",") throw new Error(`Invalid reading list: ${value}`);
      offset += 1;
    }
  }

  return readings;
}

function sortedRecord(record: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(record).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0));
}

const sourcePath = path.join(__dirname, "..", "data", "sources", "hanviet.csv");
const outputPath = path.join(__dirname, "..", "src", "data", "hanviet.json");
const rows = parse(readFileSync(sourcePath, "utf8"), { bom: true, columns: true, skip_empty_lines: true }) as SourceRow[];
const star: Record<string, string> = {};
const exact: Record<string, string> = {};
const baseGroups = new Map<string, { unambiguous: boolean; readings: Set<string> }>();
const seen = new Set<string>();
const starChars = new Set<string>();
const specificChars = new Set<string>();

for (const row of rows) {
  const char = row.char.trim();
  const pinyin = row.pinyin.trim().toLowerCase();
  if ([...char].length !== 1 || !pinyin) throw new Error(`Invalid source row: ${JSON.stringify(row)}`);
  const rowKey = `${char}|${pinyin}`;
  if (seen.has(rowKey)) throw new Error(`Duplicate source key: ${rowKey}`);
  seen.add(rowKey);

  const readings = parseReadings(row.hanviet);
  if (pinyin === "*") {
    starChars.add(char);
    if (readings.length === 1) star[char] = readings[0]!;
    continue;
  }

  specificChars.add(char);
  if (readings.length === 1) exact[rowKey] = readings[0]!;

  const toneless = pinyin.replace(/\d$/, "");
  const baseKey = `${char}|${toneless}`;
  const group = baseGroups.get(baseKey) ?? { unambiguous: true, readings: new Set<string>() };
  if (readings.length !== 1) group.unambiguous = false;
  else group.readings.add(readings[0]!);
  baseGroups.set(baseKey, group);
}

for (const char of starChars) {
  if (specificChars.has(char)) throw new Error(`Character has both star and specific readings: ${char}`);
}

const base: Record<string, string> = {};
for (const [key, group] of baseGroups) {
  if (group.unambiguous && group.readings.size === 1) base[key] = [...group.readings][0]!;
}

const index: HanVietIndex = {
  star: sortedRecord(star),
  exact: sortedRecord(exact),
  base: sortedRecord(base),
};
writeFileSync(outputPath, `${JSON.stringify(index, null, 2)}\n`);
console.log(`Generated Hán-Việt index from ${rows.length} rows: ${Object.keys(star).length} star, ${Object.keys(exact).length} exact, ${Object.keys(base).length} base.`);
