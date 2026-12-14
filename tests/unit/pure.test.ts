import { describe, expect, it } from "vitest";
import { foldText, hasHan, numberedToMarks, pinyinPlain, toGlosses } from "@/lib/pinyin";
import { generateExercises, isCorrect, seededRng, type LessonWordData } from "@/server/exercises";
import { lessonStatuses, planLevel } from "@/server/path-plan";
import { newCard, rate } from "@/server/srs";
import { nextStreak, visibleStreak } from "@/server/streak";

describe("pinyin", () => {
  it("converts tone numbers to marks", () => {
    expect(numberedToMarks("ni3 hao3")).toBe("nǐ hǎo");
    expect(numberedToMarks("lu:4 se4")).toBe("lǜ sè");
    expect(numberedToMarks("Zhong1 guo2")).toBe("Zhōng guó");
    expect(numberedToMarks("ba4 ba5")).toBe("bà ba");
    expect(numberedToMarks("liu2")).toBe("liú");
    expect(numberedToMarks("gui4")).toBe("guì");
  });
  it("normalises pinyin and text for search", () => {
    expect(pinyinPlain("ni3 hao3")).toBe("nihao");
    expect(pinyinPlain("Nǐ hǎo")).toBe("nihao");
    expect(pinyinPlain("lu:4")).toBe("lv");
    expect(pinyinPlain("nǚ")).toBe("nv");
    expect(foldText("  Xin  CHÀO Đà ")).toBe("xin chao da");
    expect(hasHan("你好")).toBe(true);
    expect(hasHan("nihao")).toBe(false);
    expect(toGlosses(["hello; hi", "(coll.) dad"])).toEqual(["hello", "hi", "(coll.) dad", "dad"]);
  });
});

describe("path", () => {
  it("cuts a level into lessons of 10 and units of 5", () => {
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `t${i}`);
    const hsk1 = planLevel(ids(500));
    expect(hsk1.length).toBe(10);
    expect(hsk1.flat().length).toBe(50);
    const hsk2 = planLevel(ids(772));
    expect(hsk2.flat().length).toBe(77);
    expect(hsk2.flat().at(-1)!.length).toBe(12);
    expect(hsk2.flat(2).length).toBe(772);
  });
  it("unlocks only the first lesson for a fresh user", () => {
    expect(lessonStatuses([null, null, null])).toEqual(["unlocked", "locked", "locked"]);
  });
  it("keeps the next lesson locked below 80% and unlocks it at 80%", () => {
    expect(lessonStatuses([0.79, null])).toEqual(["unlocked", "locked"]);
    expect(lessonStatuses([0.8, null, null])).toEqual(["completed", "unlocked", "locked"]);
    expect(lessonStatuses([1, 0.9, 0.5, null])).toEqual(["completed", "completed", "unlocked", "locked"]);
  });
});

