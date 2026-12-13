import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { db } from "@/server/db";
import { addCard, getHomeRecentSavedWords, removeWord, saveWord } from "@/server/review";

it("keeps legacy dates unknown and records only the first explicit save", async () => {
  const user = await db.user.create({ data: { email: `${randomUUID()}@example.com` } });
  const [legacy, automatic, concurrent] = await db.word.findMany({
    take: 3, orderBy: { id: "asc" }, select: { id: true },
  });
  try {
    expect(await getHomeRecentSavedWords(user.id, 4)).toEqual({ state: "empty" });
    const due = new Date(Date.now() + 60_000);
    const old = await db.reviewCard.create({ data: { userId: user.id, wordId: legacy!.id, due, origin: "saved" } });
    expect(await saveWord(user.id, legacy!.id)).toEqual({ cardId: old.id });
    expect(await getHomeRecentSavedWords(user.id, 4)).toEqual({ state: "legacy" });

    const auto = await db.$transaction((tx) => addCard(tx, user.id, automatic!.id, "lesson_fail", due));
    expect(await saveWord(user.id, automatic!.id)).toEqual({ cardId: auto.id });
    const observed = await db.reviewCard.findUniqueOrThrow({ where: { id: auto.id } });
    expect(observed).toMatchObject({ origin: "lesson_fail", due, savedAt: expect.any(Date) });
    await saveWord(user.id, automatic!.id);
    expect(await db.reviewCard.findUniqueOrThrow({ where: { id: auto.id } })).toEqual(observed);

    const [manual, lesson] = await Promise.all([
      saveWord(user.id, concurrent!.id),
      db.$transaction((tx) => addCard(tx, user.id, concurrent!.id, "lesson_fail")),
    ]);
    expect(manual.cardId).toBe(lesson.id);
    expect(await db.reviewCard.findUniqueOrThrow({ where: { id: lesson.id } })).toMatchObject({ savedAt: expect.any(Date) });
    const tie = new Date();
    await db.reviewCard.updateMany({ where: { id: { in: [auto.id, lesson.id] } }, data: { savedAt: tie } });
    const expected = [auto, lesson].sort((left, right) => right.id.localeCompare(left.id));
    expect(await getHomeRecentSavedWords(user.id, 1)).toMatchObject({ state: "ready", words: [{ id: expected[0]!.wordId }] });
    expect(await getHomeRecentSavedWords("other-user", 4)).toEqual({ state: "empty" });

    await removeWord(user.id, legacy!.id);
    const resaved = await saveWord(user.id, legacy!.id);
    expect(resaved.cardId).not.toBe(old.id);
    expect(await db.reviewCard.findUniqueOrThrow({ where: { id: resaved.cardId } })).toMatchObject({ savedAt: expect.any(Date) });
  } finally {
    await db.user.delete({ where: { id: user.id } });
  }
});
