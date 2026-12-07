/**
 * Imports the dictionary: CC-CEDICT (English), CVDICT (Vietnamese) and the HSK 3.0 list.
 * Idempotent: rows are upserted by a deterministic id; re-running gives the same result.
 * Writes docs/import-log.md with row counts per HSK level and every discrepancy.
 */
import "dotenv/config";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import path from "node:path";
import { parse } from "csv-parse/sync";
import { PrismaClient } from "@prisma/client";
import { foldText, numberedToMarks, pinyinPlain, toGlosses } from "../src/lib/pinyin";
import { buildTatoebaExamples, parseTatoebaSubset } from "../src/lib/tatoeba";

const SRC = path.join(__dirname, "..", "data", "sources");
const HSK_COMMIT = "4ff9e3915ce87baaecd7ebe263085573a4ea3192";
const CVDICT_COMMIT = "c379d909e308343a247e51619f7839a2060a271c";
const EXPECTED: Record<string, number> = { "1": 500, "2": 772, "3": 973, "4": 1000, "5": 1071, "6": 1140, "7-9": 5636 };

type Entry = { trad: string; simp: string; pinyin: string; senses: string[] };
type HskRow = Record<
  "ID" | "Simplified" | "Traditional" | "Pinyin" | "POS" | "Level" | "WebNo" | "Variants" | "CEDICT",
  string
>;
type WordRow = {
  id: string;
  simplified: string;
  traditional: string;
  pinyin_numbered: string;
  pinyin_marks: string;
  pinyin_plain: string;
  pos: string[];
  meaning_en: string[];
  meaning_vi: string[];
  gloss_en: string[];
  gloss_vi: string[];
  search_en: string;
  search_vi: string;
  hsk_level: number | null;
  source: string;
};

const keyOf = (e: { trad: string; simp: string; pinyin: string }) => `${e.trad}|${e.simp}[${e.pinyin}]`;
const idOf = (key: string) => createHash("sha1").update(key).digest("hex").slice(0, 16);

function parseDict(text: string): { entries: Map<string, Entry>; date: string } {
  const entries = new Map<string, Entry>();
  let date = "";
  for (const line of text.split("\n")) {
    if (line.startsWith("#")) {
      const m = /^#! date=(.+)$/.exec(line.trim());
      if (m) date = m[1]!;
      continue;
    }
    const m = /^(\S+) (\S+) \[([^\]]*)\] \/(.*)\/\s*$/.exec(line);
    if (!m) continue;
    const e: Entry = { trad: m[1]!, simp: m[2]!, pinyin: m[3]!, senses: m[4]!.split("/").filter(Boolean) };
    const key = keyOf(e);
    const prev = entries.get(key);
    if (prev) prev.senses.push(...e.senses);
    else entries.set(key, e);
  }
  return { entries, date };
}

