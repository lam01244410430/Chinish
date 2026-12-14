import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { generateExercises, isCorrect, seededRng } from "../../src/server/exercises";
import type { Exercise, ExerciseKey } from "../../src/server/types";

type Entry = { id: string; simplified: string; pinyin: string; vi: string[]; en?: string[] };
type Round = {
  study: { id: string; meaningVi: string }[];
  current(): { exercise: Exercise; key: ExerciseKey } | undefined;
  progress(): { position: number; total: number; retry: boolean; combo: number };
  score(): { correct: number; total: number; bestCombo: number; stars: number };
  check(answer: unknown): boolean | null;
  next(): void;
};
const window = { chinishExercises: { generateExercises, isCorrect }, chinishGames: undefined as
  { createRound(entries: Entry[], rng: () => number, locale?: string): Round | null } | undefined };
runInNewContext(readFileSync(new URL("../../mobile/www/games.js", import.meta.url), "utf8"), { window });
const { createRound } = window.chinishGames!;
const entries = Array.from({ length: 20 }, (_, i) => ({
  id: String(i), simplified: String.fromCodePoint(0x4e00 + i), pinyin: "pinyin " + i, vi: ["nghĩa " + i],
}));
const correctAnswer = (key: ExerciseKey) => key.type === "matching" ? key.pairs : key.correct;

describe("offline Android vocabulary rounds", () => {
  it("uses English meanings when the interface language is English", () => {
    const round = createRound(entries.map((entry) => ({ ...entry, en: ["meaning " + entry.id] })), seededRng(7), "en")!;
    expect(round.study[0]?.meaningVi).toBe("meaning 0");
  });

  it("uses the five web question types with Vietnamese definitions and distinct choices", () => {
    const round = createRound([
      { ...entries[0]!, id: "missing", vi: ["  "] },
      entries[0]!,
      { ...entries[0]!, id: "alternate", pinyin: "alternate", vi: ["nghĩa khác"] },
      ...entries.slice(1),
    ], seededRng(7))!;
    expect(round.study.map((word) => word.id)).toEqual(entries.slice(0, 10).map((entry) => entry.id));
    const types = new Set();
    for (let current = round.current(); current; current = round.current()) {
      const { exercise, key } = current;
      types.add(exercise.type);
      const options = exercise.type === "matching" ? exercise.right : "options" in exercise ? exercise.options : [];
      const labels = options.map((option) => option.label.vi || option.label.zh);
      expect(new Set(labels).size).toBe(4);
      if (exercise.type === "matching" || exercise.type === "mc_meaning") {
        expect(labels.every((label) => label?.startsWith("nghĩa "))).toBe(true);
      }
      expect(round.check(correctAnswer(key))).toBe(true);
      round.next();
    }
    expect([...types]).toEqual(["mc_meaning", "hanzi_to_pinyin", "pinyin_to_hanzi", "listening", "matching"]);
    expect(round.score()).toEqual({ correct: 10, total: 10, bestCombo: 10, stars: 3 });
  });


  it("grades character-arrangement questions in compound-word rounds", () => {
    const compounds = entries.map((entry, index) => ({
      ...entry,
      simplified: String.fromCodePoint(0x4e00 + index) + String.fromCodePoint(0x4e80 + index),
    }));
    const round = createRound(compounds, seededRng(9))!;
    let arrangeCount = 0;
    for (let current = round.current(); current; current = round.current()) {
      if (current.exercise.type === "arrange_chars") arrangeCount++;
      expect(round.check(correctAnswer(current.key))).toBe(true);
      round.next();
    }
    expect(arrangeCount).toBeGreaterThan(0);
  });

  it("retries wrong answers without changing the first-try score or accepting duplicate checks", () => {
    const round = createRound(entries, seededRng(18))!;
    const first = round.current()!;
    round.next();
    expect(round.current()).toBe(first);
    expect(round.check("incorrect")).toBe(false);
    expect(round.check(correctAnswer(first.key))).toBe(false);
    round.next();
    for (let i = 1; i < 10; i++) {
      expect(round.check(correctAnswer(round.current()!.key))).toBe(true);
      round.next();
    }
    expect(round.progress().retry).toBe(true);
    expect(round.current()).toBe(first);
    expect(round.check("still incorrect")).toBe(false);
    round.next();
    expect(round.current()).toBe(first);
    expect(round.check(correctAnswer(first.key))).toBe(true);
    round.next();
    expect(round.current()).toBeUndefined();
    expect(round.score()).toEqual({ correct: 9, total: 10, bestCombo: 9, stars: 2 });
  });

  it("uses the web lesson's first gloss so overlapping meanings cannot both become options", () => {
    const round = createRound([
      { id: "dong-de", simplified: "懂得", pinyin: "dǒng de", vi: ["hiểu; biết; thấu hiểu"] },
      { id: "dong", simplified: "懂", pinyin: "dǒng", vi: ["hiểu"] },
      ...entries,
    ], seededRng(7))!;
    const translations = round.study.filter((word) => word.id === "dong-de" || word.id === "dong");
    expect(translations).toEqual([expect.objectContaining({ id: "dong-de", meaningVi: "hiểu" })]);
  });

  it("returns no round when there are too few usable words", () => {
    expect(createRound(entries.slice(0, 9), seededRng(5))).toBeNull();
  });
});
