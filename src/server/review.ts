import type { Prisma, ReviewCard } from "@prisma/client";
import { db } from "./db";
import { notFound } from "./errors";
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

export async function rateCard(userId: string, cardId: string, rating: Rating, now = new Date()) {
  const card = await db.reviewCard.findFirst({ where: { id: cardId, userId } });
  if (!card) throw notFound("Card");
  const next = rate(stateOf(card), rating, now);
  await db.$transaction(async (tx) => {
    await tx.reviewCard.update({ where: { id: card.id }, data: next });
    await tx.reviewLog.create({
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
      },
    });
    await recordActivity(tx, userId, 0, now);
  });
  return { due: next.due, state: next.state };
}
