/** Integration tests for community contributions against the seeded database (`pnpm db:setup`). */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createUser } from "@/server/users";
import { db } from "@/server/db";
import {
  isModerator,
  contributionInputSchema,
  getModerationHistory,
  listApprovedContributions,
  listModerationQueue,
  listOwnContributionStatuses,
  moderateContribution,
  moderateContributions,
  submitContribution,
} from "@/server/contributions";

const stamp = Date.now().toString(36);
const authorEmail = `contrib-author-${stamp}@example.com`;
const reviewerEmail = `contrib-reviewer-${stamp}@example.com`;
let authorId = "";
let reviewerId = "";
let wordId = "";
const extraAuthorIds: string[] = [];

/** A fresh author per moderation test, so the 5-per-24h quota of the
 *  submit tests cannot leak into the moderation tests. */
async function freshAuthor(): Promise<string> {
  const user = await createUser({ email: `contrib-mod-${randomUUID()}@example.com`, password: "password123" });
  extraAuthorIds.push(user.id);
  return user.id;
}

beforeAll(async () => {
  authorId = (await createUser({ email: authorEmail, password: "password123" })).id;
  reviewerId = (await createUser({ email: reviewerEmail, password: "password123" })).id;
  wordId = (await db.word.findFirstOrThrow({ where: { simplified: "学习" } })).id;
});
afterAll(async () => {
  await db.wordContribution.deleteMany({ where: { authorId: { in: [authorId, reviewerId, ...extraAuthorIds] } } });
  await db.user.deleteMany({ where: { email: { in: [authorEmail, reviewerEmail] } } });
  await db.user.deleteMany({ where: { id: { in: extraAuthorIds } } });
  await db.$disconnect();
});

const comment = (requestId = randomUUID()) => ({ requestId, kind: "COMMENT" as const, body: "Rất hữu ích." });

