import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { db } from "@/server/db";

it("keeps new learner profiles hidden until they explicitly opt in", async () => {
  const user = await db.user.create({ data: { email: `privacy-default-${Date.now()}@example.com` } });
  try {
    expect(user.showOnLeaderboard).toBe(false);
  } finally { await db.user.delete({ where: { id: user.id } }); }
});

it("resets existing visibility and changes the database default in the new migration", async () => {
  const migrations = path.resolve("prisma/migrations");
  const migration = readdirSync(migrations).find((name) => name.endsWith("_leaderboard_opt_in"));
  expect(migration).toBeDefined();
  const sql = readFileSync(path.join(migrations, migration!, "migration.sql"), "utf8");
  await db.$transaction(async (tx) => {
    // A temporary table shadows the real user table only inside this transaction.
    await tx.$executeRaw`CREATE TEMP TABLE "user" (id TEXT PRIMARY KEY, show_on_leaderboard BOOLEAN NOT NULL DEFAULT true) ON COMMIT DROP`;
    await tx.$executeRaw`INSERT INTO "user" (id, show_on_leaderboard) VALUES ('visible', true), ('hidden', false)`;
    for (const statement of sql.split(";").filter((part) => part.trim())) await tx.$executeRawUnsafe(statement);
    await tx.$executeRaw`INSERT INTO "user" (id) VALUES ('new')`;
    expect(await tx.$queryRaw`SELECT id, show_on_leaderboard FROM "user" ORDER BY id`).toEqual([
      { id: "hidden", show_on_leaderboard: false },
      { id: "new", show_on_leaderboard: false },
      { id: "visible", show_on_leaderboard: false },
    ]);
  });
});
