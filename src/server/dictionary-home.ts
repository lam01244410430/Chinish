// Home-only read adapters for the dictionary landing (Piece A).
//
// Every loader is independent: the landing runs them in parallel and renders
// each section from its own state, so one failing source never blanks the
// page. Nothing here exposes emails, private ranks, or pending content —
// community rows are APPROVED public comments only, exam rows are users who
// opted into the leaderboard, and streak data never leaves the browser.

import type { ContributionReaction } from "@prisma/client";
import { db } from "./db";
import { displayLeaderboardName } from "./leaderboard";

// ---------------------------------------------------------------- HSK bands

export type HskBand = { level: number; label: string; count: number };
export type HskCountsResult = { state: "ok"; bands: HskBand[] } | { state: "unavailable" };

const HSK_LEVELS = [1, 2, 3, 4, 5, 6, 7] as const;

function hskBandLabel(level: number): string {
  return level >= 7 ? "7-9" : String(level);
}

/** Real HSK term counts from the HSK 3.0 import (ivankra/hsk30). Never a
 * fabricated total: on a database error the section reports unavailable. */
export async function getHskCounts(): Promise<HskCountsResult> {
  try {
    const rows = await db.hskTerm.groupBy({
      by: ["level"],
      _count: { _all: true },
      orderBy: { level: "asc" },
    });
    const byLevel = new Map(rows.map((row) => [row.level, row._count._all]));
    return {
      state: "ok",
      bands: HSK_LEVELS.map((level) => ({
        level,
        label: hskBandLabel(level),
        count: byLevel.get(level) ?? 0,
      })),
    };
  } catch {
    return { state: "unavailable" };
  }
}

// ------------------------------------------------------------- Community

export type HomeCommunityPost = {
  id: string;
  wordId: string;
  wordSimplified: string;
  wordTraditional: string;
  wordPinyinNumbered: string;
  body: string;
  createdAt: string;
  likeCount: number;
  replyCount: number;
  viewerReaction: ContributionReaction | null;
  author: { id: string; name: string; image: string | null };
};

export type HomeCommunityResult = { state: "ok"; posts: HomeCommunityPost[] } | { state: "unavailable" };

/**
 * The three latest APPROVED root comments (kind COMMENT, no parent). No pin:
 * the first card is simply the latest approved post — a pinned announcement
 * needs a designated announcement id, which does not exist yet. Like and
 * reply counts are real; there is no invented hot content.
 */
export async function getHomeCommunity(viewerId: string | null): Promise<HomeCommunityResult> {
  try {
    const rows = await db.wordContribution.findMany({
      where: { kind: "COMMENT", parentId: null, status: "APPROVED" },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 3,
      include: {
        author: { select: { id: true, name: true, email: true, image: true } },
        word: { select: { simplified: true, traditional: true, pinyinNumbered: true } },
      },
    });
    if (rows.length === 0) return { state: "ok", posts: [] };
    const ids = rows.map((row) => row.id);
    const [replyRows, likeRows, viewerRows] = await Promise.all([
      db.wordContribution.groupBy({
        by: ["parentId"],
        where: { parentId: { in: ids }, status: "APPROVED" },
        _count: { _all: true },
      }),
      db.wordContributionReaction.groupBy({
        by: ["contributionId", "kind"],
        where: { contributionId: { in: ids }, kind: "LIKE" },
        _count: { _all: true },
      }),
      viewerId
        ? db.wordContributionReaction.findMany({
            where: { contributionId: { in: ids }, userId: viewerId },
            select: { contributionId: true, kind: true },
          })
        : Promise.resolve([] as { contributionId: string; kind: ContributionReaction }[]),
    ]);
    const replyCounts = new Map(replyRows.filter((r) => r.parentId).map((r) => [r.parentId as string, r._count._all]));
    const likeCounts = new Map(likeRows.map((r) => [r.contributionId, r._count._all]));
    const viewerReactions = new Map(viewerRows.map((r) => [r.contributionId, r.kind]));
    return {
      state: "ok",
      posts: rows.map((row) => ({
        id: row.id,
        wordId: row.wordId,
        wordSimplified: row.word.simplified,
        wordTraditional: row.word.traditional,
        wordPinyinNumbered: row.word.pinyinNumbered,
        body: row.body,
        createdAt: row.createdAt.toISOString(),
        likeCount: likeCounts.get(row.id) ?? 0,
        replyCount: replyCounts.get(row.id) ?? 0,
        viewerReaction: viewerReactions.get(row.id) ?? null,
        author: {
          id: row.author.id,
          name: displayLeaderboardName(row.author.name, row.author.email),
          image: row.author.image,
        },
      })),
    };
  } catch {
    return { state: "unavailable" };
  }
}

