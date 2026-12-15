import { Prisma, type ReviewCard } from "@prisma/client";
import { db } from "./db";
import { notFound } from "./errors";
import { lockCreditGroup, recordGroupCredits } from "./group-goals";
import { recordActivity } from "./progress";
import { newCard, rate, type CardState, type Rating } from "./srs";

type Tx = Prisma.TransactionClient;

export const QUEUE_SIZE = 20;
export const REVIEW_SESSION_COOKIE = "chinish-review-session";

/** Reconcile manual saves and missed lessons against the same unique review card. */
export async function addCard(tx: Tx, userId: string, wordId: string, origin: "saved" | "lesson_fail", now = new Date()) {
  const where = { userId_wordId: { userId, wordId } };
  const existing = await tx.reviewCard.findUnique({ where });
  if (!existing) {
    await tx.reviewCard.createMany({
      data: { userId, wordId, origin, savedAt: origin === "saved" ? now : null, ...newCard(now) },
      skipDuplicates: true,
    });
  }
  if (origin === "lesson_fail") {
    // A word missed in a lesson comes back into the due queue now.
    if (existing && existing.due <= now) return existing;
    await tx.reviewCard.updateMany({ where: { userId, wordId, due: { gt: now } }, data: { due: now } });
  } else {
    if (existing && (existing.origin !== "lesson_fail" || existing.savedAt)) return existing;
    await tx.reviewCard.updateMany({
      where: { userId, wordId, origin: "lesson_fail", savedAt: null },
      data: { savedAt: now },
    });
  }
  return tx.reviewCard.findUniqueOrThrow({ where });
}

export async function saveWord(userId: string, wordId: string) {
  const word = await db.word.findUnique({ where: { id: wordId }, select: { id: true } });
  if (!word) throw notFound("Word");
  const now = new Date();
  const card = await db.$transaction((tx) => addCard(tx, userId, wordId, "saved", now));
  return { cardId: card.id };
}

type HomeSavedWord = { id: string; simplified: string; traditional: string; pinyin: string; pinyinNumbered: string };

export type HomeRecentSavedWordsResult =
  | { state: "guest" | "empty" | "legacy" | "unavailable" }
  | { state: "ready"; words: HomeSavedWord[] };

export async function getHomeRecentSavedWords(userId: string, limit: number): Promise<HomeRecentSavedWordsResult> {
  const words = await db.$queryRaw<HomeSavedWord[]>`
    SELECT w.id, w.simplified, w.traditional, w.pinyin_marks AS pinyin, w.pinyin_numbered AS "pinyinNumbered"
    FROM review_card rc JOIN word w ON w.id = rc.word_id
    WHERE rc.user_id = ${userId} AND rc.saved_at IS NOT NULL
    ORDER BY rc.saved_at DESC, rc.id DESC LIMIT ${limit}`;
  if (words.length) return { state: "ready", words };
  const legacy = await db.reviewCard.findFirst({
    where: { userId, origin: "saved", savedAt: null }, select: { id: true },
  });
  return { state: legacy ? "legacy" : "empty" };
}

export async function removeWord(userId: string, wordId: string) {
  await db.reviewCard.deleteMany({ where: { userId, wordId } });
  return { removed: true };
}

export async function getQueue(userId: string, now = new Date()) {
  const where = { userId, due: { lte: now } };
  const [cards, dueCount, total] = await Promise.all([
    db.reviewCard.findMany({ where, orderBy: { due: "asc" }, take: QUEUE_SIZE, include: { word: true } }),
    db.reviewCard.count({ where }),
    db.reviewCard.count({ where: { userId } }),
  ]);
  return {
    dueCount,
    totalCards: total,
    cards: cards.map((c) => ({
      id: c.id,
      due: c.due,
      state: c.state,
      word: {
        id: c.word.id,
        simplified: c.word.simplified,
        traditional: c.word.traditional,
        pinyin: c.word.pinyinMarks,
        pinyinNumbered: c.word.pinyinNumbered,
        meaningEn: c.word.meaningEn,
        meaningVi: c.word.meaningVi,
        hskLevel: c.word.hskLevel,
      },
    })),
  };
}

const stateOf = (c: ReviewCard): CardState => ({
  due: c.due,
  stability: c.stability,
  difficulty: c.difficulty,
  elapsedDays: c.elapsedDays,
  scheduledDays: c.scheduledDays,
  learningSteps: c.learningSteps,
  reps: c.reps,
  lapses: c.lapses,
  state: c.state,
  lastReview: c.lastReview,
});

export async function rateCard(
  userId: string, cardId: string, rating: Rating, now = new Date(),
  { requestId, sessionId }: { requestId?: string; sessionId?: string } = {},
) {
  const previousResult = async () => {
    if (!requestId) return null;
    const log = await db.reviewLog.findUnique({
      where: { userId_requestId: { userId, requestId } },
      select: { nextDue: true, nextState: true },
    });
    return log?.nextDue && log.nextState !== null ? { due: log.nextDue, state: log.nextState } : null;
  };
  const replay = await previousResult();
  if (replay) return replay;

  const card = await db.reviewCard.findFirst({ where: { id: cardId, userId } });
  if (!card) throw notFound("Card");
  const next = rate(stateOf(card), rating, now);
  try {
    await db.$transaction(async (tx) => {
      const groupId = await lockCreditGroup(tx, userId, now);
      const log = await tx.reviewLog.create({
        data: {
          cardId: card.id,
          userId,
          rating,
          state: card.state,
          due: card.due,
          stability: card.stability,
          difficulty: card.difficulty,
          elapsedDays: next.elapsedDays,
          scheduledDays: next.scheduledDays,
          reviewedAt: now,
          requestId,
          sessionId,
          ...(requestId ? { nextDue: next.due, nextState: next.state } : {}),
        },
        select: { id: true },
      });
      await tx.reviewCard.update({ where: { id: card.id }, data: next });
      await recordActivity(tx, userId, 0, now);
      if (!groupId) return;
      const previous = await tx.reviewLog.findFirst({
        where: { userId, sessionId: sessionId ?? null, reviewedAt: { lte: now }, id: { not: log.id } },
        orderBy: { reviewedAt: "desc" },
        select: { reviewedAt: true },
      });
      const seconds = previous ? Math.min(60, Math.floor((now.getTime() - previous.reviewedAt.getTime()) / 1000)) : 15;
      await recordGroupCredits(tx, groupId, userId, now, [
        { kind: "MINUTES", sourceKey: log.id, seconds },
        ...(rating >= 2 ? [{ kind: "WORDS" as const, sourceKey: card.wordId }] : []),
      ]);
    });
  } catch (error) {
    if (requestId && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const replay = await previousResult();
      if (replay) return replay;
    }
    throw error;
  }
  return { due: next.due, state: next.state };
}
