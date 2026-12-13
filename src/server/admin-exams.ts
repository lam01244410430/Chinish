import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";
import type { SectionKind } from "./exam-spec";

export const attemptFilters = z.object({
  standard: z.enum(["", "2.0", "3.0"]).default(""),
  level: z.enum(["", "1", "2", "3", "4", "5", "6"]).default(""),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
type Filters = z.output<typeof attemptFilters>;
const PAGE_SIZE = 25;
const sectionKind = z.enum(["listening", "reading", "writing"]);
const sectionResults = z.array(z.object({
  kind: sectionKind,
  correct: z.number(),
  total: z.number(),
  ungraded: z.number(),
}));
const sections = z.object({ sections: z.array(z.object({
  kind: sectionKind,
  items: z.array(z.object({ number: z.number() })),
})) });

function summarize(result: Prisma.JsonValue | null) {
  const parsed = sectionResults.safeParse(result);
  const breakdown = parsed.success ? parsed.data : [];
  const correct = breakdown.reduce((sum, section) => sum + section.correct, 0);
  const total = breakdown.reduce((sum, section) => sum + section.total, 0);
  return { breakdown, score: total > 0 ? { correct, total } : null };
}

const summarySelect = {
  id: true, standard: true, level: true, startedAt: true, submittedAt: true, result: true,
  user: { select: { name: true, email: true } },
} satisfies Prisma.ExamAttemptSelect;

export async function listGeneratedAttempts({ standard, level, page }: Filters) {
  const rows = await db.examAttempt.findMany({
    where: { origin: "generated", ...(standard && { standard }), ...(level && { level: Number(level) }) },
    select: summarySelect,
    orderBy: [{ startedAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
  });
  return {
    rows: rows.slice(0, PAGE_SIZE).map(({ result, startedAt, submittedAt, ...row }) => ({
      ...row, startedAt: startedAt.toISOString(), submittedAt: submittedAt?.toISOString() ?? null,
      score: submittedAt ? summarize(result).score : null,
    })),
    hasNext: rows.length > PAGE_SIZE && page < 10_000,
  };
}

export async function generatedAttemptStats({ standard, level }: Filters) {
  const rows = await db.$queryRaw<{ standard: string; level: number; bucket: number | null; attempts: number; submitted: number }[]>`
    SELECT standard, level,
      CASE WHEN submitted_at IS NOT NULL AND score.total > 0
        THEN LEAST(4, FLOOR(5 * score.correct / score.total))::int END AS bucket,
      COUNT(*)::int AS attempts, COUNT(submitted_at)::int AS submitted
    FROM exam_attempt
    CROSS JOIN LATERAL (
      SELECT SUM((item->>'correct')::numeric) AS correct, SUM((item->>'total')::numeric) AS total
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(result) = 'array' THEN result ELSE '[]'::jsonb END) item
    ) score
    WHERE origin = 'generated'
      ${standard ? Prisma.sql`AND standard = ${standard}` : Prisma.empty}
      ${level ? Prisma.sql`AND level = ${Number(level)}` : Prisma.empty}
    GROUP BY standard, level, bucket
    ORDER BY standard, level
  `;
  const groups = new Map<string, { standard: string; level: number; attempts: number; submitted: number }>();
  const distribution = Array.from({ length: 5 }, (_, bucket) => ({ bucket, count: 0 }));
  let attempts = 0;
  let submitted = 0;
  let scored = 0;
  for (const row of rows) {
    const key = `${row.standard}:${row.level}`;
    const group = groups.get(key) ?? { standard: row.standard, level: row.level, attempts: 0, submitted: 0 };
    group.attempts += row.attempts;
    group.submitted += row.submitted;
    groups.set(key, group);
    attempts += row.attempts;
    submitted += row.submitted;
    const band = row.bucket === null ? undefined : distribution[row.bucket];
    if (band) {
      band.count += row.attempts;
      scored += row.attempts;
    }
  }
  return { distribution, groups: [...groups.values()], attempts, submitted, scored };
}

export async function getGeneratedAttempt(id: string) {
  const attempt = await db.examAttempt.findUnique({
    where: { id, origin: "generated" },
    select: { ...summarySelect, paper: true, answers: true, sectionIndex: true, sectionStart: true },
  });
  if (!attempt) return null;
  const { paper, answers, result, ...row } = attempt;
  const parsed = sections.safeParse(paper);
  const saved = answers && typeof answers === "object" && !Array.isArray(answers) ? answers : {};
  const breakdown = summarize(row.submittedAt ? result : null).breakdown;
  const progress: { kind: SectionKind; answered: number; questions: number; result: typeof breakdown[number] | undefined }[] =
    (parsed.success ? parsed.data.sections : []).map(({ kind, items }) => ({
      kind, questions: items.length,
      answered: items.filter(({ number }) => typeof saved[number] === "string" && saved[number].trim() !== "").length,
      result: breakdown.find((section) => section.kind === kind),
    }));
  return { ...row, progress };
}