// ------------------------------------------------------------ Exam board

export type ExamBoardRow = {
  rank: number;
  userId: string;
  name: string;
  image: string | null;
  standard: string;
  level: number;
  correct: number;
  total: number;
  submittedAt: string;
};

export type HomeExamBoardResult =
  | { state: "ok"; rows: ExamBoardRow[] }
  | { state: "empty" }
  | { state: "unavailable" };

type SectionScore = { correct: number; total: number };

/** A submitted attempt's stored result must be a non-empty list of sections
 * with sane counts; anything else is skipped, never shown as a score. */
function parseResultSections(result: unknown): SectionScore | null {
  if (!Array.isArray(result)) return null;
  let correct = 0;
  let total = 0;
  for (const section of result) {
    if (!section || typeof section !== "object") return null;
    const { correct: c, total: t } = section as { correct?: unknown; total?: unknown };
    if (typeof c !== "number" || typeof t !== "number" || c < 0 || t < 0 || c > t) return null;
    correct += c;
    total += t;
  }
  if (total === 0) return null;
  return { correct, total };
}

/**
 * Mock-exam leaderboard policy (HSK tab only; HSKK/TOCFL/BCT/YCT have no
 * attempt data in V1 and render honest empty states):
 * - Cohort: every SUBMITTED HSK attempt (standard "2.0" or "3.0", any level).
 * - One row per person: their best attempt by score ratio (correct/total);
 *   a ratio tie keeps the earliest submission.
 * - Only opted-in users without an administrative visibility override appear.
 * - Ranking: ratio desc, then earliest submission, then user id (stable).
 * - Displayed score is the genuine fraction correct/total — there is no
 *   invented points field.
 */
export async function getHomeExamBoard(): Promise<HomeExamBoardResult> {
  const board = await getRankedExamBoard("podium");
  return board.state === "ok" ? { state: "ok", rows: board.rows.slice(0, 3) } : board;
}

export async function getRankedExamBoard(scope: "podium" | "full" = "full"): Promise<HomeExamBoardResult> {
  try {
    const attempts = await db.examAttempt.findMany({
      where: {
        standard: { in: ["2.0", "3.0"] },
        submittedAt: { not: null },
        ...(scope === "full" ? { user: { showOnLeaderboard: true, leaderboardHidden: false } } : {}),
      },
      select: {
        user: { select: { id: true, name: true, email: true, image: true, showOnLeaderboard: true, leaderboardHidden: true } },
        userId: true,
        standard: true,
        level: true,
        result: true,
        submittedAt: true,
      },
      ...(scope === "podium" ? { orderBy: { submittedAt: "asc" }, take: 500 } : {}),
    });
    type Best = {
      user: (typeof attempts)[number]["user"];
      standard: string;
      level: number;
      score: SectionScore;
      ratio: number;
      submittedAt: Date;
    };
    const best = new Map<string, Best>();
    for (const attempt of attempts) {
      if (!attempt.submittedAt || !attempt.user.showOnLeaderboard || attempt.user.leaderboardHidden) continue;
      const score = parseResultSections(attempt.result);
      if (!score) continue;
      const ratio = score.correct / score.total;
      const prev = best.get(attempt.userId);
      if (!prev || ratio > prev.ratio || (ratio === prev.ratio && attempt.submittedAt < prev.submittedAt)) {
        best.set(attempt.userId, {
          user: attempt.user,
          standard: attempt.standard,
          level: attempt.level,
          score,
          ratio,
          submittedAt: attempt.submittedAt,
        });
      }
    }
    const ranked = [...best.values()]
      .sort((a, b) => b.ratio - a.ratio || +a.submittedAt - +b.submittedAt || (a.user.id < b.user.id ? -1 : 1));
    if (ranked.length === 0) return { state: "empty" };
    return {
      state: "ok",
      rows: ranked.map((entry, i) => ({
        rank: i + 1,
        userId: entry.user.id,
        name: displayLeaderboardName(entry.user.name, entry.user.email),
        image: entry.user.image,
        standard: entry.standard,
        level: entry.level,
        correct: entry.score.correct,
        total: entry.score.total,
        submittedAt: entry.submittedAt.toISOString(),
      })),
    };
  } catch {
    return { state: "unavailable" };
  }
}
