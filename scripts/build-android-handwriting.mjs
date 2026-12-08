import { createReadStream, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { runInNewContext } from "node:vm";

const [, , input] = process.argv;
if (!input) throw new Error("Pass the Make Me a Hanzi graphics.txt filename");
const context = { window: {} };
runInNewContext(readFileSync(new URL("../mobile/www/handwriting.js", import.meta.url), "utf8"), context);
const { encode } = context.window.chinishHandwriting;
const templates = [];
for await (const line of createInterface({ input: createReadStream(input), crlfDelay: Infinity })) {
  if (!line) continue;
  const { character, medians } = JSON.parse(line);
  if (!medians.length || medians.some((stroke) => !stroke.length)) continue;
  const strokes = medians.map((stroke) => stroke.map(([x, y]) => [x, -y]));
  (templates[strokes.length] ||= []).push([character, encode(strokes)]);
}
writeFileSync(new URL("../mobile/www/handwriting-templates.json", import.meta.url), JSON.stringify(templates) + "\n");
