import { expect, it } from "vitest";
import { db } from "@/server/db";
import { sortTatoebaExamples } from "@/lib/tatoeba";
import { homeCivilDate, queryHomeWordOfDay } from "@/server/home-word-of-day";

it("changes day at midnight in Asia/Shanghai, independent of the host timezone", () => {
  expect(homeCivilDate(new Date("2026-12-10T15:59:59.999Z"))).toBe("2026-12-10");
  expect(homeCivilDate(new Date("2026-12-10T16:00:00.000Z"))).toBe("2026-12-11");
});

it("draws the audited word and uses the detail sorter's first sourced example", async () => {
  const today = await queryHomeWordOfDay("2026-12-11");
  expect(today).toMatchObject({
    state: "ready", date: "2026-12-11", word: {
      id: "f6b864645722db66", simplified: "小说", pinyin: "xiǎo shuō",
      level: 2, glossVi: "tiểu thuyết", glossEn: "novel",
    },
  });
  if (today.state !== "ready") throw new Error("Expected a sourced daily word");
  const examples = await db.example.findMany({
    where: { wordId: today.word.id, source: { in: ["tatoeba", "tatoeba-via-en"] } },
  });
  expect(examples).toHaveLength(2);
  expect(today.example).toMatchObject({ id: sortTatoebaExamples(examples)[0]!.id, source: "tatoeba" });
  expect(await queryHomeWordOfDay("2026-12-11")).toEqual(today);
  expect(await queryHomeWordOfDay("2026-12-12")).not.toMatchObject({ word: { id: today.word.id } });
});

it("handles an empty lexicon and falls back to glossed words in a thin example pool", async () => {
  await db.$transaction(async (tx) => {
    // Shadow these relations only within this transaction, using rows from the imported lexicon.
    await tx.$executeRaw`CREATE TEMP TABLE word ON COMMIT DROP AS SELECT * FROM public.word WITH NO DATA`;
    await tx.$executeRaw`CREATE TEMP TABLE hsk_term ON COMMIT DROP AS SELECT * FROM public.hsk_term WITH NO DATA`;
    await tx.$executeRaw`CREATE TEMP TABLE example ON COMMIT DROP AS SELECT * FROM public.example WITH NO DATA`;
    expect(await queryHomeWordOfDay("1969-12-30", tx)).toEqual({ state: "empty" });

    await tx.$executeRaw`INSERT INTO word SELECT * FROM public.word WHERE id = 'f6b864645722db66'`;
    await tx.$executeRaw`INSERT INTO hsk_term SELECT * FROM public.hsk_term WHERE word_id = 'f6b864645722db66'`;
    expect(await queryHomeWordOfDay("1969-12-30", tx)).toMatchObject({
      state: "ready", word: { id: "f6b864645722db66" }, example: null,
    });
  });
});
