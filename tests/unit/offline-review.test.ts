import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/review/offline/route";
import { db } from "@/server/db";
import { addCard, rateCard, saveWord } from "@/server/review";
import { newCard, rate } from "@/server/srs";

const identity = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/server/auth", () => ({ currentUserId: async () => identity.userId }));

let user: string;
let cardId: string;
const testUsers: string[] = [];

async function createTestUser() {
  const id = (await db.user.create({ data: { email: `offline-review-${randomUUID()}@example.com` } })).id;
  testUsers.push(id);
  return id;
}

beforeAll(async () => {
  vi.stubEnv("AUTH_SECRET", "test-offline-review-snapshot-signing-key");
  const word = await db.word.findFirstOrThrow({ where: { simplified: "你好" } });
  user = await createTestUser();
  cardId = (await saveWord(user, word.id)).cardId;
});

afterAll(async () => {
  await db.user.deleteMany({ where: { id: { in: testUsers } } });
  vi.unstubAllEnvs();
  await db.$disconnect();
});

afterEach(() => vi.useRealTimers());

const send = (body: unknown) => POST(new Request("https://example.com/api/review/offline", {
  method: "POST",
  body: JSON.stringify(body),
}));

it("requires authentication and rejects another account's queue", async () => {
  expect((await GET()).status).toBe(401);
  expect((await send({})).status).toBe(401);
  identity.userId = user;
  const card = await db.reviewCard.findUniqueOrThrow({ where: { id: cardId } });
  const { downloadedAt, snapshot } = await (await GET()).json();
  const event = {
    account: "another-account", requestId: randomUUID(), cardId, rating: 3,
    previousReview: null, previousDue: card.due, reviewedAt: new Date(),
    downloadedAt, snapshot,
  };
  expect((await send(event)).status).toBe(403);
  expect((await send({ ...event, account: user, rating: 99 })).status).toBe(400);
  expect((await send({ ...event, account: user, downloadedAt: "2025-01-01T00:00:00.000Z" })).status).toBe(400);
});

it("exports scheduling state, applies queued events in order and deduplicates retries", async () => {
  identity.userId = user;
  const initial = await db.reviewCard.findUniqueOrThrow({ where: { id: cardId } });
  vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  const download = await (await GET()).json();
  expect(download).toMatchObject({ account: user, cards: [{ id: cardId, reps: 0, word: { simplified: "你好" } }] });
  const { downloadedAt, snapshot } = download;
  const at = new Date(Date.parse(downloadedAt) + 100);
  vi.setSystemTime(new Date(at.getTime() + 2000));
  const first = {
    account: user, requestId: randomUUID(), cardId, rating: 1,
    previousReview: null, previousDue: initial.due, reviewedAt: at, downloadedAt, snapshot,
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

it("credits the sync day for streaks and clamps the review timestamp", async () => {
  const account = await createTestUser();
  identity.userId = account;
  const words = await db.word.findMany({ where: { simplified: { in: ["你好", "谢谢", "狗"] } }, distinct: ["simplified"] });
  const day = (date: number) => new Date(Date.UTC(2026, 0, date));
  const today = day(4);
  const [online, offline, future] = await Promise.all(words.map((word) => db.reviewCard.create({
    data: { userId: account, wordId: word.id, origin: "saved", ...newCard(day(1)) },
  })));
  await rateCard(account, online!.id, 3, day(1));
  await rateCard(account, online!.id, 3, day(3));
  vi.setSystemTime(day(2));
  const { downloadedAt, snapshot } = await (await GET()).json();
  vi.setSystemTime(today);
  const event = {
    account, previousReview: null, previousDue: day(1), rating: 3, downloadedAt, snapshot,
  };
  expect(await (await send({ ...event, requestId: randomUUID(), cardId: offline!.id, reviewedAt: day(1) })).json())
    .toEqual({ status: "applied" });
  expect(await db.reviewLog.findFirst({ where: { cardId: offline!.id } })).toMatchObject({ reviewedAt: day(2) });
  expect(await db.userProgress.findUnique({ where: { userId: account } })).toMatchObject({
    streakCurrent: 2, streakLongest: 2, lastActiveUtcDate: today,
  });
  expect(await (await send({ ...event, requestId: randomUUID(), cardId: future!.id, reviewedAt: day(5) })).json())
    .toEqual({ status: "applied" });
  expect(await db.reviewLog.findFirst({ where: { cardId: future!.id } })).toMatchObject({ reviewedAt: today });
});

it.each([false, true])("checks the server-produced due date in a clamped chain (lesson rescheduled: %s)", async (rescheduled) => {
  const account = await createTestUser();
  identity.userId = account;
  const word = await db.word.findFirstOrThrow({ where: { simplified: "你好" } });
  const hour = (offset: number) => new Date(Date.UTC(2026, 0, 1, offset));
  const initial = await db.reviewCard.create({
    data: { userId: account, wordId: word.id, origin: "saved", ...newCard(hour(0)) },
  });
  vi.setSystemTime(hour(1));
  const { downloadedAt, snapshot } = await (await GET()).json();
  vi.setSystemTime(hour(2));
  const first = {
    account, requestId: randomUUID(), cardId: initial.id, rating: 1, reviewedAt: hour(3),
    previousReview: null, previousDue: initial.due, downloadedAt, snapshot,
  };
  const local = rate(initial, 1, hour(3));
  const second = {
    ...first, requestId: randomUUID(), reviewedAt: hour(4),
    previousRequest: first.requestId, previousReps: local.reps, previousReview: local.lastReview, previousDue: local.due,
  };
  expect(await (await send(second)).json()).toEqual({ status: "conflict" });
  expect(await (await send(first)).json()).toEqual({ status: "applied" });
  if (rescheduled) {
    await addCard(db, account, word.id, "lesson_fail", hour(2));
    expect(await (await send(second)).json()).toEqual({ status: "conflict" });
    expect(await db.reviewCard.findUniqueOrThrow({ where: { id: initial.id } }))
      .toMatchObject({ due: hour(2), lastReview: hour(2), reps: 1 });
    expect(await db.reviewLog.count({ where: { cardId: initial.id } })).toBe(1);
    return;
  }
  expect(await (await send(second)).json()).toEqual({ status: "applied" });
  expect(await (await send(second)).json()).toEqual({ status: "applied" });
  expect(await db.reviewCard.findUniqueOrThrow({ where: { id: initial.id } }))
    .toMatchObject(rate(rate(initial, 1, hour(2)), 1, hour(2)));
  expect(await db.reviewLog.count({ where: { cardId: initial.id } })).toBe(2);
});