async function main() {
  const startedAt = new Date();
  const prisma = new PrismaClient();
  const cedict = parseDict(gunzipSync(readFileSync(path.join(SRC, "cedict.txt.gz"))).toString("utf8"));
  const cvdict = parseDict(gunzipSync(readFileSync(path.join(SRC, "cvdict.u8.gz"))).toString("utf8"));
  const hsk: HskRow[] = parse(readFileSync(path.join(SRC, "hsk30.csv"), "utf8"), { columns: true, bom: true });

  const words = new Map<string, WordRow>();
  for (const [key, e] of cedict.entries) {
    const vi = cvdict.entries.get(key)?.senses ?? [];
    words.set(key, {
      id: idOf(key),
      simplified: e.simp,
      traditional: e.trad,
      pinyin_numbered: e.pinyin,
      pinyin_marks: numberedToMarks(e.pinyin),
      pinyin_plain: pinyinPlain(e.pinyin),
      pos: [],
      meaning_en: e.senses,
      meaning_vi: vi,
      gloss_en: toGlosses(e.senses),
      gloss_vi: toGlosses(vi),
      search_en: foldText(e.senses.join(" | ")),
      search_vi: foldText(vi.join(" | ")),
      hsk_level: null,
      source: "cedict",
    });
  }

  // Fallback index for HSK keys whose pinyin capitalisation or tone differs from today's CC-CEDICT.
  const bySimp = new Map<string, string[]>();
  for (const [key, w] of words) {
    const list = bySimp.get(w.simplified);
    if (list) list.push(key);
    else bySimp.set(w.simplified, [key]);
  }

  const discrepancies: string[] = [];
  const perLevel: Record<string, number> = {};
  const noMeaning: string[] = [];
  const terms: Record<string, unknown>[] = [];

  for (const row of hsk) {
    const level = row.Level === "7-9" ? 7 : Number(row.Level);
    perLevel[row.Level] = (perLevel[row.Level] ?? 0) + 1;
    const variants = row.Variants ? (JSON.parse(row.Variants) as Record<string, string>[]) : null;
    const main = variants?.find((v) => !v.Example) ?? null;
    const simp = main?.Simplified ?? row.Simplified;
    const pinyin = main?.Pinyin ?? row.Pinyin;
    const keys = row.CEDICT ? row.CEDICT.split("/").filter(Boolean) : [];

    const resolved: string[] = [];
    for (const k of keys) {
      if (words.has(k)) {
        resolved.push(k);
        continue;
      }
      const want = /\[(.*)\]$/.exec(k)?.[1] ?? "";
      const kSimp = /\|([^[]+)\[/.exec(k)?.[1] ?? simp;
      const cands = bySimp.get(kSimp) ?? [];
      const hit =
        cands.find((c) => words.get(c)!.pinyin_numbered.toLowerCase() === want.toLowerCase()) ??
        cands.find((c) => words.get(c)!.pinyin_plain === pinyinPlain(want));
      if (hit) {
        resolved.push(hit);
        discrepancies.push(`${row.ID} ${row.Simplified}: CEDICT key \`${k}\` not in current CC-CEDICT, matched \`${hit}\``);
      } else {
        discrepancies.push(`${row.ID} ${row.Simplified}: CEDICT key \`${k}\` not in current CC-CEDICT, no match`);
      }
    }

    let wordKey = resolved[0];
    if (!wordKey) {
      // HSK term without a dictionary entry: keep it, without meanings.
      const trad = (main?.Traditional ?? row.Traditional).split("|")[0]!;
      wordKey = `hsk:${row.ID}`;
      words.set(wordKey, {
        id: idOf(wordKey),
        simplified: simp,
        traditional: trad,
        pinyin_numbered: pinyin,
        pinyin_marks: pinyin,
        pinyin_plain: pinyinPlain(pinyin),
        pos: [],
        meaning_en: [],
        meaning_vi: [],
        gloss_en: [],
        gloss_vi: [],
        search_en: "",
        search_vi: "",
        hsk_level: null,
        source: "hsk",
      });
      noMeaning.push(`${row.ID} ${row.Simplified} (${row.Pinyin})`);
    }
    for (const k of resolved.length ? resolved : [wordKey]) {
      const w = words.get(k)!;
      if (w.hsk_level === null || level < w.hsk_level) w.hsk_level = level;
    }
    const w = words.get(wordKey)!;
    for (const p of row.POS.split("/").filter(Boolean)) if (!w.pos.includes(p)) w.pos.push(p);

    terms.push({
      id: row.ID,
      word_id: w.id,
      level,
      level_label: row.Level,
      simplified_raw: row.Simplified,
      traditional_raw: row.Traditional,
      pinyin_raw: row.Pinyin,
      pos: row.POS,
      web_no: row.WebNo ? Number(row.WebNo) : null,
      variants,
      cedict_keys: keys,
    });
  }

  const allWords = [...words.values()];
  const tatoebaSentences = parseTatoebaSubset(
    gunzipSync(readFileSync(path.join(SRC, "tatoeba", "examples.tsv.gz"))).toString("utf8"),
  );
  const tatoeba = buildTatoebaExamples(
    allWords.map((word) => ({
      id: word.id,
      simplified: word.simplified,
      pinyinNumbered: word.pinyin_numbered,
      hskLevel: word.hsk_level,
    })),
    tatoebaSentences,
  );
  const tatoebaWordIds = new Set(tatoeba.rows.map((example) => example.wordId));
  const hskWordsWithExamples = Object.fromEntries(
    [...new Set(allWords.flatMap((word) => word.hsk_level === null ? [] : [word.hsk_level === 7 ? "7-9" : String(word.hsk_level)]))]
      .sort((a, b) => (a === "7-9" ? 7 : Number(a)) - (b === "7-9" ? 7 : Number(b)))
      .map((band) => {
        const level = band === "7-9" ? 7 : Number(band);
        const bandWords = allWords.filter((word) => word.hsk_level === level);
        return [band, {
          withExamples: bandWords.filter((word) => tatoebaWordIds.has(word.id)).length,
          total: bandWords.length,
        }];
      }),
  );
  const tatoebaDate = /^- Downloaded: (.+)$/m.exec(
    readFileSync(path.join(SRC, "tatoeba", "SOURCE.md"), "utf8"),
  )?.[1] ?? "unknown";
  const BATCH = 2000;
  for (let i = 0; i < allWords.length; i += BATCH) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO word (id, simplified, traditional, pinyin_numbered, pinyin_marks, pinyin_plain, pos, meaning_en, meaning_vi, gloss_en, gloss_vi, search_en, search_vi, hsk_level, source)
       SELECT id, simplified, traditional, pinyin_numbered, pinyin_marks, pinyin_plain, pos, meaning_en, meaning_vi, gloss_en, gloss_vi, search_en, search_vi, hsk_level, source
       FROM jsonb_to_recordset($1::jsonb) AS x(id text, simplified text, traditional text, pinyin_numbered text, pinyin_marks text, pinyin_plain text, pos text[], meaning_en text[], meaning_vi text[], gloss_en text[], gloss_vi text[], search_en text, search_vi text, hsk_level smallint, source text)
       ON CONFLICT (id) DO UPDATE SET simplified = EXCLUDED.simplified, traditional = EXCLUDED.traditional, pinyin_numbered = EXCLUDED.pinyin_numbered, pinyin_marks = EXCLUDED.pinyin_marks, pinyin_plain = EXCLUDED.pinyin_plain, pos = EXCLUDED.pos, meaning_en = EXCLUDED.meaning_en, meaning_vi = EXCLUDED.meaning_vi, gloss_en = EXCLUDED.gloss_en, gloss_vi = EXCLUDED.gloss_vi, search_en = EXCLUDED.search_en, search_vi = EXCLUDED.search_vi, hsk_level = EXCLUDED.hsk_level, source = EXCLUDED.source`,
      JSON.stringify(allWords.slice(i, i + BATCH)),
    );
  }
  for (let i = 0; i < terms.length; i += BATCH) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO hsk_term (id, word_id, level, level_label, simplified_raw, traditional_raw, pinyin_raw, pos, web_no, variants, cedict_keys)
       SELECT id, word_id, level, level_label, simplified_raw, traditional_raw, pinyin_raw, pos, web_no, variants, cedict_keys
       FROM jsonb_to_recordset($1::jsonb) AS x(id text, word_id text, level smallint, level_label text, simplified_raw text, traditional_raw text, pinyin_raw text, pos text, web_no int, variants jsonb, cedict_keys text[])
       ON CONFLICT (id) DO UPDATE SET word_id = EXCLUDED.word_id, level = EXCLUDED.level, level_label = EXCLUDED.level_label, simplified_raw = EXCLUDED.simplified_raw, traditional_raw = EXCLUDED.traditional_raw, pinyin_raw = EXCLUDED.pinyin_raw, pos = EXCLUDED.pos, web_no = EXCLUDED.web_no, variants = EXCLUDED.variants, cedict_keys = EXCLUDED.cedict_keys`,
      JSON.stringify(terms.slice(i, i + BATCH)),
    );
  }
  const conflictingExample = await prisma.example.findFirst({
    where: {
      id: { in: tatoeba.rows.map((example) => example.id) },
      source: { notIn: ["tatoeba", "tatoeba-via-en"] },
    },
    select: { id: true },
  });
  if (conflictingExample) throw new Error(`Tatoeba example ID conflicts with another source: ${conflictingExample.id}`);
  const tatoebaRecords = tatoeba.rows.map((example) => ({
    id: example.id,
    word_id: example.wordId,
    text_zh: example.textZh,
    pinyin: example.pinyin,
    translation_en: example.translationEn,
    translation_vi: example.translationVi,
    source: example.source,
    source_ref: example.sourceRef,
    sense_id: example.senseId,
  }));
  for (let i = 0; i < tatoebaRecords.length; i += BATCH) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO example (id, word_id, text_zh, pinyin, translation_en, translation_vi, source, source_ref, sense_id)
       SELECT id, word_id, text_zh, pinyin, translation_en, translation_vi, source, source_ref, sense_id
       FROM jsonb_to_recordset($1::jsonb) AS x(id text, word_id text, text_zh text, pinyin text, translation_en text, translation_vi text, source text, source_ref text, sense_id text)
       ON CONFLICT (id) DO UPDATE SET word_id = EXCLUDED.word_id, text_zh = EXCLUDED.text_zh, pinyin = EXCLUDED.pinyin, translation_en = EXCLUDED.translation_en, translation_vi = EXCLUDED.translation_vi, source = EXCLUDED.source, source_ref = EXCLUDED.source_ref, sense_id = EXCLUDED.sense_id
       WHERE example.source IN ('tatoeba', 'tatoeba-via-en')
         AND (example.word_id, example.text_zh, example.pinyin, example.translation_en, example.translation_vi, example.source, example.source_ref, example.sense_id)
         IS DISTINCT FROM (EXCLUDED.word_id, EXCLUDED.text_zh, EXCLUDED.pinyin, EXCLUDED.translation_en, EXCLUDED.translation_vi, EXCLUDED.source, EXCLUDED.source_ref, EXCLUDED.sense_id)`,
      JSON.stringify(tatoebaRecords.slice(i, i + BATCH)),
    );
  }
  await prisma.example.deleteMany({
    where: {
      source: { in: ["tatoeba", "tatoeba-via-en"] },
      id: { notIn: tatoeba.rows.map((example) => example.id) },
    },
  });

  const dbLevels = await prisma.hskTerm.groupBy({ by: ["levelLabel"], _count: true });
  const dbCount = Object.fromEntries(dbLevels.map((l) => [l.levelLabel, l._count]));
  const wordCount = await prisma.word.count();
  const viCount = await prisma.word.count({ where: { NOT: { meaningVi: { isEmpty: true } } } });
  const hskWordsNoVi = await prisma.hskTerm.count({ where: { word: { meaningVi: { isEmpty: true } } } });
  const exampleCount = await prisma.example.count();
  const hskWithExamples = Object.values(hskWordsWithExamples).reduce((sum, band) => sum + band.withExamples, 0);
  const hskBandLines = Object.entries(hskWordsWithExamples)
    .map(([band, counts]) => `| ${band} | ${counts.withExamples} | ${counts.total} |`)
    .join("\n");

  let ok = true;
  const levelLines = Object.keys(EXPECTED).map((label) => {
    const match = perLevel[label] === EXPECTED[label] && dbCount[label] === EXPECTED[label];
    if (!match) ok = false;
    return `| ${label} | ${EXPECTED[label]} | ${perLevel[label] ?? 0} | ${dbCount[label] ?? 0} | ${match ? "ok" : "MISMATCH"} |`;
  });
  const total = Object.values(dbCount).reduce((a, b) => a + b, 0);

  const log = `# Import log

Generated by \`scripts/import-hsk.ts\`. Do not edit by hand.

## Sources

| Source | Version | Licence |
|---|---|---|
| HSK 3.0 list, \`ivankra/hsk30\` \`hsk30.csv\` | commit \`${HSK_COMMIT}\` | MIT (data from the PRC Ministry of Education list) |
| CC-CEDICT (MDBG export) | ${cedict.date} | CC BY-SA 4.0 |
| CVDICT, \`ph0ngp/CVDICT\` | commit \`${CVDICT_COMMIT}\` | CC BY-SA 4.0 |
| Tatoeba Mandarin examples and human translations | ${tatoebaDate} | CC BY 2.0 FR |

## Bundled Hán-Việt readings

- Source: \`ph0ngp/hanviet-pinyin-wordlist\`, \`data/sources/hanviet.csv\`, commit \`b9923df92c8b55f013001390e37cddd35e986dc1\`.
- Licence: MIT, © 2024 Phong Phan. The upstream author says the compilation draws on \`hvdic.thivien.net\`, Thiều Chửu, Đặng Thế Kiệt and other sources; this is the repository author's licence and does not independently establish the underlying sources' rights.
- The generated JSON keeps a star or exact-pinyin row only when it has one reading. A tone-less fallback is kept only when every contributing row has one reading and they all agree. Missing or ambiguous characters yield no whole-word reading.
- Generated by \`pnpm data:hanviet\`; bundled in the application and not imported into the database.

## HSK terms per level

| Level | Expected (source) | In file | In database | Check |
|---|---|---|---|---|
${levelLines.join("\n")}
| Total | 11092 | ${hsk.length} | ${total} | ${total === 11092 && hsk.length === 11092 ? "ok" : "MISMATCH"} |

## Dictionary

- Dictionary entries: ${wordCount} (CC-CEDICT ${cedict.entries.size}, HSK-only ${noMeaning.length})
- Entries with a Vietnamese meaning (CVDICT): ${viCount}
- HSK terms whose entry has no Vietnamese meaning: ${hskWordsNoVi}
- Example rows: ${exampleCount}

## Tatoeba examples

- Selected Mandarin sentences: ${tatoeba.sentences} (${tatoeba.direct} direct cmn→vie, ${tatoeba.viaEnglish} via cmn→eng→vie).
- Pinyin alignment: ${tatoeba.alignedSentences} aligned; ${tatoeba.fallbackSentences} use run-based fallback.
- Words with examples: ${tatoeba.wordsWithExamples}; HSK words with examples: ${hskWithExamples}.
- Attachments: ${tatoeba.attachmentsBeforeCap} before the per-word cap, ${tatoeba.attachmentsAfterCap} after the cap of 10.
- Matching-word ties use ascending word ID order for deterministic TypeScript results; source-file-order prototype assignments can differ.

| HSK band | Words with examples | Words in band |
|---|---:|---:|
${hskBandLines}

- Sentence/translation attribution and source export hashes: \`data/sources/tatoeba/SOURCE.md\`.
- Licence: CC BY 2.0 FR.

## HSK terms without a CC-CEDICT entry (${noMeaning.length})

Imported without meanings.

${noMeaning.map((l) => `- ${l}`).join("\n")}

## CEDICT key discrepancies (${discrepancies.length})

${discrepancies.map((l) => `- ${l}`).join("\n")}
`;
  writeFileSync(path.join(__dirname, "..", "docs", "import-log.md"), log);
  await prisma.importRun.create({
    data: {
      startedAt,
      finishedAt: new Date(),
      hskCommit: HSK_COMMIT,
      cedictDate: cedict.date,
      counts: {
        hskPerLevel: dbCount,
        words: wordCount,
        wordsWithVi: viCount,
        tatoeba: {
          sentences: tatoeba.sentences,
          direct: tatoeba.direct,
          viaEnglish: tatoeba.viaEnglish,
          alignedSentences: tatoeba.alignedSentences,
          fallbackSentences: tatoeba.fallbackSentences,
          attachmentsBeforeCap: tatoeba.attachmentsBeforeCap,
          attachmentsAfterCap: tatoeba.attachmentsAfterCap,
          wordsWithExamples: tatoeba.wordsWithExamples,
          hskWordsWithExamples: hskWithExamples,
          hskWordsByBand: hskWordsWithExamples,
        },
      },
      discrepancies,
    },
  });
  console.log(`HSK terms per level: ${JSON.stringify(dbCount)} total ${total}; words ${wordCount}; with vi ${viCount}`);
  console.log(`Tatoeba sentences ${tatoeba.sentences} (${tatoeba.direct} direct); words ${tatoeba.wordsWithExamples}; attachments ${tatoeba.attachmentsBeforeCap} before cap, ${tatoeba.attachmentsAfterCap} after cap; HSK ${hskWithExamples}`);
  await prisma.$disconnect();
  if (!ok || total !== 11092) {
    console.error("Row counts do not match the source.");
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
