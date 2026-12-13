import { z } from "zod";
import { dictionaryMeaningLanguage } from "@/lib/dictionary";
import { listedUser, requirePermissionForUser } from "./admin-access";
import { logAdminAction } from "./admin-audit";
import { db } from "./db";
import { badRequest, conflict, notFound, tooManyRequests } from "./errors";
import { displayLeaderboardName } from "./leaderboard";
import type { ContributionKind, ContributionReaction, ContributionStatus } from "@prisma/client";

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
  z.object({ ...baseShape, kind: z.literal("COMMENT"), parentId: z.string().min(1).max(64).optional() }).strict(),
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
  parentId: string | null;
  kind: ContributionKind;
  body: string;
  language: string | null;
  pinyin: string | null;
  translationVi: string | null;
  translationEn: string | null;
  sourceNote: string | null;
  createdAt: string;
  replyCount: number;
  likeCount: number;
  dislikeCount: number;
  viewerReaction: ContributionReaction | null;
  author: { name: string; image: string | null } | null;
};

export type OwnContributionStatus = {
  id: string;
  kind: ContributionKind;
  status: ContributionStatus;
  parentId: string | null;
  createdAt: string;
};

type ContributionRow = {
  id: string;
  parentId?: string | null;
  kind: ContributionKind;
  body: string;
  language: string | null;
  pinyin: string | null;
  translationVi: string | null;
  translationEn: string | null;
  sourceNote: string | null;
  createdAt: Date;
  author?: { name: string | null; email: string; image: string | null } | null;
};

