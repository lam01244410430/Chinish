/**
 * Builds the offline dictionary pack (SQLite schema 4) from DATABASE_URL.
 *
 * DATABASE_URL must be set explicitly in the environment; this script never
 * falls back to a .env file, so a production export is always a deliberate
 * choice. It only reads (SELECTs) from that database. The curated
 * "chinish" rows are included when present: they come from an external
 * dictionary input imported into an isolated database, or from a read-only
 * production export (see scripts/build-android-full-data.sh and
 * docs/android.md). Dictionary data itself is never committed to the repo;
 * a seed-only database simply produces a seed-only pack.
 */
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { PrismaClient } from "@prisma/client";
import ts from "typescript";
import { hanVietReading } from "../src/lib/hanviet";
import { foldText } from "../src/lib/pinyin";

if (!process.env.DATABASE_URL) {
  throw new Error("Set DATABASE_URL explicitly (isolated local DB, or production for a read-only export).");
}
const db = new PrismaClient();
const output = path.resolve(process.env.CHINISH_OFFLINE_OUTPUT || "mobile/www/generated");
const temp = path.join(output, "dictionary.tmp");
const wordSources = ["cedict", "hsk", "cvdict", "wiktionary", "chinish"];
const exampleSources = ["tatoeba", "tatoeba-via-en", "chinish"];