describe("exercises", () => {
  const word = (i: number): LessonWordData => ({
    id: `w${i}`, simplified: `字${i}`, pinyin: `zi${i}`, meaningEn: `meaning ${i}`, meaningVi: `nghĩa ${i}`,
    examples: [{ id: `e${i}`, textZh: `这是句子${i}。`, translationEn: `sentence ${i}`, translationVi: `câu ${i}` }],
  });
  const lesson = Array.from({ length: 10 }, (_, i) => word(i));
  const pool = Array.from({ length: 60 }, (_, i) => word(i + 100));

  it("builds 8-12 mixed exercises with a hidden, valid answer key", () => {
    const { exercises, keys } = generateExercises(lesson, pool, seededRng(7));
    expect(exercises.length).toBeGreaterThanOrEqual(8);
    expect(exercises.length).toBeLessThanOrEqual(12);
    expect(new Set(exercises.map((e) => e.type)).size).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(exercises)).not.toContain("correct");
    exercises.forEach((e, i) => {
      const key = keys[i]!;
      if (e.type === "matching") {
        expect(e.left.length).toBe(4);
        expect(isCorrect(key, Object.fromEntries(e.left.map((o) => [o.id, o.id])))).toBe(true);
        expect(isCorrect(key, {})).toBe(false);
      } else if (e.type === "arrange_chars") {
        expect(e.tokens.length).toBeGreaterThanOrEqual(2);
        if (key.type === "arrange_chars") {
          expect(e.tokens.map((token) => token.text).toSorted().join("")).toBe([...key.correct].toSorted().join(""));
          expect(e.tokens.map((token) => token.text).join("")).not.toBe(key.correct);
          expect(e.tokens.every((token) => !/^c\d+$/.test(token.id))).toBe(true);
        }
        expect(isCorrect(key, key.type === "arrange_chars" ? key.correct : "")).toBe(true);
        expect(isCorrect(key, "nope")).toBe(false);
      } else {
        expect(e.options.length).toBe(4);
        expect(new Set(e.options.map((o) => o.id)).size).toBe(4);
        expect(key.type !== "matching" && key.type !== "arrange_chars" && e.options.some((o) => o.id === key.correct)).toBe(true);
        expect(isCorrect(key, key.type !== "matching" ? key.correct : "")).toBe(true);
        expect(isCorrect(key, "nope")).toBe(false);
      }
    });
  });
  it("never offers two options that read the same", () => {
    const w = (id: string, simplified: string, pinyin: string, en: string, vi: string): LessonWordData => ({ id, simplified, pinyin, meaningEn: en, meaningVi: vi });
    const target = [w("a", "还", "hái", "still", "vẫn")];
    const clashing = [w("b", "还", "huán", "to return", "trả"), w("c", "仍", "réng", "yet", "vẫn"), w("d", "孩", "hái", "child", "trẻ")];
    const fine = Array.from({ length: 5 }, (_, i) => word(i));
    for (let seed = 0; seed < 40; seed++) {
      for (const lessonWords of [target, [...target, ...target.map((t) => ({ ...t, id: "x", simplified: "x", pinyin: "x" }))]]) {
        const { exercises } = generateExercises(lessonWords, [...clashing, ...fine], seededRng(seed));
        for (const e of exercises) {
          if (e.type === "matching" || e.type === "arrange_chars") continue;
          const labels = e.options.flatMap((o) => [o.label.zh, o.label.vi, o.label.en].filter(Boolean));
          expect(new Set(labels).size).toBe(labels.length);
          if (e.prompt.hanzi === "还") expect(e.options.map((o) => o.id)).not.toContain("b");
        }
      }
    }
  });
  it("increases production and sentence exercises as path difficulty rises", () => {
    const hard = (difficulty: number) => generateExercises(lesson, pool, seededRng(11), [], difficulty).exercises
      .filter((e) => e.type === "arrange_chars" || e.type === "translate_vi" || e.type === "translate_zh").length;
    expect(hard(0)).toBe(2);
    expect(hard(1)).toBeGreaterThan(hard(0));
  });
  it("does not offer translations differing only by punctuation", () => {
    const normalize = (value: string) => value.normalize("NFKC").toLocaleLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
    const colliding = lesson.map((w, i) => ({ ...w, examples: [{
      ...w.examples![0]!,
      translationVi: i === 0 ? "Câu trùng." : i === 1 ? "Câu trùng!" : `câu riêng ${i}`,
    }] }));
    let translated = 0;
    for (let seed = 0; seed < 12; seed++) {
      for (const exercise of generateExercises(colliding, pool, seededRng(seed)).exercises) {
        if (exercise.type !== "translate_vi" && exercise.type !== "translate_zh") continue;
        translated++;
        const translations = exercise.options.map((option) => normalize(option.label.vi ?? option.label.zh ?? ""));
        expect(new Set(translations).size).toBe(translations.length);
      }
    }
    expect(translated).toBeGreaterThan(0);
  });
  it("is deterministic for a seed", () => {
    expect(generateExercises(lesson, pool, seededRng(3))).toEqual(generateExercises(lesson, pool, seededRng(3)));
  });
});

describe("FSRS scheduling", () => {
  const now = new Date("2026-01-01T00:00:00Z");
  const DAY = 86_400_000;
  it("makes a new card due immediately", () => {
    expect(newCard(now).due.getTime()).toBe(now.getTime());
  });
  it("Again is due within 1 day", () => {
    const again = rate(newCard(now), 1, now);
    expect(again.due.getTime()).toBeGreaterThan(now.getTime());
    expect(again.due.getTime() - now.getTime()).toBeLessThanOrEqual(DAY);
  });
  it("Easy is due later than Good, Good later than Hard, Hard later than Again", () => {
    const due = (r: 1 | 2 | 3 | 4) => rate(newCard(now), r, now).due.getTime();
    expect(due(4)).toBeGreaterThan(due(3));
    expect(due(3)).toBeGreaterThan(due(2));
    expect(due(2)).toBeGreaterThan(due(1));
  });
  it("keeps Easy later than Good on a mature card and shortens on a lapse", () => {
    let card = rate(newCard(now), 4, now);
    const second = new Date(card.due);
    const good = rate(card, 3, second);
    const easy = rate(card, 4, second);
    const again = rate(card, 1, second);
    expect(easy.due.getTime()).toBeGreaterThan(good.due.getTime());
    expect(again.due.getTime() - second.getTime()).toBeLessThanOrEqual(DAY);
    expect(again.lapses).toBe(1);
    card = good;
    expect(card.reps).toBe(2);
  });
});

describe("streak", () => {
  const d = (s: string) => new Date(s);
  it("counts consecutive UTC days", () => {
    expect(nextStreak(0, null, d("2026-01-01T10:00:00Z"))).toBe(1);
    expect(nextStreak(1, d("2026-01-01"), d("2026-01-01T23:59:00Z"))).toBe(1);
    expect(nextStreak(1, d("2026-01-01"), d("2026-01-02T00:01:00Z"))).toBe(2);
    expect(nextStreak(5, d("2026-01-01"), d("2026-01-03T00:01:00Z"))).toBe(1);
  });
  it("shows zero after a missed day", () => {
    expect(visibleStreak(5, d("2026-01-01"), d("2026-01-02T12:00:00Z"))).toBe(5);
    expect(visibleStreak(5, d("2026-01-01"), d("2026-01-03T00:00:00Z"))).toBe(0);
    expect(visibleStreak(0, null, d("2026-01-03"))).toBe(0);
  });
});