function toPublic(row: ContributionRow, locale?: string): PublicContribution {
  return {
    id: row.id,
    parentId: row.parentId ?? null,
    kind: row.kind,
    body: row.body,
    language: row.language,
    pinyin: row.pinyin,
    translationVi: locale === undefined || locale === "vi" ? row.translationVi : null,
    translationEn: locale === undefined || locale === "en" ? row.translationEn : null,
    sourceNote: row.sourceNote,
    createdAt: row.createdAt.toISOString(),
    replyCount: 0,
    likeCount: 0,
    dislikeCount: 0,
    viewerReaction: null,
    author: row.author
      ? { name: displayLeaderboardName(row.author.name, row.author.email), image: row.author.image }
      : null,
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

function localeVisibility(locale: string) {
  const meaningLanguage = dictionaryMeaningLanguage(locale);
  return meaningLanguage
    ? { NOT: { kind: "MEANING" as const, language: { not: meaningLanguage } } }
    : { NOT: { kind: "MEANING" as const } };
}

export async function listApprovedContributions(
  wordId: string,
  locale: string,
  options: { cursor?: string; parentId?: string; viewerId?: string | null } | string = {},
): Promise<{ items: PublicContribution[]; nextCursor: string | null; total: number }> {
  const { cursor, parentId, viewerId } = typeof options === "string" ? { cursor: options } : options;
  const visible = localeVisibility(locale);
  if (parentId) {
    const root = await db.wordContribution.findFirst({
      where: { id: parentId, wordId, parentId: null, status: "APPROVED", ...visible },
      select: { id: true },
    });
    if (!root) throw notFound("Contribution");
  }
  const where = {
    wordId,
    parentId: parentId ?? null,
    status: "APPROVED" as const,
    ...visible,
  };
  const decoded = cursor ? decodeContributionCursor(cursor) : null;
  const [total, rows] = await Promise.all([
    db.wordContribution.count({ where }),
    db.wordContribution.findMany({
      where: {
        ...where,
        ...(decoded ? { OR: [{ createdAt: { lt: decoded.createdAt } }, { createdAt: decoded.createdAt, id: { lt: decoded.id } }] } : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: CONTRIBUTION_PAGE_SIZE + 1,
      include: { author: { select: { name: true, email: true, image: true } } },
    }),
  ]);
  const page = rows.slice(0, CONTRIBUTION_PAGE_SIZE);
  const last = page[page.length - 1];
  const ids = page.map((row) => row.id);
  const [replies, reactions, viewerReactions] = ids.length
    ? await Promise.all([
      db.wordContribution.groupBy({
        by: ["parentId"],
        where: { parentId: { in: ids }, status: "APPROVED" },
        _count: { _all: true },
      }),
      db.wordContributionReaction.groupBy({
        by: ["contributionId", "kind"],
        where: { contributionId: { in: ids } },
        _count: { _all: true },
      }),
      viewerId
        ? db.wordContributionReaction.findMany({
          where: { userId: viewerId, contributionId: { in: ids } },
          select: { contributionId: true, kind: true },
        })
        : Promise.resolve([]),
    ])
    : [[], [], []];
  const replyCounts = new Map(replies.flatMap((group) => group.parentId ? [[group.parentId, group._count._all] as const] : []));
  const reactionCounts = new Map(reactions.map((group) => [`${group.contributionId}:${group.kind}`, group._count._all]));
  const viewerById = new Map(viewerReactions.map((reaction) => [reaction.contributionId, reaction.kind]));
  return {
    items: page.map((row) => ({
      ...toPublic(row, locale),
      replyCount: replyCounts.get(row.id) ?? 0,
      likeCount: reactionCounts.get(`${row.id}:LIKE`) ?? 0,
      dislikeCount: reactionCounts.get(`${row.id}:DISLIKE`) ?? 0,
      viewerReaction: viewerById.get(row.id) ?? null,
    })),
    nextCursor: rows.length > CONTRIBUTION_PAGE_SIZE && last ? encodeContributionCursor(last.createdAt, last.id) : null,
    total,
  };
}

export async function listOwnContributionStatuses(wordId: string, authorId: string): Promise<OwnContributionStatus[]> {
  const rows = await db.wordContribution.findMany({
    where: { wordId, authorId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: CONTRIBUTION_PAGE_SIZE,
  });
  return rows.map((r) => ({ id: r.id, kind: r.kind, status: r.status, parentId: r.parentId, createdAt: r.createdAt.toISOString() }));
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
    parentId: input.kind === "COMMENT" ? input.parentId ?? null : null,
  };
}

function payloadMatches(row: ContributionRow & { wordId: string; parentId: string | null }, wordId: string, normalized: ReturnType<typeof normalizeInput>): boolean {
  return row.wordId === wordId
    && row.parentId === normalized.parentId
    && row.kind === normalized.kind
    && row.body === normalized.body
    && row.language === normalized.language
    && row.pinyin === normalized.pinyin
    && row.translationVi === normalized.translationVi
    && row.translationEn === normalized.translationEn
    && row.sourceNote === normalized.sourceNote;
}

export async function submitContribution(wordId: string, authorId: string, rawInput: unknown, locale = "vi"): Promise<{ id: string; status: ContributionStatus; replay: boolean }> {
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
    if (normalized.parentId) {
      const parents = await tx.$queryRaw<Array<{ id: string; word_id: string; parent_id: string | null; status: string; kind: string; language: string | null }>>`
        SELECT id, word_id, parent_id, status::text, kind::text, language
        FROM word_contribution WHERE id = ${normalized.parentId} FOR UPDATE
      `;
      const parent = parents[0];
      if (!parent || parent.word_id !== wordId || parent.status !== "APPROVED"
        || (parent.kind === "MEANING" && parent.language !== dictionaryMeaningLanguage(locale))
        || (parent.kind === "MEANING" && dictionaryMeaningLanguage(locale) === null)) {
        throw notFound("Contribution");
      }
      if (parent.parent_id !== null) throw badRequest("Replies can only answer a top-level contribution");
    }
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recent = await tx.wordContribution.count({ where: { authorId, createdAt: { gte: since } } });
    if (recent >= CONTRIBUTION_DAILY_QUOTA) {
      throw tooManyRequests("Contribution limit reached for the last 24 hours");
    }
    const created = await tx.wordContribution.create({
      data: {
        wordId,
        parentId: normalized.parentId,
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
  return !!userId && listedUser(userId, process.env.CHINISH_MODERATOR_USER_IDS);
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
  const parentIds = [...new Set(page.flatMap((r) => r.parentId ? [r.parentId] : []))];
  const parents = parentIds.length
    ? await db.wordContribution.findMany({ where: { id: { in: parentIds } }, select: { id: true, body: true, kind: true } })
    : [];
  const parentById = new Map(parents.map((parent) => [parent.id, { body: parent.body, kind: parent.kind }]));
  return {
    items: page.map((r) => ({
      ...toPublic(r),
      status: r.status as "PENDING" | "APPROVED",
      word: r.word,
      parent: r.parentId ? parentById.get(r.parentId) ?? null : null,
    })),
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
  await requirePermissionForUser(reviewerId, "community");
  if (decision !== "APPROVED" && decision !== "REJECTED" && decision !== "HIDDEN") throw badRequest("Invalid moderation decision");
  const expectedStatus: ContributionStatus = decision === "HIDDEN" ? "APPROVED" : "PENDING";
  return db.$transaction(async (tx) => {
    const existing = await tx.wordContribution.findUnique({ where: { id }, select: { id: true, parentId: true } });
    if (!existing) throw notFound("Contribution");
    if (decision === "APPROVED" && existing.parentId) {
      const roots = await tx.$queryRaw<Array<{ status: string; parent_id: string | null }>>`
        SELECT status::text, parent_id FROM word_contribution WHERE id = ${existing.parentId} FOR UPDATE
      `;
      if (roots[0]?.status !== "APPROVED" || roots[0]?.parent_id !== null) throw conflict("The parent contribution is no longer visible");
    }
    const updated = await tx.wordContribution.updateMany({
      where: { id, status: expectedStatus },
      data: { status: decision, reviewedAt: new Date(), reviewerId },
    });
    if (updated.count === 0) throw conflict("This contribution was already reviewed");
    await logAdminAction({
      actorId: reviewerId, action: "community.moderate", targetType: "contribution", targetId: id,
      metadata: { decision },
    }, tx);
    return tx.wordContribution.findUniqueOrThrow({ where: { id }, select: { id: true, status: true, wordId: true } });
  });
}

export async function reactToContribution(
  wordId: string,
  userId: string,
  locale: string,
  contributionId: string,
  reaction: ContributionReaction | null,
): Promise<{ id: string; likeCount: number; dislikeCount: number; viewerReaction: ContributionReaction | null }> {
  return db.$transaction(async (tx) => {
    const initial = await tx.wordContribution.findUnique({ where: { id: contributionId }, select: { parentId: true } });
    if (!initial) throw notFound("Contribution");
    type LockedContribution = { word_id: string; parent_id: string | null; status: string; kind: string; language: string | null };
    let root: LockedContribution | null = null;
    if (initial.parentId) {
      const roots = await tx.$queryRaw<LockedContribution[]>`
        SELECT word_id, parent_id, status::text, kind::text, language
        FROM word_contribution WHERE id = ${initial.parentId} FOR UPDATE
      `;
      root = roots[0] ?? null;
      if (!root || root.word_id !== wordId || root.parent_id !== null || root.status !== "APPROVED"
        || (root.kind === "MEANING" && (dictionaryMeaningLanguage(locale) === null || root.language !== dictionaryMeaningLanguage(locale)))) {
        throw notFound("Contribution");
      }
    }
    const targets = await tx.$queryRaw<Array<{ id: string; word_id: string; parent_id: string | null; status: string; kind: string; language: string | null }>>`
      SELECT id, word_id, parent_id, status::text, kind::text, language
      FROM word_contribution WHERE id = ${contributionId} FOR UPDATE
    `;
    const target = targets[0];
    if (!target || target.word_id !== wordId || target.status !== "APPROVED"
      || (target.kind === "MEANING" && (dictionaryMeaningLanguage(locale) === null || target.language !== dictionaryMeaningLanguage(locale)))
      || (target.parent_id && (!root || root.status !== "APPROVED"))) {
      throw notFound("Contribution");
    }
    if (reaction === null) {
      await tx.wordContributionReaction.deleteMany({ where: { contributionId, userId } });
    } else {
      await tx.wordContributionReaction.upsert({
        where: { contributionId_userId: { contributionId, userId } },
        create: { contributionId, userId, kind: reaction },
        update: { kind: reaction },
      });
    }
    const groups = await tx.wordContributionReaction.groupBy({
      by: ["kind"],
      where: { contributionId },
      _count: { _all: true },
    });
    return {
      id: contributionId,
      likeCount: groups.find((group) => group.kind === "LIKE")?._count._all ?? 0,
      dislikeCount: groups.find((group) => group.kind === "DISLIKE")?._count._all ?? 0,
      viewerReaction: reaction,
    };
  });
}
