/**
 * Imports Wiktionary part-of-speech and antonym facts derived by
 * scripts/extract-wiktionary-pos-antonyms.py into the dictionary DB.
 *
 * - POS is only filled where Word.pos is currently empty; existing curated
 *   POS is never overwritten.
 * - Antonyms are upserted in both directions as WordRelation ANTONYM with
 *   source "wiktionary". Re-running is idempotent.
 * - Data is bundled in data/sources/wiktionary-pos-antonyms.json.gz
 *   (English Wiktionary via kaikki.org wiktextract, CC BY-SA 4.0);
 *   nothing is fetched live.
 *
 * Usage:
 *   DATABASE_URL=postgresql://... pnpm exec tsx scripts/import-wiktionary-pos-antonyms.ts [--dry-run] [--allow-prod]
 *
 * DATABASE_URL must be set explicitly. A non-localhost database is refused
 * unless --allow-prod is passed, so production is never written by accident.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { PrismaClient } from "@prisma/client";

export type WiktionaryDerivedEntry = {
  key: string;
  pos?: string[];
  antonyms?: string[];
};

export type WiktionaryDerivedFile = {
  source: string;
  sourceUrl: string;
  license: string;
  attribution: string;
  retrieved: string;
  entries: WiktionaryDerivedEntry[];
};

export type DictionaryWordRow = {
  id: string;
  simplified: string;
  traditional: string;
  pinyinNumbered: string;
  pos: string[];
};

export function wordKey(word: Pick<DictionaryWordRow, "simplified" | "traditional" | "pinyinNumbered">): string {
  return `${word.traditional}|${word.simplified}[${word.pinyinNumbered}]`;
}

export type ImportPlan = {
  posFills: { id: string; pos: string[] }[];
  antonymRelations: { wordId: string; relatedWordId: string; sourceRef: string }[];
  stats: {
    derivedEntries: number;
    entriesMatched: number;
    entriesUnmatched: number;
    wordsGainingPos: number;
    wordsPosAlreadyPresent: number;
    antonymPairs: number;
    antonymRelations: number;
    antonymTargetsUnmatched: number;
  };
};

export function planImport(entries: WiktionaryDerivedEntry[], words: DictionaryWordRow[]): ImportPlan {
  const byKey = new Map(words.map((word) => [wordKey(word), word]));
  const posFills: ImportPlan["posFills"] = [];
  const relationKeys = new Set<string>();
  const antonymRelations: ImportPlan["antonymRelations"] = [];
  const stats: ImportPlan["stats"] = {
    derivedEntries: entries.length,
    entriesMatched: 0,
    entriesUnmatched: 0,
    wordsGainingPos: 0,
    wordsPosAlreadyPresent: 0,
    antonymPairs: 0,
    antonymRelations: 0,
    antonymTargetsUnmatched: 0,
  };

  for (const entry of entries) {
    const word = byKey.get(entry.key);
    if (!word) {
      stats.entriesUnmatched += 1;
      continue;
    }
    stats.entriesMatched += 1;
    if (entry.pos?.length) {
      if (word.pos.length === 0) {
        posFills.push({ id: word.id, pos: entry.pos });
        stats.wordsGainingPos += 1;
      } else {
        stats.wordsPosAlreadyPresent += 1;
      }
    }
    for (const antonymKey of entry.antonyms ?? []) {
      const target = byKey.get(antonymKey);
      if (!target) {
        stats.antonymTargetsUnmatched += 1;
        continue;
      }
      if (target.id === word.id) continue;
      const relationKey = `${word.id}->${target.id}`;
      if (relationKeys.has(relationKey)) continue;
      relationKeys.add(relationKey);
      antonymRelations.push({
        wordId: word.id,
        relatedWordId: target.id,
        sourceRef: `https://en.wiktionary.org/wiki/${encodeURIComponent(word.simplified)}`,
      });
    }
  }
  stats.antonymRelations = antonymRelations.length;
  stats.antonymPairs = antonymRelations.length / 2;
  return { posFills, antonymRelations, stats };
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const allowProd = process.argv.includes("--allow-prod");
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL must be set explicitly (refusing to fall back to .env).");
  }
  const host = new URL(databaseUrl).hostname;
  const isLocal = host === "localhost" || host === "127.0.0.1";
  if (!isLocal && !allowProd) {
    throw new Error(`Refusing to write to non-local database host "${host}" without --allow-prod.`);
  }

  const file = JSON.parse(
    gunzipSync(
      readFileSync(path.join(__dirname, "..", "data", "sources", "wiktionary-pos-antonyms.json.gz")),
    ).toString("utf8"),
  ) as WiktionaryDerivedFile;
  console.log(`Source: ${file.source} (${file.sourceUrl}), ${file.license}, retrieved ${file.retrieved}`);

  const prisma = new PrismaClient();
  try {
    const words = await prisma.word.findMany({
      select: { id: true, simplified: true, traditional: true, pinyinNumbered: true, pos: true },
    });
    const withPosBefore = words.filter((word) => word.pos.length > 0).length;
    const plan = planImport(file.entries, words);
    console.log(JSON.stringify({
      databaseHost: host,
      dryRun,
      dictionaryWords: words.length,
      wordsWithPosBefore: withPosBefore,
      wordsWithPosAfter: withPosBefore + plan.stats.wordsGainingPos,
      ...plan.stats,
    }, null, 2));

    if (dryRun) {
      console.log("Dry run: no writes.");
      return;
    }

    // POS fills grouped by identical POS array; the isEmpty guard keeps the
    // fill-only rule even if the DB changed since planning.
    const fillsByPos = new Map<string, string[]>();
    for (const fill of plan.posFills) {
      const signature = fill.pos.join(",");
      fillsByPos.set(signature, [...(fillsByPos.get(signature) ?? []), fill.id]);
    }
    let posUpdated = 0;
    for (const [signature, ids] of fillsByPos) {
      for (let i = 0; i < ids.length; i += 1000) {
        const result = await prisma.word.updateMany({
          where: { id: { in: ids.slice(i, i + 1000) }, pos: { isEmpty: true } },
          data: { pos: signature.split(",") },
        });
        posUpdated += result.count;
      }
    }

    let relationsCreated = 0;
    for (let i = 0; i < plan.antonymRelations.length; i += 1000) {
      const result = await prisma.wordRelation.createMany({
        data: plan.antonymRelations.slice(i, i + 1000).map((relation) => ({
          ...relation,
          kind: "ANTONYM" as const,
          source: "wiktionary",
        })),
        skipDuplicates: true,
      });
      relationsCreated += result.count;
    }
    console.log(JSON.stringify({ posUpdated, relationsCreated }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