async function buildDictionary() {
  const words = await db.word.count({ where: { source: { in: wordSources } } });
  const levels = await db.hskTerm.count();
  if (!words || !levels) throw new Error("Seed the local Chinish dictionary before building offline assets.");
  rmSync(temp, { force: true });
  const sqlite = new DatabaseSync(temp);
  let curatedSenses = 0;
  try {
    sqlite.exec(`
      CREATE TABLE word (id TEXT NOT NULL UNIQUE, simplified TEXT NOT NULL, traditional TEXT NOT NULL,
        pinyin TEXT NOT NULL, numbered TEXT NOT NULL, plain TEXT NOT NULL, vi TEXT NOT NULL, en TEXT NOT NULL,
        hanviet TEXT, pos TEXT NOT NULL, level INT, source TEXT NOT NULL);
      CREATE VIRTUAL TABLE gloss USING fts4 (terms, content='', tokenize=unicode61);
      CREATE TABLE hsk (level TEXT NOT NULL, word TEXT NOT NULL, PRIMARY KEY(level, word)) WITHOUT ROWID;
      CREATE TABLE example (word TEXT NOT NULL, zh TEXT NOT NULL, pinyin TEXT, vi TEXT, en TEXT, source TEXT NOT NULL,
        reference TEXT, sense INT);
      CREATE TABLE sense (word TEXT NOT NULL, ordinal INT NOT NULL, pos TEXT, meaning_vi TEXT, meaning_en TEXT,
        definition_zh TEXT, grammar_pattern TEXT, PRIMARY KEY(word, ordinal)) WITHOUT ROWID;
      CREATE TABLE synonym (word TEXT NOT NULL, related TEXT NOT NULL, PRIMARY KEY(word, related)) WITHOUT ROWID;
      CREATE TABLE antonym (word TEXT NOT NULL, related TEXT NOT NULL, PRIMARY KEY(word, related)) WITHOUT ROWID;
      CREATE TABLE distinction (word_a TEXT NOT NULL, word_b TEXT NOT NULL, same TEXT,
        a_note TEXT, b_note TEXT, ordinal INT NOT NULL, PRIMARY KEY(word_a, word_b)) WITHOUT ROWID;
      BEGIN;
    `);
    const insert = sqlite.prepare("INSERT INTO word VALUES (?,?,?,?,?,?,?,?,?,?,?,?)");
    const gloss = sqlite.prepare("INSERT INTO gloss (docid, terms) VALUES (?,?)");
    const hsk = sqlite.prepare("INSERT OR IGNORE INTO hsk VALUES (?,?)");
    const example = sqlite.prepare("INSERT INTO example VALUES (?,?,?,?,?,?,?,?)");
    const sense = sqlite.prepare("INSERT INTO sense VALUES (?,?,?,?,?,?,?)");
    const synonym = sqlite.prepare("INSERT INTO synonym VALUES (?,?)");
    const antonym = sqlite.prepare("INSERT INTO antonym VALUES (?,?)");
    const distinction = sqlite.prepare("INSERT INTO distinction VALUES (?,?,?,?,?,?)");
    let after: string | undefined;
    let examples = 0;
    let senses = 0;
    let synonyms = 0;
    let antonyms = 0;
    for (;;) {
      const batch = await db.word.findMany({
        where: { source: { in: wordSources }, ...(after ? { id: { gt: after } } : {}) },
        orderBy: { id: "asc" },
        take: 1000,
        include: {
          examples: { where: { source: { in: exampleSources } }, orderBy: { id: "asc" } },
          hskTerms: { select: { levelLabel: true } },
          senses: { orderBy: { ordinal: "asc" } },
          outgoingRelations: {
            where: { relatedWord: { source: { in: wordSources } } },
            select: { kind: true, relatedWordId: true },
            orderBy: [{ kind: "asc" }, { relatedWordId: "asc" }],
          },
        },
      });
      if (!batch.length) break;
      for (const word of batch) {
        const hv = word.hanviet ?? hanVietReading(word.traditional, word.pinyinNumbered);
        const { lastInsertRowid } = insert.run(
          word.id, word.simplified, word.traditional, word.pinyinMarks, word.pinyinNumbered.replace(/\s+/g, ""),
          word.pinyinPlain, JSON.stringify(word.meaningVi), JSON.stringify(word.meaningEn),
          hv, JSON.stringify(word.pos), word.hskLevel, word.source,
        );
        gloss.run(BigInt(lastInsertRowid), foldText([...word.meaningVi, ...word.meaningEn, hv ?? ""].join(" . ")));
        for (const term of word.hskTerms) hsk.run(term.levelLabel, word.id);
        const senseOrdinal = new Map(word.senses.map((s) => [s.id, s.ordinal]));
        for (const s of word.senses) {
          sense.run(word.id, s.ordinal, s.pos, s.meaningVi, s.meaningEn, s.definitionZh, s.grammarPattern);
          senses++;
          if (s.source === "chinish") curatedSenses++;
        }
        for (const relation of word.outgoingRelations) {
          if (relation.kind === "SYNONYM") { synonym.run(word.id, relation.relatedWordId); synonyms++; }
          else { antonym.run(word.id, relation.relatedWordId); antonyms++; }
        }
        for (const e of word.examples) {
          example.run(word.id, e.textZh, e.pinyin, e.translationVi, e.translationEn, e.source, e.sourceRef,
            e.senseId ? senseOrdinal.get(e.senseId) ?? null : null);
          examples++;
        }
        after = word.id;
      }
    }
    // Canonical pairs only, both words shipped in the pack; the internal
    // source column never leaves the server database.
    const distinctionRows = await db.wordDistinction.findMany({
      where: { wordA: { source: { in: wordSources } }, wordB: { source: { in: wordSources } } },
      select: { wordAId: true, wordBId: true, same: true, aNote: true, bNote: true, ordinal: true },
      orderBy: [{ ordinal: "asc" }, { wordAId: "asc" }, { wordBId: "asc" }],
    });
    for (const row of distinctionRows) {
      distinction.run(row.wordAId, row.wordBId, row.same, row.aNote, row.bNote, row.ordinal);
    }
    const distinctions = distinctionRows.length;
    sqlite.exec(`
      CREATE INDEX word_simplified ON word (simplified);
      CREATE INDEX word_traditional ON word (traditional);
      CREATE INDEX word_plain ON word (plain);
      CREATE INDEX word_numbered ON word (numbered);
      CREATE INDEX example_word ON example (word);
      CREATE INDEX sense_word ON sense (word);
      CREATE INDEX distinction_word_a ON distinction (word_a);
      CREATE INDEX distinction_word_b ON distinction (word_b);
      COMMIT;
      INSERT INTO gloss(gloss) VALUES('optimize');
      ANALYZE;
      VACUUM;
    `);
    console.log(`Offline dictionary: ${words} words, ${levels} HSK source terms, ${senses} senses, ${examples} examples, ${synonyms} synonyms, ${antonyms} antonyms, ${distinctions} distinctions`);
  } finally {
    sqlite.close();
  }
  const file = path.join(output, "dictionary.sqlite");
  renameSync(temp, file);
  writeManifest(file, curatedSenses);
}

/** Describes the pack that ships in the APK: identity, row counts and sizes. */
function writeManifest(file: string, curatedSenses: number) {
  const bytes = readFileSync(file);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const sqlite = new DatabaseSync(file, { readOnly: true });
  const count = (table: string) => Number((sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n);
  const hanvietWords = Number((sqlite.prepare("SELECT count(*) AS n FROM word WHERE hanviet IS NOT NULL").get() as { n: number }).n);
  const rows = { word: count("word"), hanvietWord: hanvietWords, sense: count("sense"), curatedSense: curatedSenses, example: count("example"), hsk: count("hsk"), synonym: count("synonym"), antonym: count("antonym"), distinction: count("distinction") };
  sqlite.close();
  const manifest = {
    id: sha256.slice(0, 12),
    schema: 4,
    search: "fts4-unicode61",
    file: "dictionary.sqlite",
    sha256,
    bytes: statSync(file).size,
    gzipBytes: gzipSync(bytes, { level: 9 }).length,
    rows,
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