describe("submitContribution", () => {
  it("forces PENDING and hides it from the public list", async () => {
    const { id, status, replay } = await submitContribution(wordId, authorId, comment());
    expect(status).toBe("PENDING");
    expect(replay).toBe(false);
    const listed = await listApprovedContributions(wordId, "vi");
    expect(listed.items.map((i) => i.id)).not.toContain(id);
    const own = await listOwnContributionStatuses(wordId, authorId);
    expect(own.find((s) => s.id === id)?.status).toBe("PENDING");
  });

  it("replays the same request id with the same payload, conflicts on a different one", async () => {
    const requestId = randomUUID();
    const first = await submitContribution(wordId, authorId, comment(requestId));
    const replay = await submitContribution(wordId, authorId, comment(requestId));
    expect(replay).toEqual({ id: first.id, status: "PENDING", replay: true });
    await expect(submitContribution(wordId, authorId, { requestId, kind: "COMMENT", body: "Nội dung khác." }))
      .rejects.toThrowError(/already used/);
  });

  it("rejects malformed and overlong input", async () => {
    await expect(submitContribution(wordId, authorId, { requestId: randomUUID(), kind: "COMMENT", body: "   " }))
      .rejects.toThrow();
    await expect(submitContribution(wordId, authorId, { requestId: randomUUID(), kind: "COMMENT", body: "x".repeat(1001) }))
      .rejects.toThrow();
    await expect(submitContribution(wordId, authorId, { requestId: "not-a-uuid", kind: "COMMENT", body: "ok" }))
      .rejects.toThrow();
    await expect(submitContribution(wordId, authorId, { requestId: randomUUID(), kind: "COMMENT", body: "ok", extra: true }))
      .rejects.toThrow();
    // Meaning without a source note, and with a wrong language.
    await expect(submitContribution(wordId, authorId, { requestId: randomUUID(), kind: "MEANING", body: "học", language: "vi" }))
      .rejects.toThrow();
    await expect(submitContribution(wordId, authorId, { requestId: randomUUID(), kind: "MEANING", body: "học", language: "fr", sourceNote: "x" }))
      .rejects.toThrow();
    // Example without any Han character.
    await expect(submitContribution(wordId, authorId, { requestId: randomUUID(), kind: "EXAMPLE", body: "no han here", sourceNote: "original" }))
      .rejects.toThrow();
    // Unknown word.
    await expect(submitContribution("no-such-word", authorId, comment())).rejects.toThrowError(/not found/);
  });

  it("accepts a Hán Việt error report with an optional source note", async () => {
    expect(contributionInputSchema.safeParse({
      requestId: randomUUID(), kind: "HANVIET", body: "Âm đúng là học tập.",
    }).success).toBe(true);
    expect(contributionInputSchema.safeParse({
      requestId: randomUUID(), kind: "HANVIET", body: "x", parentId: "parent",
    }).success).toBe(false);
    const author = await freshAuthor();
    const { status } = await submitContribution(wordId, author, {
      requestId: randomUUID(), kind: "HANVIET", body: "Hán Việt đang hiển thị chưa đúng.",
    });
    expect(status).toBe("PENDING");
    const queue = await listModerationQueue("PENDING", undefined, { kind: "HANVIET" });
    expect(queue.items.some((item) => item.kind === "HANVIET")).toBe(true);
  });

  it("accepts parentId only on strict COMMENT payloads", () => {
    expect(contributionInputSchema.safeParse({ ...comment(), parentId: "contribution-parent" }).success).toBe(true);
    expect(contributionInputSchema.safeParse({
      requestId: randomUUID(), kind: "MEANING", body: "meaning", language: "vi", sourceNote: "source", parentId: "parent",
    }).success).toBe(false);
    expect(contributionInputSchema.safeParse({ ...comment(), parentId: "parent", extra: true }).success).toBe(false);
  });

  it("includes parentId in request replay matching", async () => {
    const rootAuthorId = await freshAuthor();
    const replyAuthorId = await freshAuthor();
    const createRoot = (body: string) => db.wordContribution.create({
      data: {
        wordId,
        authorId: rootAuthorId,
        requestId: randomUUID(),
        kind: "COMMENT",
        status: "APPROVED",
        body,
        reviewedAt: new Date(),
      },
    });
    const firstRoot = await createRoot("Root one");
    const secondRoot = await createRoot("Root two");
    const requestId = randomUUID();
    await submitContribution(wordId, replyAuthorId, { requestId, kind: "COMMENT", body: "Reply", parentId: firstRoot.id }, "vi");
    await expect(submitContribution(wordId, replyAuthorId, { requestId, kind: "COMMENT", body: "Reply", parentId: secondRoot.id }, "vi"))
      .rejects.toThrowError(/already used/);
  });

  it("accepts an example whose only Han character is supplementary-plane", async () => {
    const modAuthorId = await freshAuthor();
    const { status } = await submitContribution(wordId, modAuthorId, {
      requestId: randomUUID(), kind: "EXAMPLE", body: "𠀀 test", sourceNote: "supplementary",
    });
    expect(status).toBe("PENDING");
  });

  it("rejects malformed cursors with 400 on the public list and the queue", async () => {
    for (const bad of ["garbage", "2026-01-01|", "not-a-date|id", "a|b|c", "|id"]) {
      await expect(listApprovedContributions(wordId, "vi", bad)).rejects.toMatchObject({ status: 400 });
      await expect(listModerationQueue("PENDING", bad)).rejects.toMatchObject({ status: 400 });
    }
    const ok = await listApprovedContributions(wordId, "vi");
    expect(ok.nextCursor).toBeNull();
  });

  it("accepts a meaning and an example with optional fields, trimming and nulling blanks", async () => {
    const meaning = await submitContribution(wordId, authorId, {
      requestId: randomUUID(), kind: "MEANING", body: "  học tập  ", language: "vi", sourceNote: "  từ điển  ",
    });
    expect(meaning.status).toBe("PENDING");
    const example = await submitContribution(wordId, authorId, {
      requestId: randomUUID(), kind: "EXAMPLE", body: "我在学习。", sourceNote: "original work",
      pinyin: "  ", translationVi: "Tôi đang học.", translationEn: "",
    });
    expect(example.status).toBe("PENDING");
    const row = await db.wordContribution.findUniqueOrThrow({ where: { id: example.id } });
    expect(row.pinyin).toBeNull();
    expect(row.translationEn).toBeNull();
    expect(row.translationVi).toBe("Tôi đang học.");
    const meaningRow = await db.wordContribution.findUniqueOrThrow({ where: { id: meaning.id } });
    expect(meaningRow.body).toBe("học tập");
    expect(meaningRow.sourceNote).toBe("từ điển");
  });

  it("enforces the 5-per-24h quota across words, not per word", async () => {
    const quotaUser = await createUser({ email: `contrib-quota-x-${stamp}@example.com`, password: "password123" });
    try {
      const otherWord = await db.word.findFirstOrThrow({ where: { simplified: "你好" } });
      const results = await Promise.allSettled([
        submitContribution(wordId, quotaUser.id, comment()),
        submitContribution(wordId, quotaUser.id, comment()),
        submitContribution(wordId, quotaUser.id, comment()),
        submitContribution(otherWord.id, quotaUser.id, comment()),
        submitContribution(otherWord.id, quotaUser.id, comment()),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(5);
      await expect(submitContribution(otherWord.id, quotaUser.id, comment())).rejects.toMatchObject({ status: 429 });
    } finally {
      await db.wordContribution.deleteMany({ where: { authorId: quotaUser.id } });
      await db.user.delete({ where: { id: quotaUser.id } });
    }
  });

  it("replays the same request id when only the whitespace differs", async () => {
    const replayAuthorId = await freshAuthor();
    const requestId = randomUUID();
    const first = await submitContribution(wordId, replayAuthorId, { requestId, kind: "COMMENT", body: "  Rất hữu ích.  " });
    expect(await db.wordContribution.count({ where: { authorId: replayAuthorId } })).toBe(1);
    const replay = await submitContribution(wordId, replayAuthorId, { requestId, kind: "COMMENT", body: "Rất hữu ích." });
    expect(replay).toEqual({ id: first.id, status: "PENDING", replay: true });
    // The replay must not insert a second row.
    expect(await db.wordContribution.count({ where: { authorId: replayAuthorId } })).toBe(1);
  });

  it("enforces the 5-per-24h quota under concurrent submissions", async () => {
    const quotaUser = await createUser({ email: `contrib-quota-${stamp}@example.com`, password: "password123" });
    try {
      const results = await Promise.allSettled(
        Array.from({ length: 6 }, () => submitContribution(wordId, quotaUser.id, comment())),
      );
      const ok = results.filter((r) => r.status === "fulfilled");
      const failed = results.filter((r) => r.status === "rejected");
      expect(ok).toHaveLength(5);
      expect(failed).toHaveLength(1);
      expect((failed[0] as PromiseRejectedResult).reason).toMatchObject({ status: 429 });
    } finally {
      await db.wordContribution.deleteMany({ where: { authorId: quotaUser.id } });
      await db.user.delete({ where: { id: quotaUser.id } });
    }
  });

  it("rejects a request id reused on a different word", async () => {
    const otherAuthorId = await freshAuthor();
    const requestId = randomUUID();
    const otherWord = await db.word.findFirstOrThrow({ where: { simplified: "你好" } });
    await submitContribution(wordId, otherAuthorId, comment(requestId));
    await expect(submitContribution(otherWord.id, otherAuthorId, comment(requestId))).rejects.toThrowError(/already used/);
  });
});

describe("moderation", () => {
  it("rolls back a stale batch and restores hidden items with reviewer history", async () => {
    const author = await freshAuthor();
    const [pending, hidden] = await Promise.all([
      submitContribution(wordId, author, comment()),
      submitContribution(wordId, author, comment()),
    ]);
    const reviewedAt = new Date("2025-01-01T00:00:00Z");
    await db.wordContribution.update({ where: { id: hidden.id }, data: { status: "HIDDEN", reviewerId, reviewedAt } });
    const original = process.env.CHINISH_MODERATOR_USER_IDS;
    process.env.CHINISH_MODERATOR_USER_IDS = reviewerId;
    try {
      await expect(moderateContributions(reviewerId, [pending.id, hidden.id], "PENDING", "REJECTED"))
        .rejects.toMatchObject({ code: "conflict" });
      expect(await db.wordContribution.findUnique({ where: { id: pending.id } })).toMatchObject({ status: "PENDING" });
      expect(await db.adminAuditLog.count({ where: { targetId: pending.id } })).toBe(0);
      await moderateContributions(reviewerId, [hidden.id], "HIDDEN", "APPROVED");
      expect((await getModerationHistory(hidden.id, 1))?.events).toMatchObject([
        { actor: { email: reviewerEmail }, metadata: { from: "HIDDEN", decision: "APPROVED" } },
        { actor: { email: reviewerEmail }, metadata: { decision: "HIDDEN" }, createdAt: reviewedAt },
      ]);
      expect((await listApprovedContributions(wordId, "vi")).items.map(({ id }) => id)).toContain(hidden.id);
    } finally {
      if (original === undefined) delete process.env.CHINISH_MODERATOR_USER_IDS;
      else process.env.CHINISH_MODERATOR_USER_IDS = original;
      await db.adminAuditLog.deleteMany({ where: { targetId: { in: [pending.id, hidden.id] } } });
    }
  });

  it("approves pending items, hides approved ones, and conflicts on a second decision", async () => {
    const modAuthorId = await freshAuthor();
    const { id } = await submitContribution(wordId, modAuthorId, comment());
    // Only the allowlist can decide; the test author is not on it.
    const original = process.env.CHINISH_MODERATOR_USER_IDS;
    process.env.CHINISH_MODERATOR_USER_IDS = reviewerId;
    try {
      expect(isModerator(reviewerId)).toBe(true);
      expect(isModerator(modAuthorId)).toBe(false);
      const approved = await moderateContribution(reviewerId, id, "APPROVED");
      expect(approved.status).toBe("APPROVED");
      const listed = await listApprovedContributions(wordId, "vi");
      expect(listed.items.map((i) => i.id)).toContain(id);
      // A second decision on the same item conflicts.
      await expect(moderateContribution(reviewerId, id, "REJECTED")).rejects.toThrowError(/already reviewed/);
      const hidden = await moderateContribution(reviewerId, id, "HIDDEN");
      expect(hidden.status).toBe("HIDDEN");
      const listedAgain = await listApprovedContributions(wordId, "vi");
      expect(listedAgain.items.map((i) => i.id)).not.toContain(id);
      await expect(moderateContribution(reviewerId, id, "HIDDEN")).rejects.toThrowError(/already reviewed/);
      const audit = await db.adminAuditLog.findMany({ where: { targetId: id, action: "community.moderate" } });
      expect(audit.map((row) => row.actorId)).toEqual([reviewerId, reviewerId]);
      expect(audit.map((row) => row.metadata)).toEqual(expect.arrayContaining([
        { from: "PENDING", decision: "APPROVED" },
        { from: "APPROVED", decision: "HIDDEN" },
      ]));
    } finally {
      if (original === undefined) delete process.env.CHINISH_MODERATOR_USER_IDS;
      else process.env.CHINISH_MODERATOR_USER_IDS = original;
    }
  });

  it("rejects a pending item and never shows it publicly", async () => {
    const modAuthorId = await freshAuthor();
    const { id } = await submitContribution(wordId, modAuthorId, comment());
    const original = process.env.CHINISH_MODERATOR_USER_IDS;
    process.env.CHINISH_MODERATOR_USER_IDS = reviewerId;
    try {
      await moderateContribution(reviewerId, id, "REJECTED");
      const listed = await listApprovedContributions(wordId, "vi");
      expect(listed.items.map((i) => i.id)).not.toContain(id);
      const own = await listOwnContributionStatuses(wordId, modAuthorId);
      expect(own.find((s) => s.id === id)?.status).toBe("REJECTED");
    } finally {
      if (original === undefined) delete process.env.CHINISH_MODERATOR_USER_IDS;
      else process.env.CHINISH_MODERATOR_USER_IDS = original;
    }
  });

  it("refuses decisions from users outside the allowlist", async () => {
    const modAuthorId = await freshAuthor();
    const { id } = await submitContribution(wordId, modAuthorId, comment());
    const original = process.env.CHINISH_MODERATOR_USER_IDS;
    process.env.CHINISH_MODERATOR_USER_IDS = reviewerId;
    try {
      await expect(moderateContribution(modAuthorId, id, "APPROVED")).rejects.toMatchObject({ status: 403 });
    } finally {
      if (original === undefined) delete process.env.CHINISH_MODERATOR_USER_IDS;
      else process.env.CHINISH_MODERATOR_USER_IDS = original;
    }
  });

  it("lists the queue oldest first", async () => {
    const modAuthorId = await freshAuthor();
    const first = await submitContribution(wordId, modAuthorId, comment());
    const second = await submitContribution(wordId, modAuthorId, comment());
    const queue = await listModerationQueue("PENDING");
    const ids = queue.items.map((i) => i.id);
    expect(ids.indexOf(first.id)).toBeLessThan(ids.indexOf(second.id));
  });

  it("matches literal LIKE metacharacters in queue content and author names", async () => {
    const prefix = randomUUID();
    for (const character of ["x", "_", "%", "\\"]) {
      const name = `${prefix}${character}name`;
      const authorId = await freshAuthor();
      await db.user.update({ where: { id: authorId }, data: { name } });
      await db.wordContribution.create({
        data: { authorId, wordId, requestId: randomUUID(), kind: "COMMENT", body: `${prefix}${character}body` },
      });
    }
    for (const character of ["_", "%", "\\"]) {
      const q = `${prefix}${character}body`;
      const author = `${prefix}${character}name`;
      expect((await listModerationQueue("PENDING", undefined, { q })).items.map((item) => item.body)).toEqual([q]);
      expect((await listModerationQueue("PENDING", undefined, { author })).items.map((item) => item.author)).toEqual([author]);
    }
  });

  it("pages the moderation queue at 50 with a cursor to the rest", async () => {
    const pageAuthorId = await freshAuthor();
    // Seeded directly: submitContribution enforces the 5-per-24h quota.
    await db.wordContribution.createMany({
      data: Array.from({ length: 51 }, (_, i) => ({
        authorId: pageAuthorId, wordId, requestId: randomUUID(),
        kind: "COMMENT" as const, status: "PENDING" as const, body: `page ${i}`,
        createdAt: new Date(Date.now() - i * 1000),
      })),
    });
    const seededIds = (await db.wordContribution.findMany({ where: { authorId: pageAuthorId }, select: { id: true } })).map((r) => r.id);
    expect(seededIds).toHaveLength(51);
    try {
      const first = await listModerationQueue("PENDING");
      expect(first.items).toHaveLength(50);
      expect(first.nextCursor).not.toBeNull();
      const second = await listModerationQueue("PENDING", first.nextCursor!);
      const seen = new Set([...first.items, ...second.items].map((i) => i.id));
      expect(seededIds.every((id) => seen.has(id))).toBe(true);
      // The pages are disjoint: a broken cursor duplicating a row onto page 2
      // would still cover all ids above, so check the overlap explicitly.
      const firstIds = new Set(first.items.map((i) => i.id));
      expect(second.items.some((i) => firstIds.has(i.id))).toBe(false);
      expect(second.items.length).toBeGreaterThan(0);
      expect(second.nextCursor).toBeNull();
    } finally {
      await db.wordContribution.deleteMany({ where: { authorId: pageAuthorId } });
    }
  });

  it("lets only one of two simultaneous decisions win", async () => {
    const modAuthorId = await freshAuthor();
    const { id } = await submitContribution(wordId, modAuthorId, comment());
    const original = process.env.CHINISH_MODERATOR_USER_IDS;
    process.env.CHINISH_MODERATOR_USER_IDS = reviewerId;
    try {
      const results = await Promise.allSettled([
        moderateContribution(reviewerId, id, "APPROVED"),
        moderateContribution(reviewerId, id, "APPROVED"),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const failed = results.filter((r) => r.status === "rejected");
      expect(failed).toHaveLength(1);
      expect((failed[0] as PromiseRejectedResult).reason).toMatchObject({ status: 409 });
      const row = await db.wordContribution.findUniqueOrThrow({ where: { id } });
      expect(row.status).toBe("APPROVED");
    } finally {
      if (original === undefined) delete process.env.CHINISH_MODERATOR_USER_IDS;
      else process.env.CHINISH_MODERATOR_USER_IDS = original;
    }
  });

  it("caps the author's own status list at 20", async () => {
    const modAuthorId = await freshAuthor();
    await db.wordContribution.createMany({
      data: Array.from({ length: 21 }, (_, i) => ({
        authorId: modAuthorId, wordId, requestId: randomUUID(),
        kind: "COMMENT" as const, status: "PENDING" as const, body: `status ${i}`,
      })),
    });
    const own = await listOwnContributionStatuses(wordId, modAuthorId);
    expect(own).toHaveLength(20);
  });
});
