import "dotenv/config";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { PrismaClient } from "@prisma/client";
import ts from "typescript";
import { hanVietReading } from "../src/lib/hanviet";
import { foldText } from "../src/lib/pinyin";

const db = new PrismaClient();
const output = path.resolve("mobile/www/generated");
const temp = path.join(output, "dictionary.tmp");
const wordSources = ["cedict", "hsk", "cvdict", "wiktionary"];
const exampleSources = ["tatoeba", "tatoeba-via-en"];

async function buildDictionary() {
  const words = await db.word.count({ where: { source: { in: wordSources } } });
  const levels = await db.hskTerm.count();
  if (!words || !levels) throw new Error("Seed the local Chinish dictionary before building offline assets.");
  rmSync(temp, { force: true });
  const sqlite = new DatabaseSync(temp);
  try {
    sqlite.exec(`
      CREATE TABLE word (id TEXT NOT NULL UNIQUE, simplified TEXT NOT NULL, traditional TEXT NOT NULL,
        pinyin TEXT NOT NULL, numbered TEXT NOT NULL, plain TEXT NOT NULL, vi TEXT NOT NULL, en TEXT NOT NULL,
        hanviet TEXT, pos TEXT NOT NULL, level INT, source TEXT NOT NULL);
      CREATE VIRTUAL TABLE gloss USING fts4 (terms, content='', tokenize=unicode61);
      CREATE TABLE hsk (level TEXT NOT NULL, word TEXT NOT NULL, PRIMARY KEY(level, word)) WITHOUT ROWID;
      CREATE TABLE example (word TEXT NOT NULL, zh TEXT NOT NULL, pinyin TEXT, vi TEXT, en TEXT, source TEXT NOT NULL,
        reference TEXT);
      CREATE TABLE antonym (word TEXT NOT NULL, related TEXT NOT NULL, PRIMARY KEY(word, related)) WITHOUT ROWID;
      BEGIN;
    `);
    const insert = sqlite.prepare("INSERT INTO word VALUES (?,?,?,?,?,?,?,?,?,?,?,?)");
    const gloss = sqlite.prepare("INSERT INTO gloss (docid, terms) VALUES (?,?)");
    const hsk = sqlite.prepare("INSERT OR IGNORE INTO hsk VALUES (?,?)");
    const example = sqlite.prepare("INSERT INTO example VALUES (?,?,?,?,?,?,?)");
    const antonym = sqlite.prepare("INSERT INTO antonym VALUES (?,?)");
    let after: string | undefined;
    let examples = 0;
    for (;;) {
      const batch = await db.word.findMany({
        where: { source: { in: wordSources }, ...(after ? { id: { gt: after } } : {}) },
        orderBy: { id: "asc" },
        take: 1000,
        include: {
          examples: { where: { source: { in: exampleSources } }, orderBy: { id: "asc" } },
          hskTerms: { select: { levelLabel: true } },
          outgoingRelations: {
            where: { kind: "ANTONYM", relatedWord: { source: { in: wordSources } } },
            select: { relatedWordId: true },
            orderBy: { relatedWordId: "asc" },
          },
        },
      });
      if (!batch.length) break;
      for (const word of batch) {
        const hv = hanVietReading(word.traditional, word.pinyinNumbered);
        const { lastInsertRowid } = insert.run(
          word.id, word.simplified, word.traditional, word.pinyinMarks, word.pinyinNumbered.replace(/\s+/g, ""),
          word.pinyinPlain, JSON.stringify(word.meaningVi), JSON.stringify(word.meaningEn),
          hv, JSON.stringify(word.pos), word.hskLevel, word.source,
        );
        gloss.run(BigInt(lastInsertRowid), foldText([...word.meaningVi, ...word.meaningEn, hv ?? ""].join(" . ")));
        for (const term of word.hskTerms) hsk.run(term.levelLabel, word.id);
        for (const relation of word.outgoingRelations) antonym.run(word.id, relation.relatedWordId);
        for (const e of word.examples) {
          example.run(word.id, e.textZh, e.pinyin, e.translationVi, e.translationEn, e.source, e.sourceRef);
          examples++;
        }
        after = word.id;
      }
    }
    sqlite.exec(`
      CREATE INDEX word_simplified ON word (simplified);
      CREATE INDEX word_traditional ON word (traditional);
      CREATE INDEX word_plain ON word (plain);
      CREATE INDEX word_numbered ON word (numbered);
      CREATE INDEX example_word ON example (word);
      COMMIT;
      INSERT INTO gloss(gloss) VALUES('optimize');
      ANALYZE;
      VACUUM;
    `);
    console.log(`Offline dictionary: ${words} words, ${levels} HSK source terms, ${examples} examples`);
  } finally {
    sqlite.close();
  }
  const file = path.join(output, "dictionary.sqlite");
  renameSync(temp, file);
  writeManifest(file);
}

/** Describes the pack that ships in the APK: identity, row counts, sizes and licences. */
function writeManifest(file: string) {
  const bytes = readFileSync(file);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const sqlite = new DatabaseSync(file, { readOnly: true });
  const count = (table: string) => Number((sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n);
  const rows = { word: count("word"), example: count("example"), hsk: count("hsk"), antonym: count("antonym") };
  sqlite.close();
  const manifest = {
    id: sha256.slice(0, 12),
    schema: 2,
    search: "fts4-unicode61",
    file: "dictionary.sqlite",
    sha256,
    bytes: statSync(file).size,
    gzipBytes: gzipSync(bytes, { level: 9 }).length,
    rows,
    wordSources,
    exampleSources,
    importLog: createHash("sha256").update(readFileSync("docs/import-log.md")).digest("hex"),
    licenses: {
      "CC-CEDICT, CVDICT, English Wiktionary": "CC BY-SA 4.0",
      "HSK 3.0 (ivankra/hsk30)": "MIT",
      "Hán Việt (Phong Phan)": "MIT",
      "Tatoeba": "CC BY 2.0 FR",
    },
  };
  writeFileSync(path.join(output, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
}

async function main() {
  mkdirSync(output, { recursive: true });
  await buildDictionary();
  const fsrs = path.join(path.dirname(require.resolve("ts-fsrs")), "index.umd.js");
  copyFileSync(fsrs, path.join(output, "fsrs.js"));
  copyFileSync(path.resolve(path.dirname(fsrs), "../LICENSE"), path.join(output, "fsrs-LICENSE"));
  const srs = ts.transpileModule(readFileSync("src/server/srs.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 },
  }).outputText;
  writeFileSync(path.join(output, "srs.js"), `window.chinishSrs = (function (require, exports) {\n${srs}\nreturn exports;\n})(function () { return window.FSRS; }, {});\n`);
  const exercises = ts.transpileModule(readFileSync("src/server/exercises.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 },
  }).outputText;
  writeFileSync(path.join(output, "exercises.js"), `window.chinishExercises = (function (exports) {\n${exercises}\nreturn exports;\n})({});\n`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => db.$disconnect());
