import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/review/offline/route";
import { db } from "@/server/db";
import { saveWord } from "@/server/review";
import { rate } from "@/server/srs";

const identity = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/server/auth", () => ({ currentUserId: async () => identity.userId }));

let user: string;
let cardId: string;

beforeAll(async () => {
  const word = await db.word.findFirstOrThrow({ where: { simplified: "你好" } });
  user = (await db.user.create({ data: { email: `offline-review-${randomUUID()}@example.com` } })).id;
  cardId = (await saveWord(user, word.id)).cardId;
});

afterAll(async () => {
  if (user) await db.user.deleteMany({ where: { id: user } });
  await db.$disconnect();
});

const send = (body: unknown) => POST(new Request("https://example.com/api/review/offline", {
  method: "POST",
  body: JSON.stringify(body),
}));

it("requires authentication and rejects another account's queue", async () => {
  expect((await GET()).status).toBe(401);
  expect((await send({})).status).toBe(401);
  identity.userId = user;
  const card = await db.reviewCard.findUniqueOrThrow({ where: { id: cardId } });
  const event = {
    account: "another-account", requestId: randomUUID(), cardId, rating: 3,
    previousReview: null, previousDue: card.due, reviewedAt: new Date(),
  };
  expect((await send(event)).status).toBe(403);
  expect((await send({ ...event, account: user, rating: 99 })).status).toBe(400);
});

it("exports scheduling state, applies queued events in order and deduplicates retries", async () => {
  identity.userId = user;
  const initial = await db.reviewCard.findUniqueOrThrow({ where: { id: cardId } });
  expect(await (await GET()).json()).toMatchObject({ account: user, cards: [{ id: cardId, reps: 0, word: { simplified: "你好" } }] });
  const at = new Date();
  const first = {
    account: user, requestId: randomUUID(), cardId, rating: 1,
    previousReview: null, previousDue: initial.due, reviewedAt: at,
  };
  const deliveries = await Promise.all([send(first), send(first)]);
  for (const response of deliveries) expect(await response.json()).toEqual({ status: "applied" });
  expect(await db.reviewLog.count({ where: { cardId } })).toBe(1);
  expect(await (await send({ ...first, requestId: randomUUID() })).json()).toEqual({ status: "conflict" });

  const next = rate(initial, 1, at);
  const later = new Date(at.getTime() + 1000);
  const second = {
    ...first, requestId: randomUUID(), rating: 3, reviewedAt: later,
    previousReview: next.lastReview, previousDue: next.due,
  };
  expect(await (await send(second)).json()).toEqual({ status: "applied" });
  expect(await db.reviewCard.findUniqueOrThrow({ where: { id: cardId } })).toMatchObject(rate(next, 3, later));
  expect(await db.reviewLog.count({ where: { cardId } })).toBe(2);
});
