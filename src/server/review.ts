import { createHash } from "node:crypto";
import type { Prisma, ReviewCard } from "@prisma/client";
import { db } from "./db";
import { conflict, notFound } from "./errors";
import { recordActivity } from "./progress";
import { newCard, rate, type CardState, type Rating } from "./srs";

type Tx = Prisma.TransactionClient;

export const QUEUE_SIZE = 20;

/** Adds a word to the user's review queue. Does nothing if the card already exists. */
export async function addCard(tx: Tx, userId: string, wordId: string, origin: "saved" | "lesson_fail", now = new Date()) {
  const existing = await tx.reviewCard.findUnique({ where: { userId_wordId: { userId, wordId } } });
  if (existing) {
    // A word missed in a lesson comes back into the due queue now.
    if (origin === "lesson_fail" && existing.due > now) return tx.reviewCard.update({ where: { id: existing.id }, data: { due: now } });
    return existing;
  }
  return tx.reviewCard.create({ data: { userId, wordId, origin, ...newCard(now) } });
}

export async function saveWord(userId: string, wordId: string) {
  const word = await db.word.findUnique({ where: { id: wordId }, select: { id: true } });
  if (!word) throw notFound("Word");
  const card = await addCard(db, userId, wordId, "saved");
  return { cardId: card.id };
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

function logData(card: ReviewCard, next: CardState, rating: Rating, reviewedAt: Date) {
  return {
    cardId: card.id,
    userId: card.userId,
    rating,
    state: card.state,
    due: card.due,
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays: next.elapsedDays,
    scheduledDays: next.scheduledDays,
    reviewedAt,
  };
}

const cardVersion = ({ id, userId, lastReview, due, reps }: ReviewCard) => ({ id, userId, lastReview, due, reps });

export async function rateCard(userId: string, cardId: string, rating: Rating, now = new Date()) {
  const card = await db.reviewCard.findFirst({ where: { id: cardId, userId } });
  if (!card) throw notFound("Card");
  const next = rate(stateOf(card), rating, now);
  await db.$transaction(async (tx) => {
    const { count } = await tx.reviewCard.updateMany({ where: cardVersion(card), data: next });
    if (!count) throw conflict("Card was reviewed on another device");
    await tx.reviewLog.create({ data: logData(card, next, rating, now) });
    await recordActivity(tx, userId, 0, now);
  });
  return { due: next.due, state: next.state };
}

export async function getOfflineReview(userId: string) {
  const cards = await db.reviewCard.findMany({
    where: { userId },
    orderBy: [{ due: "asc" }, { id: "asc" }],
    select: {
      id: true, due: true, stability: true, difficulty: true, elapsedDays: true, scheduledDays: true,
      learningSteps: true, reps: true, lapses: true, state: true, lastReview: true,
      word: { select: { simplified: true, pinyinMarks: true, meaningVi: true, meaningEn: true } },
    },
  });
  return { account: userId, cards };
}

type OfflineRating = {
  requestId: string;
  cardId: string;
  rating: Rating;
  reviewedAt: Date;
  previousReview: Date | null;
  previousDue: Date;
  previousRequest?: string;
  previousReps?: number;
  downloadedAt: Date;
};

const offlineLogId = (userId: string, requestId: string) =>
  "offline_" + createHash("sha256").update(userId + ":" + requestId).digest("hex");

export async function syncOfflineRating(userId: string, event: OfflineRating, now = new Date()) {
  const id = offlineLogId(userId, event.requestId);
  const seen = { id, userId };
  const applied = { status: "applied" } as const;
  const stale = { status: "conflict" } as const;

  return db.$transaction(async (tx) => {
    const alreadyApplied = () => tx.reviewLog.findFirst({ where: seen, select: { id: true } });
    const conflictOrRetry = async () => (await alreadyApplied()) ? applied : stale;
    if (await alreadyApplied()) return applied;
    const card = await tx.reviewCard.findFirst({ where: { id: event.cardId, userId } });
    if (!card) return conflictOrRetry();
    if (event.previousRequest) {
      const prior = await tx.reviewLog.findFirst({
        where: { id: offlineLogId(userId, event.previousRequest), cardId: card.id, userId },
        select: { reviewedAt: true, resultingDue: true },
      });
      if (!prior || card.reps !== event.previousReps || card.lastReview?.getTime() !== prior.reviewedAt.getTime()) return conflictOrRetry();
      if (card.due.getTime() !== (prior.resultingDue ?? event.previousDue).getTime()) return conflictOrRetry();
      if (!event.previousReview || event.reviewedAt <= event.previousReview) return conflictOrRetry();
    } else if (card.lastReview?.getTime() !== event.previousReview?.getTime()
      || card.due.getTime() !== event.previousDue.getTime()) return conflictOrRetry();
    const reviewedAt = new Date(Math.min(now.getTime(), Math.max(
      event.downloadedAt.getTime(), event.reviewedAt.getTime(), card.lastReview?.getTime() ?? 0,
    )));
    if (card.lastReview && (reviewedAt < card.lastReview || (!event.previousRequest && reviewedAt <= card.lastReview))) return conflictOrRetry();

    const next = rate(stateOf(card), event.rating, reviewedAt);
    const { count } = await tx.reviewCard.updateMany({
      where: cardVersion(card),
      data: next,
    });
    if (!count) return conflictOrRetry();
    await tx.reviewLog.create({ data: { id, ...logData(card, next, event.rating, reviewedAt), resultingDue: next.due } });
    await recordActivity(tx, userId, 0, now);
    return applied;
  });
}
