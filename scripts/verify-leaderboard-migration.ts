/** Verify the leaderboard migration on two disposable local PostgreSQL databases. */
import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const migration = "20261205072500_user_leaderboard_privacy";

async function main() {
  const source = new URL(process.env.DATABASE_URL!);
  assert(["localhost", "127.0.0.1"].includes(source.hostname), "Only local PostgreSQL is allowed");
  const adminUrl = new URL(source);
  adminUrl.pathname = "/postgres";
  const admin = new PrismaClient({ datasourceUrl: adminUrl.toString() });
  const scratch = mkdtempSync(path.join(tmpdir(), "chinish-leaderboard-migration-"));
  const created: string[] = [];
  const oldSchema = path.join(scratch, "prisma", "schema.prisma");
  cpSync(path.resolve("prisma"), path.join(scratch, "prisma"), { recursive: true });
  rmSync(path.join(scratch, "prisma", "migrations", migration), { recursive: true });
  const schema = readFileSync(oldSchema, "utf8");
  const previous = schema.replace(/^  showOnLeaderboard[^\n]*\n/m, "");
  assert.notEqual(previous, schema, "Expected exactly the new preference field");
  writeFileSync(oldSchema, previous);

  function deploy(url: string, schemaFile: string) {
    execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy", "--schema", schemaFile], {
      env: { ...process.env, DATABASE_URL: url }, stdio: "inherit",
    });
  }

  try {
    for (const kind of ["upgrade", "fresh"]) {
      const name = `chinish_leaderboard_test_${kind}_${randomBytes(6).toString("hex")}`;
      await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
      created.push(name);
      const url = new URL(source);
      url.pathname = `/${name}`;
      const client = new PrismaClient({ datasourceUrl: url.toString() });
      try {
        if (kind === "upgrade") {
          deploy(url.toString(), oldSchema);
          await client.$executeRaw`INSERT INTO "user" (id, email, name) VALUES ('migration-fixture', 'migration-fixture@example.com', 'Existing learner')`;
          await client.$executeRaw`INSERT INTO user_progress (user_id, xp, streak_current, streak_longest) VALUES ('migration-fixture', 123, 2, 4)`;
        }
        deploy(url.toString(), path.resolve("prisma/schema.prisma"));
        if (kind === "fresh") {
          await client.user.create({ data: { id: "migration-fixture", email: "migration-fixture@example.com", name: "Existing learner", progress: { create: { xp: 123, streakCurrent: 2, streakLongest: 4 } } } });
        }
        const user = await client.user.findUniqueOrThrow({ where: { id: "migration-fixture" }, include: { progress: true } });
        assert.equal(user.name, "Existing learner");
        assert.equal(user.email, "migration-fixture@example.com");
        assert.equal(user.showOnLeaderboard, true);
        assert.equal(user.progress?.xp, 123);
        assert.equal(user.progress?.streakCurrent, 2);
        assert.equal(user.progress?.streakLongest, 4);
        await client.user.update({ where: { id: user.id }, data: { showOnLeaderboard: false } });
        deploy(url.toString(), path.resolve("prisma/schema.prisma"));
        assert.equal((await client.user.findUniqueOrThrow({ where: { id: user.id } })).showOnLeaderboard, false);
        console.log(`${kind}: migration and repeat deploy preserve existing data and privacy`);
      } finally {
        await client.$disconnect();
      }
    }
  } finally {
    for (const name of created) await admin.$executeRawUnsafe(`DROP DATABASE "${name}"`);
    await admin.$disconnect();
    rmSync(scratch, { recursive: true, force: true });
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
