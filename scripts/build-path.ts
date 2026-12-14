import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { planLevel } from "../src/server/path-plan";

function incompletePath(detail: string): never {
  throw new Error(`Incomplete learning path: ${detail}. No changes were made. Restore a complete path from backup or repair it with a versioned data migration that preserves existing IDs, edits, and learner progress. Do not delete curriculum rows to rerun db:path.`);
}

function canonicalUnitId(level: number, index: number) {
  return `hsk${level}-u${index}`;
}

function isCanonicalUnitId(id: string) {
  return /^hsk\d+-u\d+$/.test(id);
}

const EXTEND_MISSING_LEVELS = "--extend-missing-levels";

async function main() {
  const extendMissingLevels = process.argv.includes(EXTEND_MISSING_LEVELS);
  const prisma = new PrismaClient();
  try {
    const count = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`LOCK TABLE unit, lesson IN SHARE ROW EXCLUSIVE MODE`;
      const emptyUnit = await tx.unit.findFirst({
        where: { lessons: { none: {} } }, orderBy: { id: "asc" }, select: { id: true },
      });
      if (emptyUnit) incompletePath(`unit "${emptyUnit.id}" has no lessons`);
      const emptyLesson = await tx.lesson.findFirst({
        where: { words: { none: {} } }, orderBy: { pathOrder: "asc" }, select: { id: true },
      });
      if (emptyLesson) incompletePath(`lesson "${emptyLesson.id}" has no words`);

      const levels = await tx.hskTerm.findMany({ distinct: ["level"], orderBy: { level: "asc" }, select: { level: true } });
      if (!levels.length) throw new Error("Import HSK terms before building the path.");
      const existingUnits = await tx.unit.findMany({
        select: { id: true, level: true, lessons: { select: { id: true } } },
      });
      const canonicalByLevel = new Map<number, typeof existingUnits>();
      for (const unit of existingUnits) {
        if (!isCanonicalUnitId(unit.id)) continue;
        canonicalByLevel.set(unit.level, [...(canonicalByLevel.get(unit.level) ?? []), unit]);
      }
      if (existingUnits.length && !extendMissingLevels) return 0;
      let highestExistingLevel = Math.max(0, ...canonicalByLevel.keys());
      let pathOrder = (await tx.lesson.aggregate({ _max: { pathOrder: true } }))._max.pathOrder ?? 0;
      let created = 0;

      for (const { level } of levels) {
        const terms = await tx.hskTerm.findMany({ where: { level }, orderBy: { id: "asc" }, select: { id: true } });
        if (!terms.length) throw new Error(`Import HSK level ${level} terms before building the path.`);
        const plannedUnits = planLevel(terms.map((term) => term.id));
        const existingLevelUnits = canonicalByLevel.get(level) ?? [];
        if (existingLevelUnits.length) {
          const unitsById = new Map(existingLevelUnits.map((unit) => [unit.id, unit]));
          for (const [u, lessons] of plannedUnits.entries()) {
            const unitId = canonicalUnitId(level, u + 1);
            const unit = unitsById.get(unitId);
            if (!unit) incompletePath(`level ${level} is missing unit "${unitId}"`);
            const lessonIds = new Set(unit.lessons.map((lesson) => lesson.id));
            for (const [l] of lessons.entries()) {
              const lessonId = `${unitId}-l${l + 1}`;
              if (!lessonIds.has(lessonId)) incompletePath(`level ${level} is missing lesson "${lessonId}"`);
            }
          }
          continue;
        }
        if (level < highestExistingLevel) {
          incompletePath(`level ${level} is missing while level ${highestExistingLevel} already exists`);
        }
        const unitRows = [];
        const lessonRows = [];
        const wordRows = [];
        for (const [u, lessons] of plannedUnits.entries()) {
          const unitId = canonicalUnitId(level, u + 1);
          unitRows.push({ id: unitId, level, index: u + 1 });
          for (const [l, termIds] of lessons.entries()) {
            const lessonId = `${unitId}-l${l + 1}`;
            lessonRows.push({ id: lessonId, unitId, index: l + 1, pathOrder: ++pathOrder });
            for (const [position, hskTermId] of termIds.entries()) {
              wordRows.push({ lessonId, hskTermId, position });
            }
            created += 1;
          }
        }
        await tx.unit.createMany({ data: unitRows });
        await tx.lesson.createMany({ data: lessonRows });
        await tx.lessonWord.createMany({ data: wordRows });
        highestExistingLevel = level;
      }
      return created;
    }, { timeout: 60_000 });
    console.log(count === 0 ? "Existing path preserved; no changes made." : `Path built: ${count} lessons`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
