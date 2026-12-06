import { z } from "zod";
import { dictionaryMeaningLanguage } from "@/lib/dictionary";
import { db } from "./db";
import { badRequest, conflict, forbidden, notFound, tooManyRequests } from "./errors";
import type { ContributionKind, ContributionStatus } from "@prisma/client";

/** Community contributions. Every submission starts PENDING and stays
 *  invisible to other users until a moderator approves it. Nothing here
 *  writes to the curated dictionary: promotion is a separate, explicit
 *  editorial step. Public responses never carry author IDs, emails or
 *  reviewer IDs. */

export const CONTRIBUTION_PAGE_SIZE = 20;
export const MODERATION_PAGE_SIZE = 50;
export const CONTRIBUTION_DAILY_QUOTA = 5;

const trimmed = (max: number) => z.string().trim().min(1).max(max);
const blankToNull = (max: number) =>
  z.string().trim().max(max).transform((v) => (v === "" ? null : v)).nullable().optional();

const baseShape = {
  requestId: z.string().uuid(),
  body: trimmed(1000),
};

export const contributionInputSchema = z.discriminatedUnion("kind", [
  z.object({ ...baseShape, kind: z.literal("COMMENT") }).strict(),
  z.object({
    ...baseShape,
    kind: z.literal("MEANING"),
    language: z.enum(["vi", "en"]),
    sourceNote: trimmed(300),
  }).strict(),
  z.object({
    ...baseShape,
    kind: z.literal("EXAMPLE"),
    sourceNote: trimmed(300),
    pinyin: blankToNull(250),
    translationVi: blankToNull(1000),
    translationEn: blankToNull(1000),
  }).strict(),
]).superRefine((input, ctx) => {
  // Supplementary-plane Han counts too: test the script property, not the
  // BMP-only shared helper.
  if (input.kind === "EXAMPLE" && !/\p{Script=Han}/u.test(input.body)) {
    ctx.addIssue({ code: "custom", path: ["body"], message: "Example must contain at least one Chinese character" });
  }
});

export type ContributionInput = z.infer<typeof contributionInputSchema>;

export type PublicContribution = {
  id: string;
  kind: ContributionKind;
  body: string;
  language: string | null;
  pinyin: string | null;
  translationVi: string | null;
  translationEn: string | null;
  sourceNote: string | null;
  createdAt: string;
};

export type OwnContributionStatus = {
  id: string;
  kind: ContributionKind;
  status: ContributionStatus;
  createdAt: string;
};

type ContributionRow = {
  id: string;
  kind: ContributionKind;
  body: string;
  language: string | null;
  pinyin: string | null;
  translationVi: string | null;
  translationEn: string | null;
  sourceNote: string | null;
  createdAt: Date;
};

