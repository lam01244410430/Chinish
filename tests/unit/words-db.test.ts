import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { getWord, resolveWordSegment } from "@/server/words";

const prefix = `words-db-${randomUUID()}-`;
const ids: string[] = [];

function randomHanChar(start: number, length: number) {
  let value = "";
  do {
    value = String.fromCodePoint(start + Math.floor(Math.random() * length));
  } while (!/\p{Script=Han}/u.test(value));
  return value;
}

// Random Han characters occasionally collide with real dictionary entries, which makes
// resolution assertions flaky; both characters must be verified absent before use.
let rootChar = "";
let traditionalChar = "";

async function pickUnusedHanChar(start: number, length: number, exclude?: string): Promise<string> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const value = randomHanChar(start, length);
    if (value === exclude) continue;
    const clash = await db.word.count({ where: { OR: [{ simplified: value }, { traditional: value }] } });
    if (clash === 0) return value;
  }
  throw new Error("Unable to find a Han character unused by the imported dictionary");
}

function wordData(index: number, simplified: string, traditional = simplified, hskLevel: number | null = 1) {
  const id = `${prefix}${index.toString().padStart(3, "0")}`;
  ids.push(id);
  return {
    id,
    simplified,
    traditional,
    pinyinNumbered: `test${index}`,
    pinyinMarks: `test${index}`,
    pinyinPlain: `test${index}`,
    pos: [],
    meaningEn: [`Meaning ${index}`],
    meaningVi: [`Nghĩa ${index}`],
    glossEn: [],
    glossVi: [],
    hanviet: "test",
    hskLevel,
    source: "test",
  };
}

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL!);
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("Word database tests require a local test database");
  }
  rootChar = await pickUnusedHanChar(0xf900, 0x200);
  traditionalChar = await pickUnusedHanChar(0x3400, 0x1000, rootChar);
});

afterAll(async () => {
  if (ids.length) await db.word.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
});

describe("word detail database queries", () => {
  it("orders and caps compounds for a one-character word, and resolves ids and both spellings", async () => {
    const base = wordData(0, rootChar, traditionalChar);
    const compounds = Array.from({ length: 31 }, (_, index) => {
      const level = index < 10 ? 1 : index < 20 ? 2 : index < 30 ? 3 : null;
      return wordData(index + 1, `${rootChar}${String.fromCodePoint(0x30000 + index)}`, undefined, level);
    });
    await db.word.createMany({ data: [base, ...compounds] });

    const detail = await getWord(base.id, null);
    expect(detail.saved).toBe(false);
    expect(detail.compounds).toHaveLength(12);
    expect(detail.compounds.map(({ simplified }) => simplified)).toEqual(
      Array.from({ length: 12 }, (_, index) => compounds[index + 12]!.simplified),
    );

    expect(await resolveWordSegment(base.id)).toMatchObject({ id: base.id, simplified: rootChar, traditional: traditionalChar });
    expect(await resolveWordSegment(rootChar)).toMatchObject({ id: base.id, simplified: rootChar });
    expect(await resolveWordSegment(traditionalChar)).toMatchObject({ id: base.id, simplified: rootChar, traditional: traditionalChar });
  });
});
