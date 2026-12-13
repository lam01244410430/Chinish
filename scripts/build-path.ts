/**
 * Builds the learning path for every imported HSK band.
 * Terms are taken in source ID order, 10 per lesson, 5 lessons per unit.
 * Idempotent: ids are deterministic and rows are upserted.
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { planLevel } from "../src/server/path-plan";

async function main() {
  const prisma = new PrismaClient();
  const levels = await prisma.hskTerm.findMany({ distinct: ["level"], orderBy: { level: "asc" }, select: { level: true } });
  let pathOrder = 0;
  const lessonIds: string[] = [];
  const unitIds: string[] = [];
  for (const { level } of levels) {
    const terms = await prisma.hskTerm.findMany({ where: { level }, orderBy: { id: "asc" }, select: { id: true } });
    const units = planLevel(terms.map((t) => t.id));
    for (const [u, lessons] of units.entries()) {
      const unitId = `hsk${level}-u${u + 1}`;
      unitIds.push(unitId);
      await prisma.unit.upsert({
        where: { id: unitId },
        create: { id: unitId, level, index: u + 1 },
        update: { level, index: u + 1 },
      });
      for (const [l, termIds] of lessons.entries()) {
        pathOrder += 1;
        const lessonId = `${unitId}-l${l + 1}`;
        lessonIds.push(lessonId);
        await prisma.$transaction([
          prisma.lesson.upsert({
            where: { id: lessonId },
            create: { id: lessonId, unitId, index: l + 1, pathOrder: -pathOrder },
            update: { unitId, index: l + 1, pathOrder: -pathOrder },
          }),
          prisma.lessonWord.deleteMany({ where: { lessonId } }),
          prisma.lessonWord.createMany({
            data: termIds.map((hskTermId, position) => ({ lessonId, hskTermId, position })),
          }),
        ]);
      }
    }
  }
  await prisma.lesson.deleteMany({ where: { id: { notIn: lessonIds } } });
  await prisma.unit.deleteMany({ where: { id: { notIn: unitIds } } });
  // Two-step renumbering keeps the unique path_order constraint satisfied on re-runs.
  await prisma.$executeRaw`UPDATE lesson SET path_order = -path_order WHERE path_order < 0`;
  const counts = await prisma.unit.groupBy({ by: ["level"], _count: true });
  console.log(`Path built: ${lessonIds.length} lessons, units per level ${JSON.stringify(counts)}`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
