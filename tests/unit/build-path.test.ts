import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { db } from "@/server/db";

it.each(["unit", "lesson"] as const)("refuses to bootstrap an existing path with an empty %s", async (kind) => {
  const unitId = `build-path-${randomUUID()}`;
  const lessonId = `${unitId}-lesson`;
  const last = await db.lesson.aggregate({ _max: { pathOrder: true } });
  await db.unit.create({
    data: {
      id: unitId, level: 4, index: 998,
      ...(kind === "lesson" ? { lessons: { create: { id: lessonId, index: 1, pathOrder: (last._max.pathOrder ?? 0) + 1 } } } : {}),
    },
  });
  try {
    const where = { id: unitId };
    const include = { lessons: { include: { words: true } } } as const;
    const before = await db.unit.findUniqueOrThrow({ where, include });
    const result = spawnSync("pnpm", ["db:path"], { encoding: "utf8", timeout: 15_000 });
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(kind === "unit" ? `unit "${unitId}" has no lessons` : `lesson "${lessonId}" has no words`);
    expect(result.stderr).toContain("repair it with a versioned data migration");
    expect(await db.unit.findUniqueOrThrow({ where, include })).toEqual(before);
  } finally {
    await db.unit.delete({ where: { id: unitId } });
  }
});
