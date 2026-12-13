import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { planLevel } from "../src/server/path-plan";

const PLAYABLE_LEVELS = [1, 2];

async function main() {
  const prisma = new PrismaClient();
  try {
    const count = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`LOCK TABLE unit, lesson IN SHARE ROW EXCLUSIVE MODE`;
      if (await tx.unit.count()) return null;
      let pathOrder = 0;
      for (const level of PLAYABLE_LEVELS) {
        const terms = await tx.hskTerm.findMany({ where: { level }, orderBy: { id: "asc" }, select: { id: true } });
        if (!terms.length) throw new Error(`Import HSK level ${level} terms before building the path.`);
        for (const [u, lessons] of planLevel(terms.map((term) => term.id)).entries()) {
          const unitId = `hsk${level}-u${u + 1}`;
          await tx.unit.create({ data: { id: unitId, level, index: u + 1 } });
          for (const [l, termIds] of lessons.entries()) {
            await tx.lesson.create({ data: {
              id: `${unitId}-l${l + 1}`, unitId, index: l + 1, pathOrder: ++pathOrder,
              words: { createMany: { data: termIds.map((hskTermId, position) => ({ hskTermId, position })) } },
            } });
          }
        }
      }
      return pathOrder;
    }, { timeout: 60_000 });
    console.log(count === null ? "Existing path preserved; no changes made." : `Path built: ${count} lessons`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
