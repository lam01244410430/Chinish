/**
 * Imports near-synonym distinctions ("Phân biệt A ⇄ B") from an external
 * JSON file into the word_distinction table. The input is curated
 * dictionary data and is never committed to this repo.
 *
 * Input: a JSON array (or { "distinctions": [...] }) of entries:
 *   { "wordA": "觉得", "wordB": "认为",
 *     "same": "…", "aNote": "…", "bNote": "…",
 *     "source": "…", "ordinal": 0 }
 * wordA/wordB are hanzi spellings, or objects pinning one entry:
 *   { "simplified": "行", "traditional": "行", "pinyinNumbered": "xing2" }
 *   { "id": "<word id>" }   (or top-level "wordAId"/"wordBId")
 * "a"/"b" and "noteA"/"noteB" are accepted aliases. same/aNote/bNote may
 * be null or omitted; a row with all three empty is skipped. The pair is
 * stored canonically (smaller word id first, notes swapped with it), so
 * listing a pair in either direction updates the same row. Ambiguous or
 * unmatched spellings are skipped and reported, never guessed.
 *
 * Usage:
 *   DATABASE_URL=postgresql://… pnpm db:import-distinctions -- --input /path/distinctions.json
 *   … add --apply to write (default is a dry run that only reports counts)
 *   … add --allow-prod to target a non-localhost database
 *   … add --source <name> for entries without their own source
 *
 * Safety rules:
 * - DATABASE_URL must be set explicitly in the environment. This script
 *   never falls back to a .env file and never prints the URL.
 * - A non-localhost target is refused without --allow-prod, in both
 *   dry-run and apply modes.
 * - Dry run is the default; writing requires --apply.
 * - Idempotent: re-running the same file reports alreadySame rows and
 *   writes nothing for them.
 */
import { readFileSync } from "node:fs";
import { z } from "zod";
import { isLocalDatabaseUrl } from "../src/lib/hanviet-seed";
import { planDistinctionImport } from "../src/lib/word-distinctions";

const wordRefSchema = z.union([
  z.string().min(1),
  z.object({
    id: z.string().min(1).optional(),
    simplified: z.string().min(1).optional(),
    traditional: z.string().min(1).optional(),
    pinyinNumbered: z.string().min(1).optional(),
    pinyin: z.string().min(1).optional(),
  }),
]);

const entrySchema = z.object({
  wordA: wordRefSchema.optional(),
  wordB: wordRefSchema.optional(),
  a: wordRefSchema.optional(),
  b: wordRefSchema.optional(),
  wordAId: z.string().min(1).optional(),
  wordBId: z.string().min(1).optional(),
  same: z.string().nullable().optional(),
  aNote: z.string().nullable().optional(),
  bNote: z.string().nullable().optional(),
  noteA: z.string().nullable().optional(),
  noteB: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
  ordinal: z.number().int().nullable().optional(),
});

const inputSchema = z.union([
  z.array(entrySchema),
  z.object({ distinctions: z.array(entrySchema) }),
  z.object({ items: z.array(entrySchema) }),
]);

type Args = { inputPath: string; apply: boolean; allowProd: boolean; source: string };

function parseArgs(argv: string[]): Args {
  let inputPath: string | null = null;
  let apply = false;
  let allowProd = false;
  let source = "external";
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    const next = () => {
      const value = argv[i + 1];
      if (!value) throw new Error(`Missing value for ${arg}`);
      i += 1;
      return value;
    };
    if (arg === "--") continue;
    else if (arg === "--input") inputPath = next();
    else if (arg === "--source") source = next();
    else if (arg === "--apply") apply = true;
    else if (arg === "--allow-prod") allowProd = true;
    else if (arg === "--dry-run") apply = false;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!inputPath) throw new Error("Pass --input <path> to the external distinctions JSON file.");
  return { inputPath, apply, allowProd, source };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("Set DATABASE_URL explicitly (isolated local DB, or production with --allow-prod).");
  }
  const local = isLocalDatabaseUrl(databaseUrl);
  if (!local && !args.allowProd) {
    throw new Error("Refusing a non-localhost DATABASE_URL without --allow-prod.");
  }

  const parsed = inputSchema.parse(JSON.parse(readFileSync(args.inputPath, "utf8")));
  const entries = Array.isArray(parsed) ? parsed : "distinctions" in parsed ? parsed.distinctions : parsed.items;

  // Imported after the explicit-URL guard so no .env fallback can happen;
  // the URL is also passed explicitly to the client.
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    const [words, existing] = await Promise.all([
      db.word.findMany({ select: { id: true, simplified: true, traditional: true, pinyinNumbered: true, hskLevel: true } }),
      db.wordDistinction.findMany({
        select: { wordAId: true, wordBId: true, same: true, aNote: true, bNote: true, source: true, ordinal: true },
      }),
    ]);
    const plan = planDistinctionImport(entries, words, existing, args.source);

    console.log(JSON.stringify({
      mode: args.apply ? "apply" : "dry-run",
      target: local ? "localhost" : "remote (--allow-prod)",
      counts: plan.counts,
      skipped: plan.skipped.slice(0, 50),
      ...(plan.skipped.length > 50 ? { skippedTruncated: plan.skipped.length - 50 } : {}),
    }, null, 2));

    if (!args.apply) {
      console.log("Dry run only: nothing was written. Re-run with --apply to import.");
      return;
    }

    const writes = plan.planned.filter((row) => row.state !== "alreadySame");
    await db.$transaction(async (tx) => {
      for (const row of writes) {
        const { state: _state, ...data } = row;
        await tx.wordDistinction.upsert({
          where: { wordAId_wordBId: { wordAId: row.wordAId, wordBId: row.wordBId } },
          create: data,
          update: data,
        });
      }
    }, { timeout: 180_000, maxWait: 30_000 });

    console.log(JSON.stringify({
      applied: { created: plan.counts.create, updated: plan.counts.update, alreadySame: plan.counts.alreadySame },
      verify: { wordDistinctionRows: await db.wordDistinction.count() },
    }, null, 2));
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
