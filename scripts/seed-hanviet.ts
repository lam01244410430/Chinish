/**
 * Seeds Hán Việt readings from external JSON into word.hanviet and the
 * char_hanviet table. The input files are curated dictionary data and are
 * never committed to this repo (see .gitignore).
 *
 * Usage:
 *   DATABASE_URL=postgresql://... pnpm db:seed-hanviet -- --input-dir /path/to/seed
 *   DATABASE_URL=postgresql://... pnpm db:seed-hanviet -- --words words.json --chars chars.json
 *   ... add --apply to write (default is a dry run that only reports counts)
 *   ... add --allow-prod to target a non-localhost database
 *
 * Safety rules:
 * - DATABASE_URL must be set explicitly in the environment. This script
 *   never falls back to a .env file and never prints the URL.
 * - A non-localhost target is refused without --allow-prod, in both
 *   dry-run and apply modes.
 * - Dry run is the default; writing requires --apply.
 * - Idempotent: re-running reports already-same rows and writes nothing
 *   for them. Admin corrections are protected (word Hán Việt overrides
 *   and char rows edited in admin are skipped, never overwritten).
 * - Internal input fields (certainty status on words, derivation audit
 *   text on chars) are not rendered anywhere. Word status is only
 *   counted; char status/source are stored for moderation only.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  HANVIET_STATUSES,
  expandCharRows,
  isLocalDatabaseUrl,
  planWordUpdates,
  type CharHanVietRow,
} from "../src/lib/hanviet-seed";

const statusSchema = z.enum(HANVIET_STATUSES);

// Unknown input fields (including internal derivation audit text) are
// stripped by zod and never reach the database.
const wordsSchema = z.array(z.object({
  hanzi: z.string().min(1),
  pinyin: z.string(),
  traditional: z.string().nullable(),
  hanviet: z.string().min(1),
  status: statusSchema,
  hsk: z.union([z.number(), z.string()]).nullable(),
}));
const charsSchema = z.array(z.object({
  char: z.string().min(1),
  traditional: z.string().nullable(),
  hanviet: z.array(z.string()),
  hanviet_by_pinyin: z.record(z.string(), z.string()),
  status: statusSchema,
}));

type Args = { wordsPath: string; charsPath: string; apply: boolean; allowProd: boolean };

function parseArgs(argv: string[]): Args {
  let inputDir: string | null = null;
  let wordsPath: string | null = null;
  let charsPath: string | null = null;
  let apply = false;
  let allowProd = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    const next = () => {
      const value = argv[i + 1];
      if (!value) throw new Error(`Missing value for ${arg}`);
      i += 1;
      return value;
    };
    if (arg === "--") continue;
    else if (arg === "--input-dir") inputDir = next();
    else if (arg === "--words") wordsPath = next();
    else if (arg === "--chars") charsPath = next();
    else if (arg === "--apply") apply = true;
    else if (arg === "--allow-prod") allowProd = true;
    else if (arg === "--dry-run") apply = false;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (inputDir) {
    wordsPath ??= path.join(inputDir, "words.json");
    charsPath ??= path.join(inputDir, "chars.json");
  }
  if (!wordsPath || !charsPath) {
    throw new Error("Pass --input-dir <dir> (containing words.json and chars.json) or both --words and --chars.");
  }
  return { wordsPath, charsPath, apply, allowProd };
}

function countByStatus(rows: { status: string }[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rows) counts[row.status] = (counts[row.status] ?? 0) + 1;
  return counts;
}

const CHUNK = 1000;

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

  const words = wordsSchema.parse(JSON.parse(readFileSync(args.wordsPath, "utf8")));
  const chars = charsSchema.parse(JSON.parse(readFileSync(args.charsPath, "utf8")));
  const { rows: charRows, skippedEmpty } = expandCharRows(chars);

  // Imported after the explicit-URL guard so no .env fallback can happen;
  // the URL is also passed explicitly to the client.
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    const [dbWords, overrides, existingChars] = await Promise.all([
      db.word.findMany({
        select: {
          id: true, simplified: true, traditional: true,
          pinyinMarks: true, pinyinNumbered: true, hskLevel: true, hanviet: true,
        },
      }),
      db.dictionaryOverride.findMany({ where: { entity: "hanviet" }, select: { key: true } }),
      db.charHanviet.findMany({ select: { char: true, pinyin: true, kind: true, hanviet: true, status: true, source: true } }),
    ]);
    const protectedWordIds = new Set(overrides.map((row) => row.key));
    const plan = planWordUpdates(words, dbWords, protectedWordIds);

    const existingByKey = new Map(
      existingChars.map((row) => [`${row.char}|${row.pinyin}|${row.kind}`, row]),
    );
    const charCounts = { inputChars: chars.length, rows: charRows.length, skippedEmpty, toUpsert: 0, alreadySame: 0, protectedSkipped: 0 };
    const charWrites: CharHanVietRow[] = [];
    for (const row of charRows) {
      const existing = existingByKey.get(`${row.char}|${row.pinyin}|${row.kind}`);
      if (existing?.source === "admin") {
        charCounts.protectedSkipped += 1;
      } else if (existing && existing.hanviet === row.hanviet && existing.status === row.status) {
        charCounts.alreadySame += 1;
      } else {
        charCounts.toUpsert += 1;
        charWrites.push(row);
      }
    }

    const spotHanzi = ["糖水", "三思", "讨厌", "学习"];
    const spotPlanned = Object.fromEntries(
      spotHanzi.map((hanzi) => [
        hanzi,
        plan.planned.find((update) => update.simplified === hanzi)?.hanviet ?? null,
      ]),
    );

    console.log(JSON.stringify({
      mode: args.apply ? "apply" : "dry-run",
      target: local ? "localhost" : "remote (--allow-prod)",
      words: {
        ...plan.counts,
        inputByStatus: countByStatus(words),
        plannedByStatus: countByStatus(plan.planned),
      },
      chars: { ...charCounts, inputByStatus: countByStatus(chars), rowsByStatus: countByStatus(charRows) },
      spotPlanned,
    }, null, 2));

    if (!args.apply) {
      console.log("Dry run only: nothing was written. Re-run with --apply to seed.");
      return;
    }

    const wordWrites = plan.planned.filter((update) => !update.alreadySame);
    await db.$transaction(async (tx) => {
      for (let i = 0; i < wordWrites.length; i += CHUNK) {
        const chunk = wordWrites.slice(i, i + CHUNK);
        const values = chunk.map((_, index) => `($${index * 2 + 1}, $${index * 2 + 2})`).join(", ");
        await tx.$executeRawUnsafe(
          `UPDATE word AS w SET hanviet = v.hanviet FROM (VALUES ${values}) AS v(id, hanviet) WHERE w.id = v.id`,
          ...chunk.flatMap((update) => [update.wordId, update.hanviet]),
        );
      }
      for (let i = 0; i < charWrites.length; i += CHUNK) {
        const chunk = charWrites.slice(i, i + CHUNK);
        const values = chunk
          .map((_, index) => `($${index * 6 + 1}, $${index * 6 + 2}, $${index * 6 + 3}, $${index * 6 + 4}, $${index * 6 + 5}, $${index * 6 + 6})`)
          .join(", ");
        await tx.$executeRawUnsafe(
          `INSERT INTO char_hanviet (char, pinyin, hanviet, kind, status, source) VALUES ${values}
           ON CONFLICT (char, pinyin, kind) DO UPDATE
             SET hanviet = EXCLUDED.hanviet, status = EXCLUDED.status, source = EXCLUDED.source
             WHERE char_hanviet.source <> 'admin'`,
          ...chunk.flatMap((row) => [row.char, row.pinyin, row.hanviet, row.kind, row.status, row.source]),
        );
      }
    }, { timeout: 180_000, maxWait: 30_000 });

    const [wordsWithHanviet, charTotal, spotRows] = await Promise.all([
      db.word.count({ where: { hanviet: { not: null } } }),
      db.charHanviet.count(),
      db.word.findMany({
        where: { simplified: { in: spotHanzi } },
        select: { simplified: true, pinyinMarks: true, hanviet: true },
        orderBy: [{ simplified: "asc" }, { hskLevel: { sort: "asc", nulls: "last" } }],
      }),
    ]);
    console.log(JSON.stringify({
      applied: { wordUpdates: wordWrites.length, charUpserts: charWrites.length },
      verify: { wordsWithHanviet, charHanvietRows: charTotal, spot: spotRows },
    }, null, 2));
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
