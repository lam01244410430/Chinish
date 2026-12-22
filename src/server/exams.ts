import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { badRequest, notFound } from "./errors";
import { gradeExam, generateExam, type ExamKeys, type ExamPaper, type ExamQuestion, type ExamWord, type SectionResult } from "./exam-gen";
import { examClock, examSpec, GRACE_SECONDS } from "./exam-spec";
import { seededRng } from "./exercises";
import { officialExam, referenceAnswers } from "./official";

const shortMeaning = (senses: string[]) => senses[0]?.split(";")[0]?.trim() || null;
const wordSelect = { id: true, simplified: true, pinyinMarks: true, meaningEn: true, meaningVi: true } as const;
const toData = (w: { id: string; simplified: string; pinyinMarks: string; meaningEn: string[]; meaningVi: string[] }): ExamWord => ({
  id: w.id,
  simplified: w.simplified,
  pinyin: w.pinyinMarks,
  meaningEn: shortMeaning(w.meaningEn),
  meaningVi: shortMeaning(w.meaningVi),
  glosses: [...w.meaningEn.map((m) => `en:${m}`), ...w.meaningVi.map((m) => `vi:${m}`)].flatMap((m) =>
    m.slice(3).split(";").map((g) => m.slice(0, 3) + (g.replace(/\([^)]*\)/g, "").trim() || g.trim()).toLowerCase()).filter((g) => g.length > 3),
  ),
});

type Attempt = Prisma.ExamAttemptGetPayload<object>;
const paperOf = (a: Attempt) => a.paper as unknown as ExamPaper;
const answersOf = (a: Attempt) => a.answers as Record<string, string>;

export async function startExam(userId: string, standard: string, level: number, seed = Math.floor(Math.random() * 2 ** 31), now = new Date()) {
  const spec = examSpec(standard, level);
  if (!spec) throw badRequest("Unknown exam");
  const [targets, pool] = await Promise.all([
    db.word.findMany({ where: { hskTerms: { some: { level } } }, select: wordSelect }),
    db.word.findMany({ where: { hskTerms: { some: { level: { lte: level } } } }, select: wordSelect }),
  ]);
  // Levels 1-2 have three options per question, higher levels four, as on the real papers.
  const { paper, keys } = generateExam(spec, targets.map(toData), pool.map(toData), seededRng(seed), level <= 2 ? 3 : 4, level >= 4);
  const attempt = await db.examAttempt.create({
    data: { userId, standard, level, paper, keys, sectionStart: now, startedAt: now },
  });
  return { attemptId: attempt.id };
}

/** Starts an attempt at an official paper: the paper is shown as published, only the answer sheet is ours. */
export async function startOfficialExam(userId: string, paperId: string, now = new Date()) {
  const exam = await officialExam(paperId);
  if (!exam) throw badRequest("Unknown exam");
  const attempt = await db.examAttempt.create({
    data: { userId, standard: exam.standard, level: exam.level, origin: "official", paper: exam.paper, keys: exam.keys, sectionStart: now, startedAt: now },
  });
  return { attemptId: attempt.id };
}

/** Brings the stored section pointer up to the clock, and grades the attempt once its time is over. */
async function sync(attempt: Attempt, now: Date): Promise<Attempt> {
  if (attempt.submittedAt) return attempt;
  const clock = examClock(paperOf(attempt).sections, attempt.sectionIndex, attempt.sectionStart, now);
  if (clock.done) return finish(attempt, clock.sectionStart);
  if (clock.sectionIndex === attempt.sectionIndex) return attempt;
  return db.examAttempt.update({ where: { id: attempt.id }, data: { sectionIndex: clock.sectionIndex, sectionStart: clock.sectionStart } });
}

async function finish(attempt: Attempt, at: Date): Promise<Attempt> {
  return db.$transaction(async (tx) => {
    // Lock the row so an answer being saved right now is either graded or refused, never stored ungraded.
    await tx.$queryRaw`SELECT id FROM exam_attempt WHERE id = ${attempt.id} FOR UPDATE`;
    const fresh = await tx.examAttempt.findUniqueOrThrow({ where: { id: attempt.id } });
    if (fresh.submittedAt) return fresh;
    const result = gradeExam(paperOf(fresh), fresh.keys as ExamKeys, answersOf(fresh));
    return tx.examAttempt.update({ where: { id: fresh.id }, data: { submittedAt: at, result } });
  });
}