function toPublic(row: ContributionRow, locale?: string): PublicContribution {
  return {
    id: row.id,
    kind: row.kind,
    body: row.body,
    language: row.language,
    pinyin: row.pinyin,
    translationVi: locale === undefined || locale === "vi" ? row.translationVi : null,
    translationEn: locale === undefined || locale === "en" ? row.translationEn : null,
    sourceNote: row.sourceNote,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Cursor encoding the (createdAt, id) sort keys: "<ISO timestamp>|<id>". */
export function encodeContributionCursor(createdAt: Date, id: string): string {
  return `${createdAt.toISOString()}|${id}`;
}

function decodeContributionCursor(cursor: string): { createdAt: Date; id: string } {
  const [iso, id] = cursor.split("|");
  if (!iso || !id || cursor.split("|").length !== 2) throw badRequest("Invalid cursor");
  const createdAt = new Date(iso);
  if (Number.isNaN(createdAt.getTime())) throw badRequest("Invalid cursor");
  return { createdAt, id };
}

export async function listApprovedContributions(wordId: string, locale: string, cursor?: string): Promise<{ items: PublicContribution[]; nextCursor: string | null }> {
  const decoded = cursor ? decodeContributionCursor(cursor) : null;
  const meaningLanguage = dictionaryMeaningLanguage(locale);
  const rows = await db.wordContribution.findMany({
    where: {
      wordId,
      status: "APPROVED",
      ...(meaningLanguage
        ? { NOT: { kind: "MEANING", language: { not: meaningLanguage } } }
        : { NOT: { kind: "MEANING" } }),
      ...(decoded ? { OR: [{ createdAt: { lt: decoded.createdAt } }, { createdAt: decoded.createdAt, id: { lt: decoded.id } }] } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: CONTRIBUTION_PAGE_SIZE + 1,
  });
  const page = rows.slice(0, CONTRIBUTION_PAGE_SIZE);
  const last = page[page.length - 1];
  return {
    items: page.map((row) => toPublic(row, locale)),
    nextCursor: rows.length > CONTRIBUTION_PAGE_SIZE && last ? encodeContributionCursor(last.createdAt, last.id) : null,
  };
}

export async function listOwnContributionStatuses(wordId: string, authorId: string): Promise<OwnContributionStatus[]> {
  const rows = await db.wordContribution.findMany({
    where: { wordId, authorId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: CONTRIBUTION_PAGE_SIZE,
  });
  return rows.map((r) => ({ id: r.id, kind: r.kind, status: r.status, createdAt: r.createdAt.toISOString() }));
}

/** Normalized payload used for idempotent-replay comparison. */
function normalizeInput(input: ContributionInput) {
  return {
    kind: input.kind,
    body: input.body,
    language: input.kind === "MEANING" ? input.language : null,
    pinyin: input.kind === "EXAMPLE" ? (input.pinyin ?? null) : null,
    translationVi: input.kind === "EXAMPLE" ? (input.translationVi ?? null) : null,
    translationEn: input.kind === "EXAMPLE" ? (input.translationEn ?? null) : null,
    sourceNote: input.kind === "COMMENT" ? null : input.sourceNote,
  };
}

function payloadMatches(row: ContributionRow & { wordId: string }, wordId: string, normalized: ReturnType<typeof normalizeInput>): boolean {
  return row.wordId === wordId
    && row.kind === normalized.kind
    && row.body === normalized.body
    && row.language === normalized.language
    && row.pinyin === normalized.pinyin
    && row.translationVi === normalized.translationVi
    && row.translationEn === normalized.translationEn
    && row.sourceNote === normalized.sourceNote;
}

export async function submitContribution(wordId: string, authorId: string, rawInput: unknown): Promise<{ id: string; status: ContributionStatus; replay: boolean }> {
  const input = contributionInputSchema.parse(rawInput);
  const normalized = normalizeInput(input);
  return db.$transaction(async (tx) => {
    // Serialize this author's submissions so the replay lookup, quota
    // check and insert cannot race each other.
    await tx.$queryRaw`SELECT id FROM "user" WHERE id = ${authorId} FOR UPDATE`;
    const existing = await tx.wordContribution.findUnique({
      where: { authorId_requestId: { authorId, requestId: input.requestId } },
    });
    if (existing) {
      if (!payloadMatches(existing, wordId, normalized)) {
        throw conflict("This request ID was already used with different content");
      }
      return { id: existing.id, status: existing.status, replay: true };
    }
    const word = await tx.word.findUnique({ where: { id: wordId }, select: { id: true } });
    if (!word) throw notFound("Word");
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recent = await tx.wordContribution.count({ where: { authorId, createdAt: { gte: since } } });
    if (recent >= CONTRIBUTION_DAILY_QUOTA) {
      throw tooManyRequests("Contribution limit reached for the last 24 hours");
    }
    const created = await tx.wordContribution.create({
      data: {
        wordId,
        authorId,
        requestId: input.requestId,
        kind: normalized.kind,
        status: "PENDING",
        body: normalized.body,
        language: normalized.language,
        pinyin: normalized.pinyin,
        translationVi: normalized.translationVi,
        translationEn: normalized.translationEn,
        sourceNote: normalized.sourceNote,
      },
    });
    return { id: created.id, status: created.status, replay: false };
  });
}

/** Server-only moderator allowlist, comma-separated user IDs, default empty. */
export function isModerator(userId: string | null): boolean {
  if (!userId) return false;
  const ids = (process.env.CHINISH_MODERATOR_USER_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return ids.includes(userId);
}

export async function listModerationQueue(status: "PENDING" | "APPROVED", cursor?: string) {
  const decoded = cursor ? decodeContributionCursor(cursor) : null;
  const rows = await db.wordContribution.findMany({
    where: {
      status,
      ...(decoded ? { OR: [{ createdAt: { gt: decoded.createdAt } }, { createdAt: decoded.createdAt, id: { gt: decoded.id } }] } : {}),
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: MODERATION_PAGE_SIZE + 1,
    include: { word: { select: { id: true, simplified: true, traditional: true, pinyinMarks: true } } },
  });
  const page = rows.slice(0, MODERATION_PAGE_SIZE);
  const last = page[page.length - 1];
  return {
    items: page.map((r) => ({ ...toPublic(r), status: r.status as "PENDING" | "APPROVED", word: r.word })),
    nextCursor: rows.length > MODERATION_PAGE_SIZE && last ? encodeContributionCursor(last.createdAt, last.id) : null,
  };
}

export type ModerationDecision = "APPROVED" | "REJECTED" | "HIDDEN";

/**
 * Applies a decision with a conditional update on (id, expected status),
 * so two reviewers racing on the same item cannot both win. The second
 * one gets a conflict error.
 */
export async function moderateContribution(reviewerId: string, id: string, decision: ModerationDecision): Promise<{ id: string; status: ContributionStatus; wordId: string }> {
  if (!isModerator(reviewerId)) throw forbidden("Only moderators can review contributions");
  const expectedStatus: ContributionStatus = decision === "HIDDEN" ? "APPROVED" : "PENDING";
  const updated = await db.wordContribution.updateMany({
    where: { id, status: expectedStatus },
    data: { status: decision, reviewedAt: new Date(), reviewerId },
  });
  if (updated.count === 0) {
    const existing = await db.wordContribution.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw notFound("Contribution");
    throw conflict("This contribution was already reviewed");
  }
  const row = await db.wordContribution.findUniqueOrThrow({ where: { id }, select: { id: true, status: true, wordId: true } });
  return row;
}