async function load(userId: string, attemptId: string, now: Date): Promise<Attempt> {
  const attempt = await db.examAttempt.findFirst({ where: { id: attemptId, userId } });
  if (!attempt) throw notFound("Exam");
  return sync(attempt, now);
}

function view(a: Attempt, now: Date) {
  const paper = paperOf(a);
  const base = { attemptId: a.id, standard: a.standard, level: a.level, origin: a.origin, paper, answers: answersOf(a), startedAt: a.startedAt };
  if (a.submittedAt) {
    const refs = paper.official ? referenceAnswers(paper.official.id) : {};
    return { ...base, status: "submitted" as const, submittedAt: a.submittedAt, result: a.result as unknown as SectionResult[], keys: a.keys as ExamKeys, refs };
  }
  const clock = examClock(paper.sections, a.sectionIndex, a.sectionStart, now);
  // A section that has not opened yet stays sealed: only the question numbers are sent,
  // so opening devtools cannot reveal future questions before their time. Official papers
  // are exempt — the whole printed paper is on screen by design.
  const visible = paper.official
    ? paper
    : {
        ...paper,
        sections: paper.sections.map((s, i) =>
          i <= a.sectionIndex ? s : { ...s, items: s.items.map((q): ExamQuestion => ({ number: q.number, type: q.type })) },
        ),
      };
  return { ...base, paper: visible, status: "running" as const, sectionIndex: a.sectionIndex, secondsLeft: clock.secondsLeft };
}
export type ExamView = ReturnType<typeof view>;

export async function getExam(userId: string, attemptId: string, now = new Date()) {
  return view(await load(userId, attemptId, now), now);
}

/** Saves answers for questions of the section that is open; a closed section cannot be changed. */
export async function saveAnswers(userId: string, attemptId: string, answers: Record<string, string>, now = new Date()) {
  // Allow for the client clock running slightly behind the server's.
  const attempt = await load(userId, attemptId, new Date(now.getTime() - GRACE_SECONDS * 1000));
  if (attempt.submittedAt) throw badRequest("Exam already submitted");
  const open = new Set(paperOf(attempt).sections[attempt.sectionIndex]!.items.map((q) => String(q.number)));
  const accepted = Object.fromEntries(Object.entries(answers).filter(([n]) => open.has(n)));
  if (Object.keys(accepted).length) {
    // Merge in SQL so two saves in flight cannot drop each other's answers.
    await db.$executeRaw`UPDATE exam_attempt SET answers = answers || ${JSON.stringify(accepted)}::jsonb WHERE id = ${attempt.id} AND submitted_at IS NULL AND section_index = ${attempt.sectionIndex}`;
  }
  return { saved: Object.keys(accepted).map(Number) };
}

/** Closes the open section early and opens the next one; closing the last section submits the paper. */
export async function nextSection(userId: string, attemptId: string, fromSection: number, now = new Date()) {
  let attempt = await load(userId, attemptId, now);
  if (!attempt.submittedAt && attempt.sectionIndex === fromSection) {
    if (fromSection + 1 >= paperOf(attempt).sections.length) {
      attempt = await finish(attempt, now);
    } else {
      await db.examAttempt.updateMany({
        where: { id: attempt.id, submittedAt: null, sectionIndex: fromSection },
        data: { sectionIndex: fromSection + 1, sectionStart: now },
      });
      attempt = await db.examAttempt.findUniqueOrThrow({ where: { id: attempt.id } });
    }
  }
  return view(attempt, now);
}

export async function submitExam(userId: string, attemptId: string, now = new Date()) {
  const attempt = await load(userId, attemptId, now);
  return view(attempt.submittedAt ? attempt : await finish(attempt, now), now);
}

export async function listExamAttempts(userId: string, now = new Date()) {
  const rows = await db.examAttempt.findMany({ where: { userId }, orderBy: { startedAt: "desc" }, take: 20 });
  const synced = await Promise.all(rows.map((r) => sync(r, now)));
  return synced.map((a) => ({
    attemptId: a.id,
    standard: a.standard,
    level: a.level,
    origin: a.origin,
    startedAt: a.startedAt,
    submitted: Boolean(a.submittedAt),
    result: (a.result as unknown as SectionResult[] | null) ?? null,
  }));
}
